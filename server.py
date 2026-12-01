"""德文名詞筆記匯入 API。"""

import json
import logging
import os
import re
import shutil
import tempfile
import time
from pathlib import Path
from typing import List

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, Field


BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "data" / "nouns.json"
BACKUP_FILE = BASE_DIR / "data" / "nouns.json.bak"
PRIMARY_MODEL = "gemini-3.5-flash-lite"
FALLBACK_MODEL = "gemini-3.8-flash"
RETRY_DELAY_SECONDS = 2
logger = logging.getLogger(__name__)
load_dotenv(BASE_DIR / ".env")

app = FastAPI(title="德文名詞筆記匯入")


class NoteFields(BaseModel):
    """不含資料庫 id 的名詞欄位。"""

    word: str
    article: str
    plural: str
    meaning: str
    topics: List[str] = Field(default_factory=list)
    example: str
    exampleMeaning: str
    pluralEnding: str


class ParsedNote(NoteFields):
    # 前端可依此標記模型推測補齊的資料。
    autoFilled: bool = False


class NoteList(BaseModel):
    notes: List[ParsedNote]


def read_nouns():
    """讀取目前的名詞資料，並確認根結構是陣列。"""
    try:
        with DATA_FILE.open("r", encoding="utf-8") as file:
            nouns = json.load(file)
    except (OSError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=500, detail="無法讀取 nouns.json") from error
    if not isinstance(nouns, list):
        raise HTTPException(status_code=500, detail="nouns.json 格式必須是陣列")
    return nouns


def generate_notes_with_fallback(client, image_bytes, mime_type, prompt):
    """依序使用主要模型、一次重試，再視錯誤狀況改用備援模型。"""
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=NoteList,
    )
    contents = [types.Part.from_bytes(data=image_bytes, mime_type=mime_type), prompt]

    def call_model(model_name):
        logger.info("使用 Gemini 模型：%s", model_name)
        return client.models.generate_content(
            model=model_name,
            contents=contents,
            config=config,
        )

    def log_failure(model_name, error):
        status_code = error.code if isinstance(error, genai_errors.APIError) else None
        logger.error(
            "Gemini 模型 %s 呼叫失敗：錯誤類型=%s，HTTP 狀態碼=%s",
            model_name,
            type(error).__name__,
            status_code if status_code is not None else "未知",
        )

    try:
        response = call_model(PRIMARY_MODEL)
        logger.info("主要模型 %s 呼叫成功", PRIMARY_MODEL)
        return response, PRIMARY_MODEL
    except genai_errors.APIError as error:
        status_code = error.code
        if status_code == 404:
            log_failure(PRIMARY_MODEL, error)
            logger.warning("主要模型不可用，切換至備援模型 %s", FALLBACK_MODEL)
        elif status_code == 429 or 500 <= status_code < 600:
            log_failure(PRIMARY_MODEL, error)
            logger.warning("主要模型發生暫時性錯誤，2 秒後重試一次")
            time.sleep(RETRY_DELAY_SECONDS)
            try:
                response = call_model(PRIMARY_MODEL)
                logger.info("主要模型 %s 重試成功", PRIMARY_MODEL)
                return response, PRIMARY_MODEL
            except genai_errors.APIError as retry_error:
                log_failure(PRIMARY_MODEL, retry_error)
                retry_status = retry_error.code
                if retry_status != 404 and retry_status != 429 and not (
                    500 <= retry_status < 600
                ):
                    raise
                logger.warning("主要模型重試仍失敗，切換至備援模型 %s", FALLBACK_MODEL)
        else:
            log_failure(PRIMARY_MODEL, error)
            raise

    try:
        response = call_model(FALLBACK_MODEL)
        logger.info("備援模型 %s 呼叫成功；最後使用模型：%s", FALLBACK_MODEL, FALLBACK_MODEL)
        return response, FALLBACK_MODEL
    except genai_errors.APIError as error:
        log_failure(FALLBACK_MODEL, error)
        raise


@app.post("/api/notes/parse", response_model=List[ParsedNote])
async def parse_notes(image: UploadFile = File(...)):
    """用 Gemini 從上傳圖片辨識德文名詞。"""
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="請在 .env 設定 GEMINI_API_KEY")
    try:
        image_bytes = await image.read()
        if not image_bytes:
            raise HTTPException(status_code=400, detail="上傳的圖片是空的")
        client = genai.Client(api_key=api_key)
        existing_topics = sorted(
            {topic for noun in read_nouns() for topic in noun.get("topics", [])}
        )
        prompt = (
            "請辨識圖片中的手寫德文名詞，逐項輸出名詞資料。保留德文變音符號（ä, ö, ü, ß），"
            "德文名詞首字母大寫，meaning 與 exampleMeaning 使用繁體中文。"
            f"topics 優先從現有分類選擇：{json.dumps(existing_topics, ensure_ascii=False)}。"
            "圖片未提供複數或例句時，才可合理補齊；autoFilled 必須設為 true，"
            "並在 plural 或 example 欄位有模型補齊時標示 true。未補齊則為 false。"
            "article 使用 der、die 或 das；pluralEnding 填寫常見複數詞尾或變化標記。"
        )
        mime_type = image.content_type or "image/jpeg"
        response, used_model = generate_notes_with_fallback(
            client, image_bytes, mime_type, prompt
        )
        result = NoteList.model_validate_json(response.text)
        logger.info("已使用模型 %s 成功取得並解析辨識結果", used_model)
        return result.notes
    except HTTPException:
        raise
    except Exception as error:
        if isinstance(error, genai_errors.APIError):
            status_code = error.code
            logger.error(
                "Gemini API 最終失敗：錯誤類型=%s，HTTP 狀態碼=%s",
                type(error).__name__,
                status_code if status_code is not None else "未知",
            )
            detail = f"Gemini API 呼叫失敗（HTTP {status_code}）：{error.message or type(error).__name__}"
        else:
            detail = f"圖片辨識失敗：{type(error).__name__}"
        raise HTTPException(status_code=502, detail=detail) from error
    finally:
        await image.close()


@app.post("/api/notes/commit")
def commit_notes(notes: List[ParsedNote]):
    """去除重複名詞、產生新 id，備份後以原子方式寫入。"""
    nouns = read_nouns()
    existing_keys = {
        (str(noun.get("word", "")).lower(), noun.get("article")) for noun in nouns
    }
    max_id = max(
        (
            int(match.group(1))
            for noun in nouns
            if (match := re.fullmatch(r"noun-(\d+)", str(noun.get("id", ""))))
        ),
        default=0,
    )
    additions = []
    for note in notes:
        entry = note.model_dump(exclude={"autoFilled"})
        key = (entry["word"].lower(), entry["article"])
        if key in existing_keys:
            continue
        max_id += 1
        entry["id"] = f"noun-{max_id:03d}"
        additions.append(entry)
        existing_keys.add(key)

    if additions:
        updated = nouns + additions
        temp_path = None
        try:
            # 先建立最新備份，再以同資料夾暫存檔原子替換。
            shutil.copy2(DATA_FILE, BACKUP_FILE)
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=DATA_FILE.parent,
                prefix="nouns-", suffix=".tmp", delete=False,
            ) as temp_file:
                temp_path = Path(temp_file.name)
                json.dump(updated, temp_file, ensure_ascii=False, indent=2)
                temp_file.write("\n")
                temp_file.flush()
                os.fsync(temp_file.fileno())
            os.replace(temp_path, DATA_FILE)
        except OSError as error:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)
            raise HTTPException(status_code=500, detail="寫入 nouns.json 失敗") from error

    return {"added": len(additions), "nouns": additions}


# API 路由都先註冊，最後才提供根目錄靜態網站。
app.mount("/", StaticFiles(directory=BASE_DIR, html=True), name="static")

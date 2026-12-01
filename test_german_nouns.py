"""從 note.jpg 擷取德文名詞，並以結構化 JSON 驗證結果。"""

import json
import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, RootModel


class AutoFilledFields(BaseModel):
    """記錄辨識結果中由模型推測或補充的欄位。"""

    word: bool = False
    article: bool = False
    plural: bool = False
    pluralEnding: bool = False
    meaning: bool = False
    topics: bool = False


class GermanNoun(BaseModel):
    """只包含名詞辨識及審閱需要的欄位。"""

    word: str
    article: Literal["der", "die", "das"]
    plural: str
    pluralEnding: str
    meaning: str
    topics: list[str]
    autoFilled: AutoFilledFields


class GermanNounArray(RootModel[list[GermanNoun]]):
    """以 Pydantic 根模型強制輸出 JSON Array。"""


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    image_path = base_dir / "note.jpg"
    load_dotenv(base_dir / ".env")
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")

    if not image_path.is_file():
        raise SystemExit(f"找不到圖片：{image_path}")
    if not api_key:
        raise SystemExit("請在 .env 設定 GEMINI_API_KEY 或 GOOGLE_API_KEY")

    prompt = """
只辨識圖片中的德文名詞，不要輸出其他詞類或例句。
筆記縮寫 r.、e.、s. 分別代表 der、die、das。複數常記成字尾，請將字尾接回單數形成 plural；
例如「r. Tisch, -e 桌子」應輸出 Tisch、der、Tische、-e、桌子。
保留變音符號。不可憑空補造筆記沒有依據的資訊；不確定欄位留空。
autoFilled 必須逐欄標記 word、article、plural、pluralEnding、meaning、topics 是否為推測或補充。
只輸出符合結構的 JSON Array，不要加入 Markdown 或其他文字。
""".strip()

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=[
            types.Part.from_bytes(
                data=image_path.read_bytes(),
                mime_type="image/jpeg",
            ),
            prompt,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=GermanNounArray,
        ),
    )

    # 先用 json.loads 解析，再以 Pydantic 確認陣列及欄位限制。
    parsed = json.loads(response.text)
    nouns = GermanNounArray.model_validate(parsed).root
    print(json.dumps([noun.model_dump() for noun in nouns], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

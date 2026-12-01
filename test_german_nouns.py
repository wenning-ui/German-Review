"""從 note.jpg 擷取德文名詞，並以結構化 JSON 驗證結果。"""

import json
import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, RootModel, field_validator


class GermanNoun(BaseModel):
    """每個名詞都必須符合的欄位結構。"""

    id: str
    word: str
    article: Literal["der", "die", "das"]
    plural: str
    meaning: str
    topics: list[str]
    example: str
    exampleMeaning: str
    pluralEnding: str

    @field_validator("pluralEnding")
    @classmethod
    def validate_plural_ending(cls, value: str) -> str:
        allowed = {"¨", "-", "-e", "-en", "-er", "-s", "¨-e"}
        if value not in allowed:
            raise ValueError(f"不支援的複數詞尾標記：{value}")
        return value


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
請完整辨識圖片中的所有手寫德文名詞，每個名詞輸出一個物件。
若筆記只寫單字與中文，請自動補齊正確定冠詞、複數形、複數詞尾變化、
適合的主題標籤、自然的德文例句，以及繁體中文例句翻譯。
保留德文變音符號 ä、ö、ü、ß，且德文名詞首字母大寫。
article 只能是 der、die、das。pluralEnding 只能從以下選擇：
¨、-、-e、-en、-er、-s、¨-e。id 依辨識順序編號為 noun-001、noun-002，依此類推。
只輸出符合結構的 JSON Array，不要加入 Markdown 或其他文字。
""".strip()

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model="gemini-2.5-flash",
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
    for index, noun in enumerate(nouns, start=1):
        expected_id = f"noun-{index:03d}"
        if noun.id != expected_id:
            raise ValueError(f"id 順序錯誤：預期 {expected_id}，收到 {noun.id}")

    print(json.dumps([noun.model_dump() for noun in nouns], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

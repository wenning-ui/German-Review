# Deutsch Lernen｜德文選修課複習系統

使用原生 HTML、CSS 與 JavaScript ES Modules。專案目前提供名詞、動詞、國家與語言，以及數字學習頁面。

## 專案結構

```text
.
├── index.html
├── assets/                 # 圖片與圖示（目前尚無資產）
├── css/
│   ├── base.css
│   ├── layout.css
│   ├── components.css
│   ├── nouns.css
│   ├── verbs.css
│   ├── countries.css
│   └── numbers.css
├── data/
│   ├── countries.json
│   ├── languages.json
│   ├── nationalities.json
│   ├── numbers.json
│   ├── nouns.json
│   ├── prepositions.json
│   └── verbs.json
├── js/
│   ├── data.js
│   ├── main.js
│   ├── utils.js
│   └── modules/
│       ├── countries.js
│       ├── numbers.js
│       ├── navigation.js
│       ├── nouns.js
│       └── verbs.js
└── tests/
    └── data.test.mjs
```

## 啟動

在專案根目錄啟動 FastAPI（筆記圖片辨識與名詞提交需要此後端）：

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn server:app --reload --port 8000
```

瀏覽 `http://localhost:8000`。FastAPI 會在同一來源提供前端與 `/api/notes/*` 路由；Gemini API 金鑰請放在 `.env`。不要以 `file://` 開啟 HTML。

## 測試

```sh
npm test
```

## 開發說明

- `index.html` 放置入口與各頁面的語意化結構，CSS 依 base、layout、components、nouns、verbs、countries、numbers 順序載入。
- `js/main.js` 僅負責初始化；頁面邏輯放在 `js/modules/`。
- `js/data.js` 統一載入 JSON 並檢查必要欄位；資料需維持 `data/` 內的獨立 JSON 檔。
- 名詞必要欄位：`id`, `word`, `article`, `plural`, `pluralEnding`, `meaning`, `topics`。Gemini 新增名詞另含逐欄記錄推測來源的 `autoFilled`；舊名詞可保留選填的 `example`、`exampleMeaning`，新名詞不需要例句。
- 動詞資料欄位：`id`, `infinitive`, `meaning`, `meanings`, `type`, `conjugation`, `specialChanges`, `valency`, `examples`, `topic`。`meaning` 保留主要短義，`meanings` 可列出多種中文義項。`valency` 是多筆用法陣列，每筆有唯一 `id`、`usage`、`type`、中文 `meaning`，並可帶 `case`、`preposition`、`grammarNote`。`examples` 可有多筆情境，使用 `sentence`、`translation`、`context`，並可用 `grammarNote` 與 `valencyId` 補充和連結用法。高亮須由 `specialChanges` 明確指定 `person`、`highlight` 與 `mode`（`whole` 或 `substring`）。
- 新增圖片或圖示時放入 `assets/`，新增資料檢查可擴充 `tests/`。
- 國家與語言模組 `js/modules/countries.js` 讀取獨立的國家、語言、國籍與介系詞 JSON，並以 ID 關聯。國名介系詞形式逐筆明列；無冠詞國名使用 `nach`，有冠詞國名使用其 Dativ / Akkusativ 形式。
- 數字模組 `js/modules/numbers.js` 依 `data/numbers.json` 分類呈現基數、整十數、組合數字、序數與特殊拼字規則。局部橘色標記由各筆 `specialChanges` 的字串和位置控制。

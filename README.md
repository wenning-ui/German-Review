# Deutsch Lernen｜德文選修課複習系統

使用原生 HTML、CSS 與 JavaScript ES Modules。專案目前提供名詞與動詞複習頁面。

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
│   └── verbs.css
├── data/
│   ├── nouns.json
│   └── verbs.json
├── js/
│   ├── data.js
│   ├── main.js
│   ├── utils.js
│   └── modules/
│       ├── navigation.js
│       ├── nouns.js
│       └── verbs.js
└── tests/
    └── data.test.mjs
```

## 啟動

在專案根目錄執行：

```sh
python3 -m http.server 8000
```

瀏覽 `http://localhost:8000`。ES Modules 與 `fetch` 需要透過本機 HTTP 伺服器開啟，不要直接以 `file://` 開啟 HTML。

## 測試

```sh
npm test
```

## 開發說明

- `index.html` 放置入口與各頁面的語意化結構，CSS 依 base、layout、components、nouns、verbs 順序載入。
- `js/main.js` 僅負責初始化；頁面邏輯放在 `js/modules/`。
- `js/data.js` 統一載入 JSON 並檢查必要欄位；資料需維持 `data/` 內的獨立 JSON 檔。
- 名詞資料欄位：`id`, `word`, `article`, `plural`, `meaning`, `topics`, `example`, `exampleMeaning`, `pluralEnding`。
- 動詞資料欄位：`id`, `infinitive`, `meaning`, `type`, `conjugation`, `specialChanges`, `valency`, `examples`, `topic`。高亮須由 `specialChanges` 明確指定 `person`、`highlight` 與 `mode`（`whole` 或 `substring`）。
- 新增圖片或圖示時放入 `assets/`，新增資料檢查可擴充 `tests/`。

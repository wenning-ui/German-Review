# 專案規則
- 這是德文名詞複習網站，使用者是程式初學者。
- 只使用原生 HTML / CSS / JavaScript，不要使用框架或額外套件。
- 名詞資料來源是 data/nouns.json；必要欄位：id, word, article, plural, pluralEnding, meaning, topics(陣列)。Gemini 新增資料需帶 autoFilled(逐欄布林值物件)；舊資料可沒有此欄，example、exampleMeaning 也可保留，新增名詞不要求例句。
- 每次只做我要求的那一件事，不要順便重構或修改無關檔案。
- 不要改動現有的視覺設計；需要新樣式時，只在 css/style.css 末尾新增。
- 程式碼加上簡單的繁體中文註解。
- 完成後用繁體中文簡短說明：改了哪些檔案、我該怎麼測試。

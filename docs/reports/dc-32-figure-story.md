# dc-32 劇情模式畫面接進遊戲（改底 v66-r7；請用 dc-32-figure-story-r7.patch，r6 版作廢；不用另套 dc-30）

- 入口：店內點小人 → 聊天 → 劇情頁。預覽版網址加 `?figureStory=1` 才換成新版面；公開版一律現行頁。
- 流程：開場一句 → 換人 → 搭話 → 做事／離開／右上「返回」。用既有台詞庫，沒有新寫台詞。
- r7 修正：貼圖改走資源服務借用（borrowFrameInto），不再自己 resources.load／addRef／decRef；Set/Map 展開拿掉；刪掉重複的 PREVIEW 匯入。基準檔沒改。
- 驗證（r7 上）：全套 24440 過、4 略過、0 紅；bypass 0、selfdraw 0、tsc 0；資源繞過點、展開、語法、I18nMissingKeys、UiSelfDrawGuard 都過。
- 沒測：引擎實跑與畫面（劉海安全區沒處理）、大頭照實際載入、轉向。

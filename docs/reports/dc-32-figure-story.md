# dc-32 劇情模式畫面接進遊戲（底 v66-r6，含 dc-30 內容，不用另套 dc-30）

- 入口：店內點小人 → 聊天 → 劇情頁。預覽版網址加 `?figureStory=1` 才換成撿回的新版面；不加仍是現行劇情頁。公開版一律現行頁。要直接打開請說一聲（改一行）。
- 一段看得完：開場一句 → 換人 → 搭話（換下一句）→ 做事／離開／右上「返回」。用的是既有台詞庫，**沒有新寫任何台詞**；資料裡沒有多句連續劇本，所以「一段」就是這個流程。
- 按鈕全用 ui/kit（mountUiButton、uiPress），板子用 MaterialPlate；節點名沿用 `FigureStory`，既有「有疊層時不趕人」判斷照用。
- 驗證：tsc 0、TS2304／2552 0；LifeFigureStoryPage 2、LifeFigureStoryView 4、FigureStory 12、I18nMissingKeys 4、UiSelfDrawGuard 4 全過。全套未跑。
- 沒測：引擎實跑與畫面（劉海安全區沒處理）、大頭照實際載入、轉向。沒做可點原型。

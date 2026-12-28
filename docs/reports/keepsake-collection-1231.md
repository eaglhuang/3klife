# 信物收藏庫合併版（r13＋dc-44 底，預覽 ?keepsake=1，預設關）

底：r13 ＋ E dc-44（cloud/E-proto 8a39e587b1）。補丁 docs/patches/keepsake-collection-1231a.patch，已驗證能乾淨套在該底上。
- 入口：大廳左緣「收藏 n/7」鈕（dc-44 原有）；件數＝收藏裡的件 ∪ 現有紀錄推得出的件。
- 收藏：寫入既有 COL 框架（collection.unlock／get，collectionState），沒有新存檔欄位；拿過不收回；舊存檔第一次進大廳依現有紀錄補記。
- 清單：只有一份，在 assets/resources/data/keepsake-shelf.provisional.json（暫定：件名、取得方式、來歷句）；取得條件在 assets/scripts/shared/collection/KeepsakeShelfData.ts 的 CONDITIONS（換件要兩處一起改）。
- 點開：已得的件顯示來歷句（靜態文字）。
- 不發獎勵、加成維持 0（不顯示）、不進戰鬥、半數／集滿不顯示、不做「重新開始仍保留」。

未做，停下回報：
1. 擺一件到大廳：需要記住「擺哪件」，要新存檔欄位，未做。
2. 點開看「當時的事」：需要記下解鎖當時的細節（哪一季、誰），同樣要新欄位，未做；目前只有靜態來歷句。

自查四題
1. 有得選：不足。只能看，沒有選擇；擺件待第 1 項裁定後補。
2. 有回應：弱至中。件數會變，新收錄會跳提示，但只在下次進大廳補記時出現，不是事件當下。
3. 接得上：收藏層成立（寫入→讀回→補記冪等，有往返測試）；對戰鬥、獎勵、加成沒有接，依規格不接。
4. 可以調：件名、取得方式、來歷句改資料檔；取得條件改 CONDITIONS；未定的獎勵與加成留空。

檢查
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 收藏相關 17 條（含 E 的 KeepsakeShelf 測試）、I18nMissingKeys、UiSelfDrawGuard：全綠。
- cocos 型別檢查（cc-check）：改動的 hunk 內沒有新錯；既有檔案的錯誤與本次無關。
- 全套 npm run test:unit：24650 過、1 紅、4 略過。紅的是 I18nPermission「版內政策檔可載入…」，原因是 r13 自己改了 i18n 分片（與主線比對），本補丁沒有碰 i18n-src 或 assets/resources/i18n。
- 未在引擎裡看畫面；大廳入口鈕位置未實機確認。新 .ts／.json 未手寫 .meta，需編輯器匯入後產生。

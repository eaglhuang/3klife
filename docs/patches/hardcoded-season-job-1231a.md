# PROG-hardcoded-season-job-1231a：通行證與轉職畫面寫死中文改走翻譯鍵

基底 282e02b54c（worktree：/tmp/claude-0/s/630551815126/scratchpad/wt-rest）。補丁：/tmp/claude-0/s/630551815126/scratchpad/wk/hardcoded-season-job-1231a.patch（已 `git add`，未 commit、未 push）。

## 改了什麼
- SeasonPassController（季度通行證）：`seasonPassView` 新增可選參數 `tr: ZhTr = zhOnly`；狀態字、軌道名、獎勵列、等級列、里程碑、按鈕、一鍵領取提示全部改走 `ui.pass.*` 鍵。沒給翻譯器時輸出與改版前逐字相同。控制器 deps 新增可選 `tr`。
- JobChangeController（轉職）：deps 新增可選 `tr`，私有 `_t` 與 `_className`。`getFlowView` 的武將資訊、副職能力、轉職令數、副職按鈕、購買按鈕，以及 `confirm`／`buyOrder` 的結果提示改走 `ui.jobchange.*` 鍵；主職與副職名沿用既有鍵 `ui.nurture.career.warrior`／`scholar`。
- LobbyScene.ts（`_mountJobChange`）與 lobby/LobbySeasonPopups.ts（`mountSeasonPass`）各加一行 `tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)`。
- 申請檔 i18n-requests/PROG-hardcoded-season-job-1231a.json（36 筆）與 .translations.json（zh-CN／en／ja 各 36 筆）。
- 新測試 tests/HardcodedSeasonJob1231.test.ts（9 項）。

## 筆數
- 寫死中文改走鍵：36 筆新鍵（通行證 24、轉職 12）。
- 重用既有鍵 3 個：`ui.close`（關閉）、`ui.nurture.career.warrior`（武官）、`ui.nurture.career.scholar`（文官）。
- 檢查器對兩筆給「與既有鍵同字」的建議（第 {0} 級 同 ui.governor.ux.level；黃金 同 UI_SHOP_TAB_GOLD），未採用，理由是這兩筆屬於不同畫面的語意，保留專用鍵；只是警告，不擋。

## 沒有改的與原因
- JOB_CHANGE_REJECT_TEXT、JOB_CHANGE_TITLE_*、JOB_CHANGE_DONE_TEXT 等匯出常數：既有測試直接比對字串值，本批不動；拒絕原因（年齡、轉職令不足等）與空狀態文字因此仍是中文原文。
- 規則、價格（JOB_CHANGE_ORDER_OFFER.price 只嵌入文字，數值未動）、存檔結構、SAVE_VERSION、RuleVersion、戰鬥規則、武將台詞、i18n 主翻譯檔、.meta 均未動。
- Academy*、BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle、培育院院子銜接、大街換季底圖均未碰。
- 範圍外的區塊（養成、存讀檔、設定中仍寫死的其他檔案）未處理；本批只做通行證與轉職兩個檔。

## 測試
- 新測試 HardcodedSeasonJob1231：9/9 通過（沒給翻譯器時中文逐字相同；給翻譯器時每句都走鍵且去掉標記後與原文相同；通知與控制器 toast；申請檔原文、鍵名、佔位符、三語同鍵）。
- 相關既有測試（bash ../run.sh）：SeasonPass 7/7、JobChangeController 13/13、JobChangeEntry 8/8、JobChange 9/9、JobChangeOrderPurchase 6/6、JobChangeWiring 7/7、LobbyChronicleQueue1226 11/11、ScreenOrientationTier 14/14、FirstTenMinutesFix 5/5，全部通過。
- `timeout 600 npx tsc -p tsconfig.test.json --noEmit`：rc=0。
- `node tools_node/i18n-requests-check.js`：rc=0，OK 10212 requests，298 warnings（其中本批僅上述 2 筆同字建議，其餘為既有檔案）。
- 限制：LobbyScene.ts 與 LobbySeasonPopups.ts 不在 tsconfig.test.json 編譯範圍，改用臨時 tsconfig 檢查，產生 154 筆既有 cc mock／strict 型別錯誤，沒有落在本批改動的行上；這不是完整的 Cocos 編譯。
- 未跑：完整測試套件、Cocos 建置、實機畫面（maxWidth 只依文字寬度估算，未用版面渲染確認）。

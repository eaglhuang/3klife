# first-year-copy-keys-1228b

基底：origin/cloud/stack-1228-b（dbddd3cb4f），單一提交。

- `todayThree.hint.season_here`：steward 分支沒有譯文，內建中文退路改短句「按亮起的按鈕，推進一季。」（申請檔 zhTW 同步）。測試鍵數 9→10，主表併入前後都算同一份鍵集合。
- `sortie.block.needsAcademy` maxWidth 8→14（定義在 i18n-requests/PROG-age15-text-1228.json；寬度算法見 docs/i18n-requests.md）。
- 第 6 步改整句鍵 `year1.goal.top3_sprint.line`（{0}＝目標文字），申請限寬 14。舊鍵 `year1.goal.top3_sprint.how` 程式不再讀；steward 分支已有它的譯文，可撤。
- docs/reports/first-year-keymap-reply.md：77 格逐格回覆（沿用鍵 19、畫面沒這格 29、功能未做 25、需改程式 4；不確定 47）。
- 驗證：tsc 0 錯，相關 Suite 通過；未跑全套、未實機。

套用順序：接在 first-year-copy-final-1228b 之後。兩支疊起全套 23374 過／1 紅（框圖缺檔）。

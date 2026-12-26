# 出戰 15 歲改字後可刪的舊翻譯鍵（主翻譯檔由管理員處理）

套用 docs/patches/deploy-age-15-text-1228a.patch 並把 i18n-requests/PROG-age15-text-1228.json 併入四語後，下列鍵沒有程式再讀：

- `ui.opening.starter_child_hint`
- `ui.academy.empty_guard.too_young_seasons_desc`
- `ui.academy.empty_guard.btn_go_nurture`（tests/i18n-width-budget.json 有一行同名，一起刪）

暫時不能刪：`sortie.block.notGraduated`、`sortie.block.notGraduated.fix`（SortieBestLineup.ts 的原因對照表仍用它當代號，畫面已改顯示新鍵）。

沒改：`ui.onboarding.youth.zhaoyun.quote`。那是武將台詞（D 線不寫台詞），目前也沒有程式在讀；接上前請台詞負責人改。

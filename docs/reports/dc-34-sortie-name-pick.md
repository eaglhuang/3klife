# dc-34 出征編制點名直選參謀官／副官（預設關）

- 補丁：`/tmp/claude-0/s/419026905173/scratchpad/patch/dc-34-sortie-name-pick.patch`（底 `08d4fae62`，含規則層 cand-formation）
- 工作樹：`/tmp/claude-0/s/419026905173/scratchpad/wt-pick`（未提交、未推送）

## 規則檢查結論
`choose()` 沒有繞過資格檢查。它走 `GameSession.setSortieSupport`，主將兼任、同名血統、未滿 15 歲、精力不足、不在名冊都會被拒絕，編制不變（真的控制器＋GameSession 測過）。

## 改了什麼
- 新檔 `assets/scripts/ui/components/SortieNamePickPanel.ts`：全頁名單，用 `mountUiPopup`、`mountUiButton`、`mountBackButton`。含「不派」、現任標示、翻頁、拒絕原因列。
- `LobbySortieSetup.ts`：參謀官／副官欄位在開關開著時改開名單；`closeSheets` 一併關；編制頁重畫時名單跟著重畫。面板掛在 Canvas 上。
- `SortieSetupController.choose`：成功時改呼叫 `clearRecommendation()`，和頭像列選人一致（清掉舊推薦理由與一鍵最佳的復原快照）。這不是資格漏洞的修補。
- 開關：`PREVIEW` 且網址 `?sortieNamePick=1`。`PREVIEW` 只在 Creator 預覽為真，打包出去的網頁版加參數也不會開。
- 文字：新鍵 `sortie.namePick.current`（`i18n-requests/1228-dc34-sortie-name-pick.json`，繁中後備在程式裡）；其餘重用 `sortie.none`、`sortie.pick.title.*`、`combo.prev`、`combo.next`、`ui.kit.back`。

## 和舊頭像列的差別
- 名單不列另一格的現任者，所以不能在名單裡直接對調（舊頭像列可以）。
- 名單不列不能出戰的人，也不寫原因；同名血統照列，點了才顯示拒絕原因。
- 沒有頭像、排序、長按看招式。
- 標題沿用現有的「換後勤官」，畫面上沒有「副官」字樣。

## 測了什麼
- 單檔測試通過：SortieNamePick 6、SortieFormationActions 5、UiSelfDrawGuard 4、I18nMissingKeys 4、I18nRequests 4、UiKit 12、SortiePicker 8、SortieLoadoutPreset 11、SortieLoadoutWindow 16、SortieRosterStripAndBestLineup 15、SortieSceneGambitToggle 3、SortieInviteComingSoon 3、SortieLoadFail 1、FirstYearStageProtection 10。
- `tsc -p tsconfig.test.json --noEmit` 0 錯；`tscall.sh` 的 TS2304／2552 為 0。
- 面板掛載點擊：390×844、844×390 兩種尺寸（測試替身），按鈕中心在內容區內。

## 沒測什麼
- 沒在 Creator 預覽或實機看過畫面，沒有截圖；文字寬度、層級、與返回鍵是否重疊都沒目視。
- 大廳接線（欄位點擊開面板、轉向、關窗）沒有自動測試。
- 沒跑全套測試。

- 底 r6 本機做、在 r7 上 `git apply --check` 通過（未在 r7 重跑測試）。

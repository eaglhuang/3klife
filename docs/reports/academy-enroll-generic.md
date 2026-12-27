# 「入學失敗 sess.err.generic」調查（基準 1434115db4）
結論：不會卡死正常玩家。經濟健檢的失敗是腳本造成；另有一個小的提示文字缺陷（已附補丁）。
## 1. 原因碼
- `E330 <武將> 已被 governance（farming）占用`。
- ui/core/AcademyApi.ts:109 unwrap 丟一般 Error → AcademyFlowController.enroll 的 acceptTask → `_failText`（約 :1075）非 AcademyActionError 一律顯示 generic。
## 2. 性質
- 合理擋下（修業與內政主事互斥，data/occupancy-matrix.json），不是狀態殘留；任務沒開成，入學令會退（LobbyScene.ts:2727）。
- 重現方式：tenyear-playstyles 補丁 + TEN_EXPLORE=1 跑 4 年，3 次失敗全是 zhao-yun 任主事。
- 限制：原 wt-ec 驅動已移除。「積極局＝有做官職任命」是依 out/econ/report.md 的玩法描述推定；原紀錄 Y2 起每年春失敗。
## 3. 真玩家會不會碰到
- 主事者：不會看到 generic。UI 傳 `isGovernor`（LobbyScene.ts:2735），入學鈕變灰並顯示「正任內政主事，卸下後才能入學」。
- 腳本問題：TenYearPlayDriver 的 makeAcademy 寫死 `isGovernor: () => false`，而 explore 會任命主事。應改成和 LobbyScene 相同的判斷。結業 3 次 vs 11 次的比較因此不可採信。
- 會看到 generic 的情況（讀碼推得，未逐一實跑）：候選人正在大廳任務／派遣、綁定傭兵、或待產（GameSession.ts 約 :2648–2654；matrix 未列 academy 放行，一律擋）。畫面鈕是亮的，按了才失敗。
- 起始年份：沒有固定年份，有上述占用即可能。
- 救得回：改選別人，或等任務回來／生產完、解除傭兵後再入學；主事可在內政面板卸任。不損入學令、不壞檔。
## 4. 為何籠統、該顯示什麼
- `_failText` 只認 AcademyActionError，占用錯誤被當成程式例外。
- 既有文字：`enroll.err.failed`「入學失敗：{0}」+ `ui.domestic.pick.status.occupied`「忙別的事」。
## 5. v64（ae06a01459）
- 同樣有：_failText 相同（:1101–1106），dispatch／medical 占用讀取器也在；主事者同樣先被 isGovernor 擋下（:1012）。
## 補丁 /tmp/claude-0/s/290967889439/scratchpad/out/acad/fix.patch
- enroll 遇 E330 改顯示「入學失敗：忙別的事」；不動存檔、價格、翻譯主檔、RuleVersion。
- 新測試在 tests/AcademyEnrollGovernor.test.ts：改前紅（顯示 sess.err.generic），改後 2/2 綠。
- AcademyFlowController 82/82、FlowWire 14/14、Reentry 7/7；tsc 對改到的兩檔無錯。未跑全套。

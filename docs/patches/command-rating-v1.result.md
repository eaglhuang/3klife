# 綜合統兵評價 v1 結果

基底：cloud/v66-r66 @ 9fb77914。改動範圍：只改 tests/CommandRating.test.ts（公式、存檔、畫面、LobbyScene 皆未動）。

## 做了什麼
- 四項未接系統（戰法、世家、道具、人脈）全部維持權重 0，項目留在公式中，未新增功能。
  - 戰法（tactic）：戰場政策為 live-excluded（地格戰法已直接改攻擊，1231b 刻意排除，避免重複計算）。接上會改戰場輸入，超出範圍。
  - 世家（family）：戰場政策為 live-excluded（兄弟齊心光環已生效）。同理不接。
  - 道具（item）：戰場政策為 unreadable，戰場無攻防道具數；出陣道具數只在大廳端，需動 LobbyScene（禁止）。
  - 人脈（network）：戰場政策為 unreadable，武將沒有人脈關係數。
- 畫面：CommandRatingPanel.ts 只顯示等級字母與原因文字，沒有數字。未改動。
- 新增測試：戰鬥目錄不引用評價模組；評價呼叫不改變戰場乘數。
- 上一輪測試保留：八來源在公式中、未實裝權重 0 且守門無問題；權重全 0 時評價逐位元相同；大廳接線。
- 開關預設值未改（?commandRating=1 仍預設關）。

## 驗證
- npm ci：成功（362 packages）。
- node tools_node/i18n-requests-check.js：OK（11267 requests，437 warnings 為既有翻譯寬度提示，非本次改動）。
- npx tsc -p tsconfig.test.json --noEmit：0 errors。
- 單檔執行（ts-node，runner 放在專案外）：CommandRating、CommandRatingBackCorner、PopupReopenTwice、TroopCommandBonus、TroopCommandBattle、IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard，合計 69 passed，0 failed。
- 守門 IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard：均在上述 69 項內通過。
- 未跑全量 test:unit（時間長，未執行）。

## 還缺什麼
- 四項系統的真正資料來源（戰法數、世家出陣數、出陣道具數、人脈數）。需大廳端組輸入，且戰場政策需先改，屬另案。
- 全量 test:unit 未跑。

建議：下一步先決定戰法與世家在統軍加成裡要不要「算一次」（改戰場政策 1231b），再接輸入。

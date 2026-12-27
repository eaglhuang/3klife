# 兩支小補丁（測於 d7c75b8309；在 4c8068bcbe 可直接套用）

## tally-effect-active-switch.patch
判定沒有寫死卡名，但原本「主動招接上後自動解除」做不到（沒有執行期訊號）。改法：`TALLY_ACTIVE_CASTABLE=false`；接上時改 true，有實作主動招的卡就不再標。守門測試比對原始碼有沒有人呼叫 `.triggerTigerTallySkill(`，跟開關不一致就紅。限制：若用別的函式名接放招路徑，這支測試抓不到。

## origin-shared-text.patch
出身選擇的人名／開場白（24）查不到自己的鍵時改查 `ui.origin.opening.*`（teacher→scholar）；英靈卡「關閉」改查 `common.close`。四語系測試通過。
不共用（同字但語境不同）：`糧食`、`鹽`、`騎兵`（州特產，已走申請）。

## 驗證
兩支疊在一起：全測 24058 過／5 紅（已知缺美術），型別 TS2304／TS2552＝0。沒實機看畫面。

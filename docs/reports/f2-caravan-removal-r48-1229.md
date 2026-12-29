# F2：砍掉商隊提議（底 r48 `27805ccf5`）

補丁 `docs/patches/f2-caravan-removal-r48.patch`（15 檔，+124 −151；含新測試 `tests/RivalCaravanRhythm.test.ts`）。總PM 若決定本機刪就作廢。

## 做了什麼
- 不再產生 TRADE 提議；彈窗、外交畫面的商隊分支刪掉。
- 舊存檔未回覆的 TRADE 讀檔時丟掉：無待回覆、無紅點。
- 求盟節奏：原本輪到交易的那次改成「佔本季名額＋該國冷卻 4 季」，不出提議。固定亂數跑 40 季、每次立刻回覆，求盟季別與舊版相同（1、5、10、20、31）。

## 照派工單之外的取捨
- `tradeAskFood`（600）與 `PROPOSE_TRADE` 判斷保留，當佔位用；刪掉會改變求盟季別。`tradeGiveGold` 已刪。
- `TRADE`／`REFUSE_TRADE` 邦交事件留著（現在沒人用）。

## 待裁
- `hasNewEnvoy`（`GameSession.ts` 拜帖錦囊）原本把商隊也算使者上門；現在那些季不會送，拜帖取得變少。沒改。

## 主翻譯檔要移除的鍵（未動主檔）
- `ui.rival.proposal.trade`、`ui.rival.proposal.trade_ask`、`ui.rival.notice.trade_title`、`ui.rival.proposal.accept_trade`
- `RivalText.ts` 已刪 `ui.rival.ux.traded`、`ui.rival.ux.trade_refused`
- 可能成孤兒、未逐一查證：`ui.rival.ux.envoy_trade_sub`、`envoy_trade`、`trade_yes`、`trade_no`、`food_short`

## 驗證
- 型別 0 錯；相關套件與三支守門 147／147。
- 節奏測試在漏記冷卻的版本跑過紅。讀檔丟商隊的測試沒在舊版跑過。
- `LobbyScene.ts` 不用改。
- 沒驗到：全套測試、compute-gate、實機讀舊檔。

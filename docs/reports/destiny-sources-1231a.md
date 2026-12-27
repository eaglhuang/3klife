# 天命值不同步（名將池；v66 282e02b54c，不改程式）

**哪個才是真的：天命商店那個（獎池累計 `reward.pity` tally）。** 兌換扣的是它（`ui/scenes/LobbyScene.ts` 兌換路徑走 `port.redeem`）。畫面另一個數字讀舊保底表 `pullCount % 200`（`core/gacha/LocalGachaApi.ts` listPools），銅錢／靈玉抽卡不會寫它。

## 玩家會看到什麼
- 名將池抽了 250 次：詳情寫「天命值 0 / 200」，打開天命商店卻「可兌換 1 次」。
- 反過來，黃金召喚與召喚券只加舊保底表：詳情的天命值會漲，商店不算（讀碼推定，未實機）。
- 限定池單機兩邊都讀舊保底表，一致。教官池藏天命值。

## 最小修法
`listPools` 在 `rewardView` 有值時，向 `port.tally(poolId)` 取數：`destinyCurrent = 200 - toNext`（抽卡回應的 pity 同樣處理）。只改顯示，不動存檔與兌換。
要另外決定：黃金召喚／召喚券該不該累天命值（見 gold-ticket-pity-choices-1231a.md）；選「不算」的話，上面的修法已足夠。

附紅測試 `destiny-one-source-test.patch`（`tests/DestinyOneSource.test.ts`，現在紅，修好應轉綠，勿先疊）。

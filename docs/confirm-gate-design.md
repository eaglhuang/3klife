# 共用「確認防穿過」小工具：`ConfirmGate`

狀態：**工具與單元測試已寫，沒有接進任何畫面**（本輪不改遊戲程式）。沒在 Cocos／實機點過。
行號以 `fix/outing-events36-wording-1225` @ `7f012b39f0` 為準，相對 `assets/scripts/`。行數是估計，沒有實作驗證。

## 為什麼

`TapGuard` 只擋同一節點 300ms 內的第二下。現有二次確認沒有（或只有 500ms）最短間隔，手指快按兩下就一次做完「提示＋確認」。

## 介面

`core/systems/ConfirmGate.ts`，不依賴 cc：

```ts
const gate = new ConfirmGate({ expireMs: 5000 });   // minGapMs 預設 800
switch (gate.press(`${poolIndex}:${count}`)) {
    case 'armed':     /* 顯示「再按一次確定」 */ return;
    case 'ignored':   return;                        // 按太快：不提示、不扣
    case 'confirmed': break;                         // 成交
}
```

- `key` 要帶「買什麼」（池＋次數、掛單 id、武將 id），目標一換就得重新確認，順便擋掉列表遞補。
- 被擋的按壓不重新起算：一直狂點的人，過 800ms 仍會成交。要改成「每按一下重新起算」是一行的事，但依指示先照「前 800ms 不接受」做。
- `cancel()`：換頁、關窗、切換目標時呼叫。`isArmed(key)`：給按鈕文字用。

## A. 已有二次確認，可直接套

| 入口 | 檔案:行號 | 現況 | 怎麼改 | 約幾行 |
|--|--|--|--|--|
|名將池／紅顏池抽卡|`ui/scenes/LobbyScene.ts:1027-1028、10143-10154`|5 秒內再按即扣（最多 1350 靈玉）|兩個欄位換成一個 `ConfirmGate({expireMs:5000})`，判斷段換成上面的 switch|8|
|橫屏百寶閣|`ui/core/ShopMainController.ts:43、57、68、72-77、106`|再按同列即扣（最高 100 精元）|`_pendingIndex` 換成 gate（key＝列號）；`ShopMainDeps` 加 `now?` 給測試|10（另 `tests/ShopMainController.test.ts` 要給假時鐘）|
|天命商店兌換|`ui/core/DestinyShopController.ts:94`（`DESTINY_CONFIRM_GAP_MS = 500`）、`LobbyScene.ts:7951`|已有 500ms 間隔|不必換工具，要一致就把常數改 800|1|
|武將退役（不可逆）|`ui/core/RetirementFlowController.ts:131-135`|同一武將再按即退役，只靠 TapGuard（讀碼，未實跑）|`_confirmId` 判斷換成 gate（key＝武將 id），`cancel()` 一併呼叫|6（三支 Retirement 測試要給假時鐘）|
|戰鬥撤退（判敗）|`core/systems/BattleSettingsView.ts:58-61`|第二下不看時間（讀碼，未實跑）|`retreatClick` 加 `now - armedAt < 800` 時維持待確認|2（現有測試間隔 3000ms，不受影響）|

撤退與退役不花錢，但無法復原。「結束回合」確認（`ui/components/ActionCommandComposite.ts:669-678`）是否要套由企劃決定，快速結束是常見操作。

## B. 目前一按就成交，要先加「待確認」提示

| 入口 | 檔案:行號 | key | 約幾行 |
|--|--|--|--|
|比武參戰（只在要收費時確認）|`ui/scenes/LobbyScene.ts:3765`、`ui/core/TournamentPanelController.ts`|`tournament-play`|10|
|外交送禮|`ui/coreux/DiplomacyPage.ts:117`|國家 id|8|
|市集看板買進|`ui/life/cocos/LifeListingBoardPanel.ts:134、183`|掛單 id|10|
|結業戰法|`ui/core/AcademyGraduationController.ts:217`|戰法 id|10|
|升學堂|`ui/core/AcademyFlowController.ts:1298`|設施 id＋目前等級|8|
|心願祭壇買卡即用|`ui/core/WishAltarController.ts:81`、`ui/scenes/lobby/LobbyWishOfferPanels.ts:59`|格號|8|
|傭兵／女將招募|`ui/scenes/LobbyScene.ts:4339-4340`|`trial`／`female`|8|

## 不適用

- 外交使者「同意」（`DiplomacyPage.ts:97`）：問題是下一位使者出現在同一位置，用確認閘會讓每位都要按兩下。建議回覆後先顯示結果頁。

# 共用「確認防穿過」小工具：`ConfirmGate`

狀態：已接 4 處（武將退役、戰鬥撤退、橫屏百寶閣、天命商店），以 `test/stack-1226-c` @ `f5c0c84d8b` 為底驗過；其餘入口未接。名將池十連由本機生活圈組處理。沒在 Cocos／實機點過。

| 提交 | 內容 |
|--|--|
|`252a52ca7`|武將退役|
|`b5ebbc8ad`|戰鬥撤退（`retreatClick` 用同一個間隔常數）|
|`c2e4cdcb7`|橫屏百寶閣|
|`2ce684bac`|天命商店；畫面端的 `createTapGuard` 拿掉，否則確認閘看不到太快的那下|

套這四個之前要先有 `core/systems/ConfirmGate.ts`（含 `.meta`）與 `tests/ConfirmGate.test.ts`。
行號以 `fix/outing-events36-wording-1225` @ `0f290d0193` 為準，相對 `assets/scripts/`。行數是估計，沒有實作驗證。

## 為什麼

`TapGuard` 只擋同一節點 300ms 內的第二下。現有二次確認沒有（或只有 500ms）最短間隔，手指快按兩下就一次做完「提示＋確認」。

## 規則：停手才算

確認出現後，要**停手滿 800ms** 再按才成交。太快的那一下回 `ignored`，而且**重新起算**；狂點的人永遠不會自動扣款或讓武將退役。

## 建議套用優先序

先看能不能復原，再看金額。

| 序 | 入口 | 理由 |
|--|--|--|
|1|名將池／紅顏池抽卡|最多 1350 靈玉，只要換掉現有判斷|
|2|武將退役|不可逆|
|3|戰鬥撤退|不可逆（判敗）|
|4|征伐出征確認（寬螢幕，見下方 C）|不可逆（次數、交情、交戰）|
|5|外交送禮|1000 黃金，現在完全沒確認|
|6|橫屏百寶閣|最高 100 精元|
|7|擺酒|一按即扣名酒|
|8|市集看板、比武參戰|掛單總價、30 黃金|
|9|升學堂、結業戰法、心願祭壇、傭兵招募、天命商店|金額小或已有部分保護|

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
- `expireMs` 從最後一下起算（含被忽略的那下）。
- `cancel()`：換頁、關窗、切換目標時呼叫。`isArmed(key)`：給按鈕文字用。

## A. 已有二次確認，可直接套

| 入口 | 檔案:行號 | 現況 | 怎麼改 | 約幾行 |
|--|--|--|--|--|
|名將池／紅顏池抽卡|`ui/scenes/LobbyScene.ts:1030-1031、10233-10244`|5 秒內再按即扣（最多 1350 靈玉）|兩個欄位換成一個 `ConfirmGate({expireMs:5000})`，判斷段換成上面的 switch|8|
|橫屏百寶閣|`ui/core/ShopMainController.ts:43、57、68、72-77、106`|再按同列即扣（最高 100 精元）|`_pendingIndex` 換成 gate（key＝列號）；`ShopMainDeps` 加 `now?` 給測試|10（另 `tests/ShopMainController.test.ts` 要給假時鐘）|
|天命商店兌換|`ui/core/DestinyShopController.ts:100`（`DESTINY_CONFIRM_GAP_MS = 500`）、`LobbyScene.ts:8041`|有 500ms 間隔，但被擋的那下不重新起算|只改常數做不到「停手才算」；`_armedId` 換成 gate、拿掉 `exchangeGuard`|8|
|武將退役（不可逆）|`ui/core/RetirementFlowController.ts:131-135`|同一武將再按即退役，只靠 TapGuard（讀碼，未實跑）|`_confirmId` 判斷換成 gate（key＝武將 id），`cancel()` 一併呼叫|6（三支 Retirement 測試要給假時鐘）|
|戰鬥撤退（判敗）|`core/systems/BattleSettingsView.ts:58-61`|第二下不看時間（讀碼，未實跑）|`retreatClick`：`now - armedAt < 800` 時回 `{confirmed:false, armedAt: now}`（重新起算）|3（現有測試間隔 3000ms，不受影響）|

撤退與退役不花錢，但無法復原。「結束回合」確認（`ui/components/ActionCommandComposite.ts:669-678`）是否要套由企劃決定，快速結束是常見操作。

## B. 目前一按就成交，要先加「待確認」提示

| 入口 | 檔案:行號 | key | 約幾行 |
|--|--|--|--|
|比武參戰（只在要收費時確認）|`ui/scenes/LobbyScene.ts:3849`、`ui/core/TournamentPanelController.ts`|`tournament-play`|10|
|外交送禮|`ui/coreux/DiplomacyPage.ts:117`|國家 id|8|
|市集看板買進|`ui/life/cocos/LifeListingBoardPanel.ts:134、183`|掛單 id|10|
|結業戰法|`ui/core/AcademyGraduationController.ts:217`|戰法 id|10|
|升學堂|`ui/core/AcademyFlowController.ts:1298`|設施 id＋目前等級|8|
|心願祭壇買卡即用|`ui/core/WishAltarController.ts:81`、`ui/scenes/lobby/LobbyWishOfferPanels.ts:59`|格號|8|
|傭兵／女將招募|`ui/scenes/LobbyScene.ts:4423-4424`|`trial`／`female`|8|

## C. 另開確認窗的（確認鈕和主鈕不同節點）

征伐出征：`ui/coreux/CampaignPage.ts:89-118`。開窗後記下時間，`yes` 用同一個規則（距開窗或上一下 `yes` 不滿 800ms 就不收並重新起算），約 4 行；或把確認窗上移，避開主鈕。

## 按太快（`ignored`）要不要給回饋

建議給很輕的回饋，**不出字**：按鈕左右輕晃約 150ms。完全沒反應容易讓人以為壞掉而一直點，而連點會一直重新起算。不要跳提示（會蓋住原本的確認訊息），也不要播成功或扣款音效。減少動態效果開啟時改成按鈕短暫變暗。要不要做由企劃定；本工具只回傳狀態，不碰畫面。

## 不適用

- 外交使者「同意」（`DiplomacyPage.ts:97`）：問題是下一位使者出現在同一位置，用確認閘會讓每位都要按兩下。建議回覆後先顯示結果頁。

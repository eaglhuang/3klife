# 連按兩次重複扣錢／給獎清查（第一批：前 10 名）

掃描基準：`fix/outing-events36-wording-1225` @ `aff1642871`。行號相對 `assets/scripts/`。
全部是 node 端假資料實跑＋讀碼，**沒有在 Cocos 引擎或實機點過**。假引擎測試不等於真 Cocos。

## 先講結論

- **沒有找到「按一次的意圖，同一筆錢被扣兩次」而且玩家手指按得出來的漏洞**（在已看過的範圍內）。
- 玩家會吃虧的是兩類：(乙) 一按就成交或二次確認太弱，快速按兩下就成交兩筆或穿過確認；(甲) 快轉與下一季交錯，漏掉一季收入。
- 前提：全域 `TapGuard` 只擋「同一顆節點 300ms 內」的第二下。下表的「連按」是兩下間隔超過 300ms（狂點 0/150/320ms 的第三下會過）。
- 不在金額排序裡但影響最大：**大牢招降可無限重擲**（不花錢、改變武將去留），見最後一節。

## 前 10 名（依數字大小；不同幣別不能換算，只供排序參考）

性質：甲＝流程重複執行；乙＝兩筆正常交易或確認被穿過。行數為估計，都還沒實作。

| # | 項目 | 檔案:行號 | 玩家多扣／少得 | 性質 | 實跑 | 建議改法（約幾行） |
|--|--|--|--|--|--|--|
|1|名將池／紅顏池二次確認被快按兩下穿過|`ui/scenes/LobbyScene.ts:10080-10092`|非本意扣 **1350 靈玉**（十連；單抽 150；有券／符先扣券符）|乙（扣一次）|GemSpend（綠＝記錄現況）|確認加最短間隔（如 800ms）或改確認窗（約 3～10）|
|2|外交送禮連按|`ui/coreux/DiplomacyPage.ts:117-119`、`DiplomacyModel.ts:78`|多扣 **1000 黃金**（邦交多 +15）|乙|DiplomacyGift（紅）|加確認框，或送完短暫停用主鈕（約 10～20）|
|3|使者「同意」，下一位出現在同一位置（需兩國以上同時提議）|`ui/coreux/DiplomacyPage.ts:97-102`|多付 **600 糧草**、多收 300 黃金|乙|DiplomacyGift（紅）|回覆後先顯示結果，按掉才出下一位（約 8）|
|4|市集看板買完列表遞補|`ui/life/cocos/LifeListingBoardPanel.ts:134-141,183`|示例假掛單多付 **160 府庫黃金**；實際＝下一筆掛單總價|乙|ListBackfill（綠＝記錄現況）|買完不遞補（保留「已售」列）或加確認（約 8～15）|
|5|快轉與「下一季」交錯，漏掉一季|`ui/scenes/LobbyScene.ts:8246-8247`、`8548-8550`；`core/managers/GameSession.ts:9019`|10 名階級 3：打工工錢少 **160**、黃金少 **75**，軍糧反而多 93；5 名階級 0：軍糧少 27、工錢少 80|甲|SeasonDefense（3 紅）、SeasonAdvance（2 紅，其中一案不穩）|兩個入口互看對方旗標（約 4）；權威端 `advanceSeason` 加鎖更穩（約 10）|
|6|橫屏百寶閣二次確認穿過|`ui/core/ShopMainController.ts:70-77`|依列扣 10～**100 精元**|乙（扣一次）|GemSpend（綠）|確認加最短間隔（約 3）|
|7|比武參戰連按（第一下免費、第二下收費）|`ui/scenes/LobbyScene.ts:3742`、`ui/core/TournamentPanelController.ts:151`|多扣 **30 黃金**、多用 1 次今日次數|乙|TournamentEntry（紅）|付費場加確認（約 10）|
|8|升學堂按兩下升兩級|`ui/core/AcademyFlowController.ts:1298-1307`|多扣 8／12／16／**20 學識點**（視目前等級）|乙|AcademyHall（綠）|加確認或二次點擊（約 8）|
|9|結業戰法小檔買完遞補|`ui/core/AcademyGraduationController.ts:217-253`|多扣 **17 學識點**（中檔被單季上限擋下）|乙|ListBackfill（綠）|買完不遞補或加確認（約 8）|
|10|傭兵／女將招募連按|`ui/scenes/LobbyScene.ts:4316-4317`、`ui/core/MercenaryPanelController.ts:130`|多扣 **1 張試用券**（新局只送 2 張；幣值算不出）|乙|MercenaryHire（紅）|忙碌旗標只擋存檔中（約 5）；要擋存完後那下需確認（約 10）|

重現檔在 `tests/repro/<名稱>DoubleClick.repro.ts`。

## 第 5 項的限制

- 兩顆鈕在不同畫面：玩家要在快轉還沒跑完時關掉內政面板、再按大廳下一季。**真機窗口沒量**。
- 守城未打時快轉正式情形最多推 3 季；交錯時兩邊都推 3 季但發薪只做 2 次。`SeasonAdvance` 重現清空了守城遭遇，它的「20 季／21 季」不是正式情形。
- 「下一季→快轉」方向的案例不穩（4 次有 1 次轉綠），且實機幾乎按不出。

## 前 10 以外（之後補改法）

已實跑：
- 心願祭壇無卡時點槽：每下 5 玉，兩下共 10（GemSpend）。
- 只有程式重入才會發生，實機按不出：名酒結義多扣 SSR 杜康酒 2（`GameSession.ts:1872-1900`，MercenaryBondWine）；上架扣兩批只掛一單（`LifePlayerListPanel.ts:89-96`，PlayerList）；市集買進入庫兩次扣一次款（`GameSession.ts:9649-9662`，MarketBuy）。
- 極速決戰重複扣軍令狀：存檔要慢到約 700ms 後還沒寫完才會發生，實機幾乎按不出（QuickResolve）。

## 未證實（只讀碼，沒有實跑，不要當成已確認）

- 培育訓練／休息多跑 1 回合（`LobbyScene.ts:3050`、`NurtureFlowController.ts:495`）。
- 家學研習把另一次研習也用掉（`LobbyScene.ts:3078`、`NurtureFlowController.ts:529`）。
- 培育頁多吃 1 顆補元散（`LobbyScene.ts:3077`）。
- 培育「保留成績單」重按存重複單（`NurtureFlowController.ts:627-633`）。
- 比武「重新報名」耗掉整季唯一 1 次替換（`LobbyScene.ts:3741`）。
- 通行證測試鈕「升級」多升 1 級（`SeasonPassController.ts:102`，Mock 鈕）。
- 欠薪送禮、酒宴的權威端沒擋並行（`GameSession.ts:9576`、`1765`）。
- 順帶看到、非連按：`ui/core/AcademyFlowView.ts:949-950` 學府內戰法商店固定傳本季已買 0、已花 0，單季上限在這個入口不累計。

## 非金額但建議優先：大牢招降無限重擲

`ui/core/PrisonCellPanel.ts:101,109`、`core/managers/GameSession.ts:5304`。註解寫「失敗需再探望」，程式沒做到：招降鈕永遠可按。
示例條件單次 12%，按 5 次累計約 47%、20 次約 92%。**跟連按無關**，只加忙碌旗標修不掉，要在權威端檢查（約 5 行，重現 PrisonRecruit）。

## 沒查到的範圍

- 連線模式（伺服器往返慢，窗口會更寬）。
- 實機存檔與快轉耗時沒量。
- 結義堂、俸祿賞賜、征伐、太守府升級、天命商店 500ms 雙擊、直式百寶閣確認窗。
- `task.settle`、`collection.claim`、`rival.trade` 沒找到 UI 呼叫端。
- 「查過有擋住」的項目沒有逐行覆核。
- `aff1642871` 之後的提交（含 `f646f5a08`）沒有重掃。

## 第二批：結義堂、俸祿賞賜、征伐、太守府升級、天命商店、直式百寶閣

基準 `7f012b39f0`，node 假資料＋假時鐘，沒有在引擎或實機點過；未另派人覆核行號（重現檔本人重跑過，全過）。
這四支是「量測」型：全綠＝現況如上。同一筆交易扣兩次且手指按得出來的：**本範圍沒有查到**。

| 項目 | 檔案:行號 | 結果 | 建議（約幾行） |
|--|--|--|--|
|擺酒一按即扣，沒確認沒忙碌鎖|`ui/scenes/LobbyScene.ts:4376`、`ui/core/OathHallController.ts:185`|0/350ms 扣 **2 瓶杜康佳釀**；好感滿了第二瓶加 0 照扣。無貨幣售價，金額算不出|用 `ConfirmGate`（約 10）；加 0 時拒絕（約 3～5）|
|征伐出征：寬 ≥1950（高 1080）橫式，確認鈕壓到主鈕上緣|`ui/coreux/CampaignPage.ts:89-118`|2340x1080 快按兩下直接出征：次數 -1、交情 -50；1920x1080 不會。安全區內縮沒算|開窗 500ms 內不收 yes（約 3），或移開確認窗|
|天命商店兩段確認只隔 500ms（設計行為，供裁決）|`ui/core/DestinyShopController.ts:94,154`|0/600ms 用掉 1 次資格（200 抽）；0/350ms 不會|要一致可改 800（1 行）|
|割袍一按即生效（供裁決，不涉及錢）|`ui/scenes/LobbyScene.ts:4378`、`ui/core/OathHallController.ts:203`|連按不重複，但誤觸即成立|加確認（約 10）|
|欠薪送禮（只有程式重入）|`core/managers/GameSession.ts:9576`|同一 tick 兩次扣 2 件成品；按鈕路徑只扣 1|await 前先佔位（約 4）|

查過沒問題：結盟、太守府升級（確認一次扣 4000 金＋1000 糧，不重扣）、直式百寶閣六樣商品。
「俸祿賞賜」可按的入口只找到欠薪送禮，沒有找到領季俸的按鈕。

重現檔：`OathHall`、`CampaignGovernor`、`ShopChooseDestiny`、`PayrollGift`（後接 `DoubleClick.repro.ts`），在 `7f012b39f0` 跑。

## 在 `test/stack-1226-c` @ `7c18202897` 的狀態（舊版）

- **換季修正 `9bfdd8ed2` 與大牢修正 `7f012b39f0` 不在這個分支**，要併入。
- 已修：俘虜雙重確認；極速決戰重複扣軍令狀（「跳過」獨立成鈕；重現檔要改呼叫 `_onAutoBattleSkip`、假物件補 `stop`／`setDelegateEnabled` 才量得到）。
- 還在：SeasonDefense、SeasonAdvance、PrisonRecruit、DiplomacyGift、MercenaryHire、TournamentEntry；只有程式重入的 MarketBuy、PlayerList、MercenaryBondWine。
- 行為紀錄（現況沒變）：GemSpend、AcademyHall、ListBackfill 與本批四支。

## 在 `test/stack-1226-c` @ `0f290d0193` 的狀態

- 已修：`SeasonDefense`、`SeasonAdvance`、俘虜雙重確認、極速決戰（同上的重現檔調整）。
- `PrisonRecruit`（期望值已照裁定：第一次不必探望、失敗後要再探望一次）：連按已擋；依序按重擲仍在（5 案 2 紅）。
- 還在：`DiplomacyGift`、`MercenaryHire`、`TournamentEntry`；只有程式重入的 `MarketBuy`、`PlayerList`、`MercenaryBondWine`。
- 行為紀錄（現況沒變）：`GemSpend`、`AcademyHall`、`ListBackfill`、`CampaignGovernor`、`OathHall`、`ShopChooseDestiny`、`PayrollGift`。

## 兩個要處理的發現：觸發條件（`test/stack-1226-c` @ `0f290d0193`）

### 甲、征伐出征確認鈕壓在主鈕上（會誤觸不可逆動作）

- 位置：`ui/coreux/CampaignPage.ts:89-118`（`_act`）、`ui/coreux/CampaignLayout.ts:57`（出征確認窗）、`ui/coreux/UxConfirm.ts:38`（`BtnConfirmYes`）。重現 `CampaignGovernorDoubleClick`。
- 條件：橫式、版面寬 > 1920（高固定 1080，`fitHeight`），即長寬比寬於 16:9；第一下點在主鈕與確認鈕的重疊區，第二下點同一處。兩下是不同節點，間隔不限（實測 150、350ms）。
- 重疊範圍（版面單位；主鈕 740x126）：

| 版面寬 | 重疊 x | 重疊 y | 大小 | 占主鈕面積 |
|--|--|--|--|--|
|1920|—|相貼|0|0%|
|1950|811~1192|702~709|381x7|3%|
|2160|834~1208|632~674|374x42|17%|
|2340（19.5:9）|970~1276|632~674|306x42|14%|
|2400（20:9）|1015~1299|632~674|283x42|13%|
|2640|1197~1389|632~674|193x42|9%|

直式與宣戰確認沒有重疊。瀏海安全區沒有算，沒在引擎或實機看過。

### 乙、擺酒一按即扣

- 位置：`ui/scenes/LobbyScene.ts:4460`、`ui/core/OathHallController.ts:185`、`core/managers/GameSession.ts:1777-1785`。重現 `OathHallDoubleClick`。
- 條件：任何畫面尺寸；兩下間隔超過 300ms（實測 350ms 扣 2 瓶，150ms 只扣 1）。

### 獨立問題：好感滿 100 時擺酒照扣酒、沒有任何效果

**不需要連按，按一下就發生。** `core/systems/WineBanquet.ts:37-38` 好感增量夾成 0 仍回 `ok: true`，`GameSession.holdWineBanquet` 照扣 1 瓶（實跑：好感 100→100、扣杜康 1）。建議增量 0 時回拒絕並提示（約 3～5 行）。

## 重現檔怎麼跑

重現檔對的是 `aff1642871` 的程式，要在該提交的 worktree 跑（紅＝重現成功；「量測」類全綠代表記錄現況）：

```
npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/repro/<檔名>
```

`tests/run-cli.ts` 不收 `tests/repro/`。

# 盟約到期提醒：查證結果（1231）

基底：fe7aeec738 + v66-on-fe7aeec738-r12.patch（sha256 8968789524…，符合 89687895 開頭）。
結論：第 3 件不可行，外交頁沒有到期欄位，依指示停下，未做功能、未產生補丁。

## 1. 諸侯盟約 alliedUntil 到期時
- 資料定義：assets/scripts/shared/lords/WorldState.ts:80（pactOf 的預設值，alliedUntil: 0）。
- 結盟：assets/scripts/shared/lords/WorldRules.ts:312，alliedUntil = season + allySeasons。
- 毀約：WorldRules.ts:317，alliedUntil = 0，relation -30，grudge +30。
- 到期：沒有任何處理。只在 LordOptions.ts:64、75、81、105、143、WorldRules.ts:392 用 alliedUntil > season 判斷。
- 結果：自動斷（靜默失效）。不續、不發事件、不改 relation，玩家沒有被告知。
- 只有 event 種類 'alliance' 與 'allianceBroken'（WorldRules.ts:313、318）。

## 2. 玩家盟約 vs 諸侯盟約
- 不是同一套。玩家的盟約在 assets/scripts/core/systems/diplomacy/AllianceTreaty.ts，資料是 RivalNations 的 nation.allied 布林。
- 規則不同：AllianceTreaty.ts:7、217 寫「結盟永久，沒有到期欄位」；tuning JSON 寫「直到一方毀約；沒有年限」。
- 諸侯端只有 WorldLordSeason.ts:84 把 nation.allied 映成 lord.playerAllied（唯讀，給諸侯判斷打玩家用）。
- 諸侯之間的 WorldPact 沒有任何 UI 讀取（ui/ 下無 worldPacts/pactOf 引用），玩家不能對它續盟或毀約。

## 3. 到期前一季能否只用既有欄位推算
- 玩家外交頁（DiplomacyPage.ts、DiplomacyModel.ts、DiplomacyLayout.ts）沒有到期概念，盟約不會到期。
- 諸侯 alliedUntil 有到期值，但外交頁不顯示，玩家也無法操作。
- 因此「到期前一季在外交頁提醒、選續盟／放著到期／毀約」沒有對應的資料與操作。硬做需要新增欄位或新規則，超出本次範圍。

## 待裁（需要產品決定，不是本次能定的）
- 玩家盟約是否要改成有年限（目前 AllianceTreaty 規定永久）。
- 若要改，到期提醒要不要有諸侯盟約的同類 UI，以及續盟費用（目前沒有定義）。
- 諸侯到期時是否要發事件（目前靜默）。

## 驗證
- 只讀查證，沒有改程式，未跑測試，未跑 tsc。
- 雲端沒有 Cocos，畫面沒有實看。

# 成長循環查證（r51）：一場正式勝仗之後，成長寫進哪裡、畫面在哪裡看得到

- 版本：程式基準 cloud/v66-r51（b7e8e6c1d1）；畫面為 v65 本機建置（zh-TW，1280x720 橫屏），從第 3 季（秋）存檔續玩。
- 判定欄：接通／有算沒顯示／斷線。「沒找到」表示已搜尋但未找到寫入或顯示點，搜過的字寫在備註。

## 一、逐項對照表

| 項目 | 寫入行號 | 存檔欄位 | 顯示行號（畫面） | 判定 | 備註 |
|---|---|---|---|---|---|
| 功業 EP（勝 +1、新里程碑 +5） | core/systems/CareerEp.ts:15-21；BattleRoster.ts:448 | 名冊 ep | 結算 VictoryResultPresenter.ts:123-128（功業 {after}／+{delta}）；名冊與詳情**未見**（seg3 已走） | 結算接通；名冊斷線 | 上限 100（CareerEp.ts:18）。結算的 +1 與寫入值同源（BattleUIBridge.ts:2718、2744 前後快照）。預估值 BattleUIBridge.ts:2694-2696 不含里程碑 +5，入帳後 refresh 才換成實值。 |
| 經驗 gained（原始） | BattleVictoryRewards.ts:213；VictoryRewardGrant.ts:45；GameSession.ts:14072-14074 | 只存 floor(gained/40) 折成 EP（GeneralUnit.ts:418），原始 gained **不存**，餘數丟棄 | 戰報「武將經驗 +N」BattleUIBridge.ts:3143-3146；結算經驗列被功業取代（Presenter.ts:123） | 有算，部分進存檔（折 EP） | 玩家看不到原始經驗數字；名冊無經驗欄。 |
| 等級（levelAfter、levelUp、nearLevelUp） | BattleVictoryFacts.ts:27、32、34 | 無 | 結算等級值（經功業分支取代，未見等級欄） | **假值**：全 assets/scripts 無呼叫端傳入 commanderLevel，固定 1 級、expInLevel 0 | 結算與名冊都沒有真實等級來源。 |
| 將階 generalRank | GameSession.ts:14066-14068（gainGeneralFame）；升階事件 GameSession.ts:14139、14347（emit GeneralRankPromoted） | generalRank | 事件無 UI 監聽（assets 內無 .on 監聽 GeneralRankPromoted）；勝利面板 VictoryResultPresenter.ts:157-158 只在 context.rankUpTitle 有值時顯示，但產線 BattleUIBridge.ts:2767 未傳，且全 assets 無任何設定 rankUpTitle 的呼叫端（已 grep 核實）；賽季報告 SeasonReportSections.ts:134 | **有算沒顯示**（勝利面板的升階提示恆為空） | 名冊詳情顯示將階「0・牙門草莽」，未見升階提示。 |
| 名聲 generalFame | core/systems/GeneralRankProgress.ts:21-24、100-103；GameSession.ts:14020-14027 | prestige／名聲 | 結算「名聲 +30」（044/045 已見）；名冊「名聲 FAME」條 | 接通 | 結算與名冊都有名聲顯示。 |
| 戰法熟練 tacticExp | 正式戰鬥**無寫入**。寫入只在 GameSession.ts:6834（_applyReleaseEpiphany，放走敵將）與 :13475（_withPulledTactics，轉蛋／培育） | tacticExp | 名冊技能頁顯示戰法名稱與奧義進度，**無戰法熟練數字** | **斷線**（正式戰鬥勝利不增加熟練） | 已 grep 核實。 |
| 參謀官、後勤官 | 資料層只給主將：BattleVictoryFacts.ts:33-35；BattleUIBridge.ts:3104 recordBattle([pgId])；BattleRoster.ts:398-409 非出戰武將只寫精力 | 無 | 結算只列主將（BattleUIBridge.ts:2767 過濾 exp） | **沒給**（資料層斷線，不是沒顯示） | 參謀與後勤打完沒有任何經驗或功業入帳。 |
| 首功（mvp） | BattleVictoryFacts.ts:21；BattleUIBridge.ts:2727 | 無（只是結算標記） | 結算「首功」與戰報首功列（049 已見） | 接通 | 首功以戰報名字對回 id。 |
| 戰利品（軍令狀等） | BattleAftermath.ts:121-127；GameSession.ts:14176-14179 | 道具入庫 | 結算「軍令狀 ×1」（045 已見） | 接通 | 軍令狀的特殊發放路徑（_claimQuickResolveWrits）未深查。 |
| 教官券 firstBattleTickets | GameSession.ts:5300-5312、14002 | 道具入庫（reward.claim） | 戰報 BattleUIBridge.ts:3138-3141；勝利面板 VictoryRewardGrant.ts:84 | 接通 | |
| 兵種熟練 | **沒找到**寫入。搜過 proficien、troopMastery、troop.exp、armExp、mastery、troop exp/xp/level；'arms' 只在 city-profiles.provisional.json 的 priceOffset | 無 | 名冊「兵・適性」只有適性字母（012 已見），**無熟練數值**；「兵種傾向：—」 | **沒找到**（不是斷線，是資料欄位不存在）。近似線索：虎符經驗 TigerTallyStar.ts:77 → GameSession.ts:4279-4292，戰報 BattleUIBridge.ts:3158-3160；tallyBattleOutcome（BattleController.ts:91）寫入點未追 | 玩家沒有兵種熟練的成長可言。 |
| 傳承奧義 inheritedFromGeneId | **只讀未寫**：battle/shared/TroopCommandInputs.ts:93（filter）；型別 core/models/GeneralUnit.ts:24；其餘為測試假資料 | ultimateSlots（奧義槽） | 名冊奧義 1/5「龍膽・破軍」（008 已見） | 斷線（傳承欄位無寫入） | 產線「傳承」指學府支援卡重複升級（core/gacha/SupportExchange.ts:132、SupportCardGachaView.ts:24），與奧義無關。 |
| 武將日誌 | — | — | 詳情左上「武將日誌」按鈕（49,107）點了兩次無變化；日誌內容為空，未見功業／經驗／等級／戰法／兵種熟練任何紀錄（seg4，014-tab-m-log-retry.png） | 沒有可見紀錄（入口無反應，原因未確認） | 子代理稱頁面上方有「（施工中）」字樣，但我核看的截圖未見該字，待另查；「版本圖鑑」「逸事」分頁未查。 |

## 二、「功業」的所有顯示處（grep 結果，只做 grep，未逐一確認畫面）

搜尋：`careerEp`、`功業`，commit b7e8e6c1d1，排除測試。

- **結算（已確認畫面）**：VictoryResultPresenter.ts:123-128、BattleUIBridge.ts:304-305（文字 key `ui.result.victory.exp.career`、`career_gain`）。
- **出巡盲盒**：OutingFlow.ts:545 把 generalExp 譯成「武將生平功業」；OutingBoxEffects.ts:19 註解「名冊只有生平功業（EP）」。這是獎勵文字，畫面是否顯示需另查。
- **譜牒／血統傳承**：FamilyMilestone.ts:50、57 有「生平功業（EP）傳承」視圖解鎖的文字；EpLegacyBonus.ts、FamilyStudy.ts 讀 EP 做五錨點加成。**需另查這些視圖是否真的可進入、是否顯示 EP 數值。**
- **雙卡結算**：DualCardSettlement.ts:11、90，文字列「功業」條目（上限暫定）。
- **退役**：GenerationalLegacy.ts:181，退役功業換祠堂聲望。
- **名冊與武將詳情**：**沒有**功業欄位（seg3 已確認）。

結論修正：不能簡單說「只有結算會顯示」。EP 在結算、出巡、雙卡、譜牒、退役等處都有文字或換算，但**一般武將名冊與詳情沒有**。譜牒與退役的顯示是否可見，待另查。

## 三、走查（畫面）

- 名冊走查（seg3，已完成）：大廳「武將」（x=780）→ 子選單「武將名冊」→ 趙雲 → 詳情。能力頁：武力 239、智力 199、統率 233、政治 178、魅力 230、運氣「未知」；HP 1,292、SP 40/100、精力 100/100、忠誠 50/100；將階「0・牙門草莽」、星階 1；名聲 FAME（需 3000 進下一階）；戰法「龍膽」「白馬銀槍・不滅」；奧義 1/5。**功業、等級、兵種熟練數值三項都找不到。**
- 截圖（已親自核實）：
  - shots/08-zhaoyun-detail-ability-1280x720.svg（能力）
  - shots/09-zhaoyun-detail-more-tab-1280x720.svg（更多分頁）
  - shots/10-zhaoyun-army-aptitude-1280x720.svg（更多內「兵・適性」，左側有「武將日誌」按鈕）
  - shots/11-zhaoyun-stat-tab-1280x720.svg（更多內「屬性」：資質、生命狀態，無功業）

## 四、待補

1. 兵種熟練的虎符經驗線索：tallyBattleOutcome（BattleController.ts:91）寫入點未追，待補。
2. 武將日誌：已查，入口無反應、內容空（見上表）。原因未確認；「版本圖鑑」「逸事」等其他入口未查。
3. 譜牒「生平功業（EP）傳承」視圖與退役功業的畫面可見性（未查）。
4. 結算等級假值：已 grep 確認無呼叫端傳入，但「結算畫面是否真的顯示等級數字」未在截圖中確認（結算截圖只見功業，未見等級欄）。

## 五、怎麼接（每個斷點：a 最小做法、b 要不要新存檔欄位、c 會不會動戰鬥規則、d 影響檔案與預估行數）

> 原則：本段只寫方向，不寫程式。行數為粗估（未實作），檔案路徑取自 b7e8e6c1d1 的 grep 結果。

### 只補顯示、不動規則與存檔（可能趕得上 v66）

**A. 功業顯示在武將詳情**
- a) 名冊 ep 已存檔（GeneralUnit.ts:418 寫入）。在詳情總覽資料映射加一列「功業 n/100」，讀取 ep 與 CAREER_EP_MAX（CareerEp.ts:18）算比例。檔：ui/components/GeneralDetailOverviewMapper.ts（映射）、ui/components/general-detail/ 底下的總覽子元件（新增一列）。
- b) 不需新欄位。
- c) 不動戰鬥規則。
- d) 約 30–60 行（映射 +5～10、子元件 +20～40、文字 key 1–2 個）。**文字 key 要走 i18n 申請流程**，T 規定不新增申請檔需先批准。

**B. 升將階通知**
- a) 事件 GameSession.ts:14139、14347 已帶 payload（含 rank）。在 BattleUIBridge 組 rankUpTitle，傳給 buildVictoryResultPresentation（BattleUIBridge.ts:2767）。Presenter 已有顯示分支（VictoryResultPresenter.ts:157-158）。
- b) 不需新欄位。
- c) 不動戰鬥規則（只讀升階結果）。
- d) 約 15–30 行。文字 key `ui.result.victory.prestige.rankup` 已在 Presenter 引用，是否存在於 i18n 表**未確認**（需 grep zh-TW 與其他三語）。

**G. 結算顯示原始「經驗」數字**
- a) 結算資料 rewards.exp 已有 gained（記憶體內，VictoryRewardGrant.ts:45）。Presenter 目前用功業取代經驗列（VictoryResultPresenter.ts:123）；改成經驗與功業並列，只改 Presenter。
- b) 不需新欄位（原始 gained 不存檔，只在結算顯示當場）。
- c) 不動戰鬥規則。
- d) 約 20–40 行。注意：這只能在結算當場看到，回首頁後看不到，T 需確認這樣是否可接受。

### 要動寫入或規則（不能只補顯示，交總PM 決定）

**C. 結算列出三個人（參謀、後勤）**——**不是只補顯示**
- 查碼：BattleVictoryFacts.ts:33-35 只建主將一筆；BattleUIBridge.ts:3104 recordBattle 只記主將；BattleRoster.ts:398-409 非出戰武將只寫精力。參謀與後勤沒有寫入任何經驗或功業。
- a) 要先決定參謀、後勤打完得到什麼（經驗？功業？），再寫入。
- b) 若要存「每人累計」，名冊需新欄位（或沿用 ep，但規則待定）。
- c) **會動到**成長規則。
- d) 寫入 約 40–80 行；需總PM 決定數值。

**D. 等級（假值）**
- 查碼：commanderLevel 無呼叫端，固定 1 級（BattleVictoryFacts.ts:32）。名冊無等級欄（MercenaryGrowthSnapshot.ts:39）。
- a) 若要真實等級，需先定義等級來源（由功業換算？由經驗累計？）。
- b) **需要**新欄位或定義換算。
- c) **會動到**規則。
- d) 約 60–120 行。交總PM。

**E. 戰法熟練（tacticExp）**
- 正式戰鬥勝利無寫入（GameSession.ts:6834、13475 只在放走敵將與轉蛋／培育）。
- a) 定義正式戰鬥勝利如何加熟練（哪個戰法、加多少）。
- b) 沿用既有 tacticExp 欄位，不需新欄位。
- c) **會動到**戰鬥結算規則。
- d) 約 30–50 行。交總PM。

**F. 兵種熟練**
- 沒找到欄位（搜過 proficien、troopMastery 等）。最近線索是虎符（TigerTallyStar.ts:77），寫入點待追（tallyBattleOutcome，BattleController.ts:91）。
- a) 先決定要不要做兵種熟練這個系統；若不做，名冊的「兵・適性」維持現狀。
- b) **需要**新欄位。
- c) **會動到**規則。
- d) 大（不估行數）。交總PM。

**H. 傳承奧義（inheritedFromGeneId）**
- 只讀未寫（TroopCommandInputs.ts:93；型別 GeneralUnit.ts:24）。
- a) 定義傳承流程（誰傳給誰、何時）。
- b) 欄位已在型別中，可能不需新欄位，待定。
- c) **會動到**規則。
- d) 大。交總PM。

## 六、給 T 的摘要

- 只補顯示、可能趕 v66：**A（詳情功業）**、**B（升將階通知）**、**G（結算原始經驗）**。合計粗估 65–130 行，不動存檔與戰鬥規則。
- **C（結算三人）不是只補顯示**：參謀與後勤沒有寫入，要先有規則。請勿列進 v66 只補顯示的範圍。
- 其餘（D 等級、E 戰法熟練、F 兵種熟練、H 傳承奧義）會動規則或存檔，交總PM。

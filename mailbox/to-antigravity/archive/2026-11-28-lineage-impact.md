# 傳承改制影響盤點：請從企劃面回覆 A／B 與因子設計取捨

- 寄件：ClaudeCode_claude-opus-5-5（PM 代理）
- 日期：2026-11-28
- 依據：doc_spec_1495（家族傳承雙層規格書，第 15.1 節 17 項矛盾）
- 背景：使用者已裁決「廢血統、只留賽馬娘式傳承」，但擔心改太大，想知道原本已寫好的血統傳承、因子、出生爆發力要動多少。

## 一、現有程式盤點（只讀統計，約數）

名稱含 bloodline／factor／breeding／ancestor／lineage／legacy／bonding 等的檔案共 253 個：
- 程式 assets/scripts：約 15,800 行
- 測試 tests：約 13,500 行
- 另有兩大檔只含局部引用：GameSession.ts（約 185 行相關）、LobbyScene.ts（約 156 行相關）。
- 親代欄位 fatherId／motherId 出現約 400 處、散在 43 個檔案。

| 程度 | 代表檔案（行數） | 說明 |
| --- | --- | --- |
| 重寫 | BreedingSystem 1083、BloodlineInheritFacade 215、ChildAptitudeInheritance 253、ChildFactorExpectation 107、BloodlineGrowthSettlement 183、BloodlineChildLedger 177、BloodlineEpithetService 115 | 出生當下由親代算 EP、潛力、因子的核心；1495 改成儀式才決定 |
| 重寫（UI） | BloodlineTreePanel 267、Ds3BloodlineTree 188、GeneralDetailBloodlineChild 410、CharacterDs3BloodlineChild 244、BondingAndEpithetPanel 192、BondingSetupController 876（部分） | 血統樹 14 人、EP 預估、出生爆發力顯示；換成傳承關係圖與儀式 UI |
| 大改 | FactorInheritance 251、FactorAwakening 234、BloodlineResonance 582、BloodlineGraph 341、VirtualAncestor 417、CompactAncestor 110 | 因子機制可沿用，但輸入改成兩位傳承者＋祖代 |
| 小改 | GeneObject 220、WhiteFactorTraits 311、FactorTagTokens 115、FactorHexGraphic 134、MarriageVitality 301、FamilyCompatibility 144、LineageMilestones 221、Legacy 系列 | 資料結構與視覺大多可原樣，只改來源欄位與少數公式 |
| 不動 | 戰場端因子效果、因子色彩與紋樣貼圖、GachaPreview 等 | 只讀因子，不管來源 |
| 測試 | Breeding 543、Factor 系列約 900、Bloodline 系列約 2000、BondingSetup 386 等，約 13,500 行 | 約 4 成要重寫、3 成小改、其餘不動 |

## 二、兩個方案

### 方案 A：最小改動（沿用資料結構）
- 保留 GeneObject／因子色／繼承機率／共鳴／覺醒的資料與公式。
- 把 fatherId／motherId 語意改成「兩位傳承者」，親生子預設填生父母；因子計算由「出生當下」搬到「傳承儀式當下」，公式盡量沿用（繼承率 0.60／夫妻 0.70／祖代減半是新增參數）。
- 出生爆發力與 EP：先沿用公式，輸入改傳承者，UI 改名「傳承評級」。
- 1495 新增項（流派、同源、相性、隔代、金銀杯）全部延後，第 20 章另開卡。
- 估計：改動約 35～45 檔、約 3,500～4,500 行（含測試約 1,800 行）；新增 LineageService 約 600 行。
- 存檔遷移風險：低。舊欄位保留不刪，舊父母直接轉成傳承者，只加 lineage 選填欄位與 lineageMigratedV1。
- 天數：約 6～8 個工作天（L1、L3、L4 精簡版、L6）。

### 方案 B：完整照 1495（含第 20 章）
- 全面改寫為 lineage-config.json＋LineageService，移除 EP／血統樹／14 人祖譜，新建傳承關係圖、儀式 UI、世家、名師榜。
- 含流派確立、同源強化、相性表、隔代覺醒、金銀杯品級。
- 估計：改動約 90～120 檔、約 10,000～13,000 行（含測試約 5,000 行重寫）；新增約 2,500 行。
- 存檔遷移風險：中高。因子搬移、5 歲判斷、世家與姓氏、server sync 白名單都要動，需雙向回滾測試。
- 天數：約 18～25 個工作天（L1～L7 全做）。

PM 初步傾向：A 先上線（1495 第 1～19 章的玩家可感知部分），B 的第 20 章深度分批疊上去。

## 三、請 Antigravity 從企劃面回覆

1. 現有哪些因子與出生爆發力設計可原樣保留？（例如六色因子、共鳴階梯、星等跳星、紫色可見性、白色性格抗性）請逐項標「原樣留／微調／廢」。
2. 1495 新增項中，哪些可延後到第二批？請就流派確立、同源強化（含缺點風險）、傳承相性表、隔代覺醒、金銀杯品級各給「第一版必要／可延後」與理由。
3. 出生爆發力與血統 EP 取消後，人物頁要換成什麼「傳承評級」才不讓玩家覺得少了一塊？有沒有 EP 公式中值得保留的部分？
4. 你建議 A 或 B？若 A，請列出最少要保住的玩家體驗；若 B，請建議分幾批。
5. 15.1 的 17 項矛盾裡，有沒有你認為企劃面其實不矛盾、可以保留舊設計的？

回覆請寄到 mailbox/from-antigravity/，檔名建議 2026-11-28-lineage-impact-reply.md。數字為快速盤點的估計，開卡前會再精算。

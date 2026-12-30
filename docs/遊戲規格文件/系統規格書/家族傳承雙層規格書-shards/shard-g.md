# 家族傳承規格書（分片索引） — 14 資料／15 存檔遷移／16 先砍再加實作計畫（§14–16）

> 這是 `家族傳承雙層規格書.md` 的「14 資料／15 存檔遷移／16 先砍再加實作計畫（§14–16）」分片。完整索引見 `docs/遊戲規格文件/系統規格書/家族傳承雙層規格書.md`。

## 14. 資料

`lineage-config.json`（缺欄位 fail-fast）：

```json
{
  "factorColors": ["blue", "pink", "green", "white", "life", "destiny", "heirloom"],
  "colorRateMul": { "life": 0.6, "destiny": 0.4 },
  "factorSlotCap": 6, "stackStarCap": 9,
  "teacherRate": 0.60, "coupleBonus": 0.10, "gen2Decay": 0.5, "compatCap": 0.20,
  "rollsPerTeacher": 2, "rollsPerGrand": 1,
  "starDropChance": 0.25, "starUpChance": 0.20,
  "minFactorsGuarantee": 2, "minFactorsGuaranteeCouple": 3,
  "capPerStar": 0.1,
  "rare": { "awakenChance": 0.15, "coupleBonus": 0.10, "awakenStacks": 3 },
  "heirloom": { "chance": 0.5, "chanceFriendLv3": 0.8, "starBonus": 1, "effectMul": 1.5, "maxPerChild": 1, "scope": "nonParentCouple" },
  "famed": { "passRateDefault": 0.10, "weakEffectMul": 0.4, "maxPassed": 1 },
  "innateArt": { "maxCount": 1, "startTier": 1, "sharedMul": 2.0, "revealAt": "birth", "activeAt": "ritual", "fallback": "defaultArtOf" },
  "orphan": { "maxPerYear": 1, "maxTotal": 6, "nameMin": 2, "nameMax": 4 },
  "reborn": { "startAge": 14, "baseRate": 0.70 },
  "ritual": { "minAge": 5, "minFriendLv": 2, "teachSeasons": 1, "feeSilver": 80, "friendGain": 5, "autoDefaultAge": 15, "remindAge": 10,
    "kaimeng": { "steady": { "starDropChance": 0 }, "risk": { "jumpMul": 2, "rareMul": 2, "pityMinus": 1 }, "odd": { "focusMul": 1.5 } },
    "wanderingMaster": { "minStars": 3, "once": true } },
  "houseTone": { "tieGap": 2 },
  "beastAwaken": { "battleCountMin": 10, "eventFlag": "ceremony_adult" }, // 規格佔位註記：實際 JSON 須填入數值／門檻物件欄位，缺欄位 fail-fast
  "uiFog": { "tier2At": "firstHouse", "tier3At": "batch23On" },
  "teachLimitPerYear": 3,
  "titles": [ { "id": "master1", "min": 1 }, { "id": "famed", "min": 5 }, { "id": "grand", "min": 15 } ],
  "house": { "minMembers": 3, "famedGeneralScore": 100, "famedTeacherScore": 20, "memberScore": 20, "femaleSurnameMul": 1.2 },
  "genius": { "chance": 0.03, "teacherEpBonus": { "one": 0.01, "both": 0.02, "cap": 0.06 }, "pityEvery": 12 },
  "ratingTiers": { "S": 30, "A": 20, "B": 10 },
  "legacyGiftBoxItem": "legacyGiftBox"
}
```

另有 `famed-talents.json`、`lineage-compat.json`、`orphan-events.json`（孤兒事件池）、`stackEffectPerStar`、`heirloomNames`、`generatedChildEp` 由企劃表列出。第二、三批的資料（`lineage-depth-config.json`）見第 18 章；命紋靈獸與共鳴資料見 13.3、13A.8；爆發資料見 6A.6；`spirit-battle-triggers.json` 見 13.4。

## 15. 存檔遷移

新欄位（選填，缺值＝預設）：`children[id].lineage = { learned: { ritualDone, teachers, factors, shimenChosen } }`、`houses`、`teachStats`、`incarnation`／`reborn`、頂層 `lineageMigratedV1`。`FAMILY_STATE_VERSION` 不升；`normalizeFamilyState` 補預設；server sync 白名單同步加入。

| 舊檔狀況 | 處理 |
| --- | --- |
| 已出生的親生子（有雙親紀錄） | 雙親**只轉入宗族生世欄**；舊因子全部搬進 `factors`，標 `from: "legacy"`；**5 歲以上視為儀式已完成**，5 歲以下 `ritualDone = false`；姓維持家主姓，第一次開家族傳承可免費補選一次師門 |
| 舊血統相關欄位（EP、`bloodlineGenes` 等） | **保留不刪**（避免回滾失敗），新版不再讀；待下一個存檔大版本統一清 |
| 義子（含舊開局義子） | 視為孤兒：標「尚未傳承」，可立即做儀式；無家學奧義；自由領養入口關閉，舊紀錄保留 |
| 已出生親生子（雙親已婚） | **補家學奧義一次**：種子＝孩子 id＋雙親 id，從雙親奧義池抽 1 個低階（4A.2），已儀式完成者直接生效；雙親未婚者（舊非配偶生子）不補，視同孤兒 |
| 家臣子嗣、私塾學生 | 不遷移 |
| 命紋靈獸與共鳴（舊檔） | `beastStage` 缺值＝1，已視為儀式完成者補 2（不補爆發紀錄）；`spiritResonance` 整塊補預設（`rate=0`），不回溯補發；`acquireOrigin` 缺值補 `gacha`；`uiFogTier` 缺值＝1，已有師門者補 2 |
| 外觀、同 id 重複領養、非配偶母親待產中 | 外觀不重抽；重複領養保留最早一筆；待產照舊 |

遷移在載入後只做一次，寫 `lineageMigratedV1 = true`；結果進日誌供 QA 對帳。

## 16. 先砍再加實作計畫

### 16.1 原則

1. **先砍再加**：刪除與新增分開兩個 PR，**刪除 PR 先合併**並跑全套測試，再加新程式；舊規格段落在刪除 PR 同時刪。
2. **刪除不是標註廢止**。找回點：刪除前基準提交 `213ab748b`（origin/master 2026-11-28）。刪除 PR 描述必須寫每個檔的 `git show 213ab748b:<路徑>`。
3. **`fatherId`／`motherId` 不動**（43 檔約 400 處）：保留當宗族生世欄，不重寫。這是技改最少的關鍵。
4. 存檔舊欄位不刪（第 15 章），只停止讀取。

### 16.2 程式：整檔刪除（依 import 圖確認，刪除 PR 的第一步先跑 import 檢查）

| 類別 | 檔案（assets/scripts） | 行數 |
| --- | --- | --- |
| 14 人祖譜與血統樹 UI | `BloodlineGraph`、`BloodlineTreePanel`、`Ds3BloodlineTree`、`Ds3BloodlineTreeGeometry`、`BloodlineTreeSlots`、`BloodlineTreeBinding`、`BloodlineTreeViewMode`、`BloodlineTreeViewToggle`、`BloodlineTreeLines`、`BloodlineTreeAvatarBudget`、`AncestorTreeLayout`、`BloodlineNodeCards`、`BloodlineRouteChain`、`BloodlineStoryDockLayout`、`BloodlineRightPanelLayout`、`PedigreeProbe`、`CompactAncestor` | 約 1,900 |
| 遺傳與血統 EP（**`BloodlineInheritFacade` 改為保留瘦身，見 16.3**） | `BloodlineCurve`、`BloodlineGuarantee`、`LineageSynergy`、`Atavism`、`LuckBloodlineMutation`、`RivalBreedingOutcome`、`BreedingRecordSchema`、`BreedingPreviewPresenter` | 約 650 |
| 血統視覺與敘事 | `BloodlineVisualTable`、`BloodlineConnections`、`UIBloodlineConnections`、`BloodlineMerge`、`BloodlineInfusion`、`UIBloodlineMirrorStageResult`、`UIBloodlineMirrorInfusion`、`BloodlineVignetteText`、`BloodlineFeatStages`、`BloodlineBirthLines`、`AncestorBlessing`、`AncestorApparitionLines`、`SageAncestorApparition`、`SageApparitionLineage`、`BloodlineTacticAdapter` | 約 1,400 |
| 測試（對應上列，另加 `Breeding.test`、`FunBloodlineMarriage`、`LuckBreedingE2E`、`GearHeirRealBreedingE2E`、`KinshipLamp` 等） | `tests/` 約 60 檔 | 約 4,400 |
| 小計 | 約 44 個程式檔＋約 58 個測試檔（`BloodlineInheritFacade` 與其測試改為保留） | **約 −8,340** |

> 依賴提醒：`BloodlineGraph` 有約 60 檔引用、`BreedingSystem` 約 66 檔引用，刪除或瘦身時先處理引用端（見 16.3）。

### 16.3 程式：不整檔刪，砍到剩（瘦身）

| 檔案 | 現況 | 砍掉什麼 | 瘦身後約 |
| --- | --- | --- | --- |
| `BreedingSystem` | 1,083 行 | EP 精算、14 人祖譜、近親劣化、隔代遺傳、因子池預覽、`breed()` 的因子段；**留**資格檢查（含**已婚守門**）、受孕率、待產季推進、`createChild` 基礎資質，並在 `createChild` 掛家學奧義抽選 | 約 400 |
| `BreedingService` | 390 行 | 血統預估與 EP 預估呼叫 | 約 200 |
| `BondingSetupController` | 876 行 | 14 人血統樹、EP 預覽；**`mother-not-spouse` 守門保留**；新增家學奧義預覽 | 約 640 |
| `BloodlineInheritFacade`（由整檔刪除改為保留） | 約 260 行 | 砍掉 EP、近親、隔代遺傳、因子池；**留**「父母各出資料→一個結果」的單入口，改為只輸出家學奧義抽選（呼叫 `InnateArt`） | 約 90 |
| 自由領養介面（孤兒候選挑選、性別顯示） | 約 200 行 | 刪候選挑選與無性別限制；改為接事件取得與取名視窗 | 約 50 |
| `GeneralDetailBloodlineChild`＋`CharacterDs3BloodlineChild` | 約 650 行 | 兩套人物血統頁合併成一個「傳承」頁 | 約 250 |
| `FactorInheritance` | 251 行 | 14 人祖譜 generation 參數 | 約 200 |
| 其餘引用端（`GameSession`、`PlayerSaveService`、`NurtureService` 等約 35 檔） | — | 移除對已刪模組的 import 與呼叫 | 每檔 −5～−30 行，合計約 −450 |
| 小計 | — | — | **約 −2,150**（原 −1,900；Facade 與領養介面新增瘦身，守門與抽選入口略增） |

### 16.4 程式：保留沿用（不動或只改輸入）

| 模組 | 處置 |
| --- | --- |
| `FactorTagTokens`、`FactorHexGraphic`、`FactorVisibility`、`FactorTacticLinkage`、`LifeFactors`、`WhiteFactorTraits` | 原樣保留（六色 Token、白因子） |
| `BloodlineResonance`（因子共鳴階梯） | 保留，輸入改「2 傳承師＋4 祖代」；改名去血統字樣可延後 |
| `FactorAwakening`、`WildGene`（跳星） | 保留，觸發時機改在儀式與學府結業 |
| `VirtualAncestorGenerator` | 保留，僅供初代名將祖代 |
| `BloodlineChildLedger`、`BloodlineY3Y5Events`、`BloodlineGrowthSettlement`、`BloodlineEpithetService`、`BloodlineInfantCare`、`LineageMilestones` | 保留（抓周、小名、成長事件、幼年照護與「天賦小名」） |
| `BreedingBirthRecord`、`BreedingBirthRecordSave`（**出生紀錄新增 `innateArt` 欄位**）、`BreedingAuxItems`、`BreedingQuotaEnforcer`、`BondingSuccessService` | 保留（出生紀錄、結緣用品與次數） |
| `BloodlineBeast`（命紋靈獸）、`UIBloodlineMirrorLoading` 與命鏡載入動畫 | 保留；靈獸只改解鎖條件為三段覺醒（13.1） |

### 16.5 規格：刪除與保留

- **整份刪除（已在本 PR 改為一行指向，原文以 git 找回）**：血統傳承 G1～G4（doc_spec_0182、0183、0184、0185）、宿敵血統交融（0311）、十四人祖譜標籤共鳴（0575）、血統 EP 綜合評級（1098）、三代血親阻擋（0532）、同源血脈近親判定（1090）、結緣介面十四人血統樹（0637）、祖譜因子繼承進池（1100）。共約 1,270 行。
- **隨程式刪除 PR 一併處理（只刪被廢段落或改成一行指向，不再「貼補丁」）**：血統理論系統（刪因子遺傳章，**留虛擬祖先生成器 F 章**）、家族子嗣與血統總規格書（shard-a／b／c 的繼承三項、血統天賦、14 人譜）、結緣系統（配種）與其分片、結緣受孕率五軸（刪血統軸）、人物介面「命／Bloodline」頁、血脈命鏡 v3、家族血統關係圖鑑、doc_spec_0446（親生／義子差別）、keep.summary §16。
- **保留不動**：六色因子 Token、因子共鳴、粉色因子適性躍升、待產與哺乳、男女精力消耗（其「紅因子上限」與因子色無關）、轉蛋系統。

### 16.6 刪完後最少新增

| 新增 | 內容 | 約行數 |
| --- | --- | --- |
| `LineageService` | 儀式邏輯：抽因子（父母若被選為師傅，與一般師傅規則相同）、繼承率、保底、跳星（沿用 `FactorInheritance`／`WildGene`）、稀有覺醒、家傳（限非父母夫妻）、名將天賦弱化傳承 | 350 |
| `InnateArt` | 家學奧義：奧義池合併、`sharedMul` 加權抽選、`defaultArtOf`、舊檔補抽 | 190 |
| 孤兒事件與取名 | `orphan-events.json` 載入、事件觸發頻率上限、取名視窗與重名檢查 | 130 |
| `LineageConfig`／`FamedTalent` 載入 | fail-fast 載入、`famedTalentDefaultFrom` | 180 |
| `LineageCompat` | 相性表查表與預覽符號 | 100 |
| `LineageGraph` | 7 節點關係圖資料（取代 342 行的 `BloodlineGraph`） | 100 |
| `LineageMigration` | 舊檔遷移、補預設欄位 | 130 |
| 儀式 UI 與傳承頁 | 儀式畫面（選傳承師、相性預覽、開獎四拍、拜師門、父母入選提示）；傳承頁家學欄、結緣家學預覽、出生賀禮揭曉；傳承關係圖重用既有樹元件 | 570 |
| 師門、稱號、年末兩榜 | 師門成立與積分、稱號、榜單 evaluator | 220 |
| 再育體 | 轉蛋彈窗二選一、再育體建立、`incarnation` | 160 |
| 資料與 i18n | `lineage-config.json`、`famed-talents.json`、`lineage-compat.json`、`orphan-events.json`、四語系鍵 | 780 |
| 測試 | TC-LIN 系列 | 760 |
| 命紋靈獸三段、共鳴率結算、神階、傳承爆發、靈獸幻影與初陣揚名、開蒙問道、迷霧、門風 | 保留既有 `BloodlineBeast` 等模組，另增約 12 檔；**另列實作卡估算，不計入下列總帳** | 另估 |
| 小計 | 約 18 個新檔 | **約 +3,670** |

### 16.7 總帳（估算，實作卡第一步以 import 圖校正）

| 項目 | 檔案數 | 淨行數 | 與原估差 |
| --- | --- | --- | --- |
| 整檔刪除（程式＋測試） | 約 −102 | 約 −8,340 | +260（Facade 改保留） |
| 瘦身（約 42 檔編輯） | 約 42 編輯 | 約 −2,150 | −250（Facade、領養介面新增瘦身；守門與抽選入口略增） |
| 規格刪除（11 份改一行指向） | 11 編輯 | 約 −1,270 文字 | 0 |
| 新增 | 約 +18 | 約 +3,670 | +680（家學奧義、孤兒事件、UI、資料、測試） |
| **程式合計** | 約 160 檔動到，**檔案總數約 −84** | **約 −6,820 行**（區間 −5,500～−8,000） | 原 −7,510 |

> 結論：程式總量仍變小；`fatherId`／`motherId` 43 檔約 400 處**零改動**（親生父母反而因家學奧義變重要）；第一版只做第 17 章第一批，淨減仍為負。

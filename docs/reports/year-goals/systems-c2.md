# v67 年度目標清單：系統候選（C 線讀碼，未實機）

- 基底：cloud/v66-r64 dba523706791a09c2ffb8588ffb7a08f096e9997
- A3 候選表：cloud/A-sim 96805540 docs/specs-draft/year-goals-v67-candidates.md（本輪以此為對照）
- 狀態：讀碼判斷，未實機。每組子代理 10 輪上限，未完成項已標明。

## 總結（給 A3 的修正）
- ①兵符：裝上、忠誠、技能都有入口與存檔欄位。技能收回 gate（GameSession.ts:4230 v66On('tallyReclaim')）是功能開關，A3 說「不是 gate」可能錯。
- ②坐騎：預設關，需網址 ?mount=1；正式版不可達。建議改「排除（網址預覽，同 powFour）」。
- ③裝備：換裝與分解有入口、預設開；打造與神器在碼中找不到；傳家寶只見作品旗標。
- ④俘虜：A3「釋放、勒索、收為部曲、處決」與碼不符。一般版四格（勸降、招募、關押、放走），無斬首、無贖金；斬首僅 ?powFour=1；贖金是關押後獨立選項。
- ⑤結盟／宣戰／打城：結盟有入口（內政 → 外交頁）；宣戰入口在征伐頁 CampaignPage.ts:168，A3 #30「入口未找到」查錯，應改為待查（宣戰年限）；打城「搶先」效果受 cityTribute 控制（預設 false）。
- ⑥情報戰：購買預設關（只在 ?intelForecast=1 預覽）；打探 scoutCity 已實作，但被 cityTribute 關住，A3 #31「未實作」查錯，應標排除（預設關）；假消息 FalseIntelService ENABLED=false。
- ⑦出巡：開局即開（officer-feature-unlocks.json:15-19，tier1），第 1 年第 1 季可進；第 1 年民間期顯示等待成年提示。
- ⑧名將挑戰賽：入口是手冊與更多選單，不是晨報派遣板；季以真實時間計（14 天一季），不看遊戲年季。
- ⑨公會升段：碼中不存在（無段位、無升段）。最接近的是「行會雜差」（第 1 年春、夏）；建議 A3 補列行會雜差，並刪除「公會升段」。
- ⑩作品與寄賣：A3 #12「含酒不可」可能查錯（GameSession.ts:3894 只擋送禮，不擋製作）；寄售「玩家上架」入口未找到（LifePlayerListPanel 無開啟呼叫）。

## 分組表

### ①兵符 ②坐騎
| 玩法 | 入口（檔:行） | 預設 | 最早/條件 | 「做過」欄位 | 獎勵 | 18 歲 |
|---|---|---|---|---|---|---|
| 兵符 裝上 | 武將詳情 TallySlotPanel.ts:108-110，_equip :246 | 未查 v66On 預設 | 未查 | tallyHoldings／tallyCards（PlayerSaveService.ts:482,484） | 無（裝上即效果） | 未查 |
| 兵符 忠誠 | 同上；TigerTallyLoyalty.ts:32、:46（初值 50）、:39（鎖 100） | 未查 | 未查 | tallyLoyalty（PlayerSaveService.ts:480） | 門檻 TallySlotPanel.ts:112（30 拒）、:115（10 叛） | 未查 |
| 兵符 技能／收回 | 戰鬥列 BattleScenePanel.ts:349；UIConfig.ts:206 | GameSession.ts:4230 功能 gate | 未查 | 同上 | 獲得 _grantDefeatTally GameSession.ts:6332；資格 TigerTally.ts:43-52 | 資格檔未見年齡判斷 |
| 坐騎 馴服／升級 | 未找到 tame／upgrade 函式 | **關**：MountData.ts:10-12 需 ?mount=1 | 不可達 | mounts（SaveExtraFields.ts:59） | 來源 city／merit／caravan／encounter（MountData.ts:27,31） | 未查 |

### ③裝備 ④俘虜
| 玩法 | 入口（檔:行） | 預設 | 最早/條件 | 「做過」欄位 | 獎勵 | 18 歲 |
|---|---|---|---|---|---|---|
| 第一次換裝 | GameSession.ts:4075 equipGear | 開（?gearBind=1 只影響綁定，GearBind.ts:11） | 未查 | inventoryRecords（PlayerSaveService.ts:486,909） | 只給好感（GameSession.ts:4086） | 無 |
| 分解 | decomposeGear GameSession.ts:4137；換裝 :4115 | 開；鎖定或本季裝備不可 | 未查 | inventory 竹簡＋DECOMPOSE（:4147） | 竹簡 1 件或 refund（:4142） | 無 |
| 打造／神器 | 未找到 | — | — | — | — | — |
| 傳家寶 | 作品 heirloom（GameSession.ts:1678,3891）；無期徒刑掉落 :11669 | 開 | 未查 | works heirloom（欄名未查） | 無（A3 #20 排除基本成立，LifeWorks.ts:364 未直讀） | 未查 |
| 俘虜一般四格（勸降／招募／關押／放走） | PrisonerDisposalController.ts:35 | 開 | 抓到第一位即有 | prison（GameSession.ts:14744） | 名聲 RELEASE_FAME R100／SR300／SSR500（PrisonerOfWar.ts:74）；招降入隊 | 無 |
| 俘虜斬首 | PrisonerDisposalController.ts:38；PowFour.ts:43-46 | 關（?powFour=1，PowFour.ts:31） | 同上 | prison.pending／prisoners | 無獎勵，名聲與邦交下降 | 有：未滿 18 與君主不可斬（PowFour.ts:44-46；Disposal.ts:461） |
| 俘虜勒索（贖金） | GameSession.ts:6528、:6539；PrisonCellController.ts:183 | 開（無旗標） | 需已關押且原勢力仍在名冊 | prison.prisoners | ransomPriceOf（依武將屬性） | 未查 |
| 俘虜收為部曲 | PrisonerOfWar.ts:257-262 | 開 | 同一般四格 | prison.pending 轉歸 | 無額外 | 未查 |

### ⑤結盟 宣戰 打城 ⑥情報
| 玩法 | 入口（檔:行） | 預設 | 最早/條件 | 「做過」欄位 | 獎勵 | 18 歲 |
|---|---|---|---|---|---|---|
| 結盟 | 內政 btnOpenRival LobbyScene.ts:4404 → LobbyRivalWire.ts:17-18 | 開 | AllianceTreaty.ts:195-210：邦交≥40、盟友≤3、未交戰；起始季未查 | rivals allied（未對 SaveCompatTotal 驗） | 無（邦交+30） | 未查 |
| 玩家宣戰 | 征伐頁 CampaignPage.ts:168 → RivalNations.ts:251 | 開 | warBlock 未讀；諸侯 AI 宣戰 2 年春起（WorldStageTypes.ts:115） | atWar；worldWars（GameSession.ts:7222） | 無 | 未查 |
| 出征打下諸侯城 | GameSession.ts:7787 → _captureCity | 出征開；「搶先」需 cityTribute | V66Switches.ts:21 預設 false | worldCityOwners（SaveCompat:277 排除清單） | 威望影響非獎品（BattleVictoryRewards.ts:302） | 未查 |
| 情報購買 | IntelPurchaseModel.ts:11-15 | **關**：只 ?intelForecast=1 預覽 | LobbyRivalModel.ts:127 | intelBought（SaveCompat:279） | 無（銀兩 25/60/120） | 無 |
| 城內打探 scoutCity | GameSession.ts:8736；CityTributeTableModel.ts:37 | **關**（cityTribute 預設 false） | V66Switches.ts:21 | 未查 | 無 | 未查 |
| 假消息／計中計 | IntelPurchaseModel.ts:21-25（?falseIntel=1） | **關**：FalseIntelService.ts:9 ENABLED=false | 需暗線；rumorHold 預設 false（V66Switches.ts:11） | falseIntel（SaveCompat:280） | 無 | 無 |

### ⑦出巡 ⑧名將挑戰賽
| 玩法 | 入口（檔:行） | 預設 | 最早/條件 | 「做過」欄位 | 獎勵 | 18 歲 |
|---|---|---|---|---|---|---|
| 出巡 | 出征分類→出巡 LobbyCityHubController.ts:42；LobbyScene.ts:3166 | 開（officer-feature-unlocks.json:15-19 tier1） | 第 1 年第 1 季；民間期未見阿米時顯示等待成年（LobbyScene.ts:3188；OutingFlow.ts:238） | rewardMeta.grants（GameSession.ts:5427-5430）；cityEconomy.outingSeason（PlayerSaveService.ts:352） | 盲盒 mystery-box.json:6-11，每日上限 3；入帳 GameSession.ts:5435-5440，reward-config.json:174-223 | 盲盒未查到排除；事件濾掉 adultOnly（OutingRegionEvents.ts:538） |
| 名將挑戰賽 | 手冊 btnOpenTournament LobbyScene.ts:4458；更多 :8302 | 開（未見開關） | 真實時間，14 天一季，前 7 天培育（TournamentLocal.ts:218-226） | tournament（PlayerSaveService.ts:394），history[].rewardClaimed | 賽季金 100～1500（TournamentLocal.ts:134-141）；領取 GameSession.ts:7686 | 未查 |

### ⑨行會（A3 的「公會升段」） ⑩作品與寄賣
| 玩法 | 入口（檔:行） | 預設 | 最早/條件 | 「做過」欄位 | 獎勵 | 18 歲 |
|---|---|---|---|---|---|---|
| 行會雜差 | 大街行會店「來打工」LifeProtoScene.ts:6014-6022 | 開（first-year-flow.json:2 firstYearRework=true；檔內註解寫「預設關」與值矛盾，以值為準） | 第 1 年季 1、2；需店內有自家家臣（LifeProtoScene.ts:6024-6040；GuildErrand.ts:14） | lifeSkills.__workQuota.season ＋ counts.mkt_guild>0（GuildErrand.ts:10-11；GameSession.ts:3076,3149） | 家族銀兩 15／20（GuildErrand.ts:14,17-18）；入帳 LifeProtoScene.ts:5978 | 無 |
| 全服首發（作品） | 大街「我的作品」LifeProtoScene.ts:2886-2890 | 開（life-skill-works.json:3701-3705） | 無年季限制（配方解鎖未查） | e.found／firstFinderOf（LifeRecipes.ts:250,301-304，存檔位置未查） | 本機首發 BUNDLE_LIFE_FIRST_FIND（reward-config.json:573）；全服獎勵單機不發（LifeRecipes.ts:306-309） | 未查 |
| 雜貨鋪出售／寄售 | 雜貨鋪「出售成品」LifeProtoScene.ts:5807、6538 | 無 enabled 欄；life-market-sell.json provisional=true | 年季未查；「玩家上架」入口未找到 | 寄售成交 wallet reason life-consign-sale（GameSession.ts:12096-12101） | 收購價表；寄售季末入帳 GameSession.ts:12100 | 未查 |

## 未完成（子代理 10 輪上限）
- 兵符：v66On 預設、年季與年齡。坐騎：mounts.v1.json 取得門檻。
- 俘虜：首次出現年季；BattleUIBridge:3245；prison.fame 顯示端。
- 結盟起始季與邦交初值；warBlock 與宣戰年限；征伐出征門檻；間諜任務（missions/espionage 8 檔）；officer-feature-unlocks.json:159 governorHall。
- 名將賽年季條件；盲盒 isPerfect 來源與 18 歲判定；rewardMeta.grants 欄名；reward-config 面額。
- 行會「升段」未找到；作品稱號與面額；寄售上架入口與年季；製作端酒的未成年 gate；傳家寶 LifeWorks.ts:364。
- SaveCompatTotal（tests/SaveCompatTotal.test.ts）不列 tally／mounts 等鍵；頂層鍵應由 PlayerSaveSnapshot 介面（PlayerSaveService.ts:249-631）抽取，未逐一比對。
- 全部玩法的 18 歲判定：多數未查，只有俘虜斬首（有）與出巡事件（濾掉 adultOnly）有證據。

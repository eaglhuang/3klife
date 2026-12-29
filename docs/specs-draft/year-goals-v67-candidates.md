# 年度目標候選表（附件，v67；dba52370，只讀）

狀態欄：**可用**＝已讀碼、開著、玩家找得到、有完成記錄；**待查**＝還缺一項（記錄、獎勵或入口）；**排除**＝關著、只是網址預覽、未實作，或未成年不可（理由寫在後面）。

| # | 候選 | 系統（檔:行） | 開關 | 玩家怎麼找到 | 完成判定（現成紀錄） | 季年限制 | 獎勵（檔:行） | 未成年 | 狀態 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 沙盤插第一枚旗 | 天下沙盤 `SandtableEffects.ts:63-64` | 2 年起開 | 大廳沙盤 | `sandtableMarkersPlaced`（`GameSession.ts:8379`） | 2 年起 | 沙盤插旗效果（檔未找到） | 無 | 可用（獎勵待查） |
| 2 | 沙盤階段升到 S2 | `OfficerSnapshot.ts:51-57`（階位 4） | 無 | 同上 | `sandtableStage`（`GameSession.ts:8634` 附近） | 無 | 同上 | 無 | 可用 |
| 3 | 官階升到 2／3／5 | `officer-tiers.json`（100／260／520／920 經驗） | 無 | 大廳官職 | `officerState.currentTier`（`GameSession.ts:8187`） | 無 | 階位解鎖（已有） | 無 | 可用（門檻類，每年最多 1） |
| 4 | 學府第一位門生結業 | `GameSession.ts:2375-2430` | 無 | 學府（春季） | 修業紀錄 `graduated`（`AcademyHostCommands.ts:132`） | 2 年春起 | 連線券 `GameSession.ts:2426`（面額未查） | 少年轉成年版，`GameSession.ts:2417` | 可用（面額待查） |
| 5 | 城市建設：建設值達門檻 | `CityDevelopment.ts:16-45` | 未見開關（`CITY_DEV_TUNING` 有載入，無 enabled 欄） | 城市建設入口（未驗） | `CityDevState`（建設值） | 每季有活動上限（`:219`） | 建設效果（檔未找到） | 無 | 待查（入口與獎勵） |
| 6 | 許願祭壇：許願 N 次 | `LobbyScene.ts:4826`；`LobbyPortraitHud.ts:5` | 無（依 host 掛上） | 直屏左側「許願」鈕（實機看到） | 存檔 `wishPool`（`PlayerSaveService.ts:902`） | 無 | 領取數 `LobbyStorageModel.ts:41`（面額未確認） | 無 | 可用（面額待查） |
| 7 | 名將挑戰賽參賽 | `LobbyScene.ts:4546-4549`；`TournamentSeason.ts:13-21` | 未見 v66 開關 | 晨報派遣板（暫放入口） | `session.tournamentStatus`（`LobbyScene.ts:4552`） | 14 天一季，前 7 天準備 | `TOURNAMENT_SEASON_REWARD_GOLD`（`TournamentLocal.ts:134`） | 未查 | 可用 |
| 8 | 戰後俘虜處置（四選一） | `BattleUIBridge.ts:3245`；`LobbyScene.ts:9134`（監獄入口） | 無 | 抓到第一位俘虜後，監獄入口出現 | 俘虜狀態 `prison.pending`／`prisoners` | 無 | 處置獎勵未找到 | 未查（戰鬥情節） | 待查（獎勵） |
| 9 | 出巡滿分盲盒 | `MysteryBox.ts:65-68`；`GameSession.ts:5435` | 無 | 出巡面板 | 出巡結算 `isPerfect`（檔行未查） | 出巡任務板，需先有成人（`LobbyScene.ts:3188`） | 盲盒類型 grain／gold／fame／troops／officerExp／generalExp；每日上限 3（`mystery-box.json:4-5`） | 未查 | 待查（出巡在 2 年是否可達） |
| 10 | 練滿某手藝（生活技能 lv5） | `life-skills-config.json:3`（maxLevel 5，lv5 加成 1.25） | 無 | 手藝修習（內政，每季可做） | 技能等級（記錄名未查） | 無 | 加成（同檔） | 未查 | 待查（記錄名） |
| 11 | 傭兵結義（好感 60） | `LobbyScene.ts:6088-6102`；`oath-config.json` | 無 | 傭兵・結義面板（實機看到） | 好感 ≥60（`affinityThreshold`） | 無 | parting 階梯 `BUNDLE_MERC_PARTING_1..4` | **排除**：涉及酒（`LobbyScene.ts:6102`），未成年角色不可 | 待查（只給成年角色） |
| 12 | 作品：全服首發留名 | `LifeRecipes.ts:138` | 無 | 作品（生活技能） | 全服首發記錄 | 無 | 留名＋小稱號（稱號未找到） | 含酒作品未成年不可（`GameSession.ts:3894`） | 待查（獎勵） |
| 13 | 市井大街店面小玩法 | `life-shop-games.json` | 無（未見） | 大街（出去逛逛） | 未查 | 無 | `bundleId`（`reward-config.json`） | 未查 | 待查（判定） |
| 14 | 兵符 BOSS 弱點 | `TallyBossTags.ts:45-58`（×1.5） | 相關 `tallyReclaim` 預設 false（只管收回，不是 gate） | 未確認 | 未查 | 未查 | 未查 | 未查 | 待查 |
| 15 | 培育院抽籤（籤筒） | `NurtureHubModel.ts:47,122` | 未查 | 培育院（實機看到） | 未查 | 未查 | 未查 | 未查 | 待查 |
| 16 | 美女大會 | `BeautyShowContest.ts:117`（季名比對） | 未查 | 未查 | 未查 | 每年一季（推測秋） | 未查 | 未查 | 待查 |
| 17 | 太守派任 | `DomesticSessionDeps.ts:41-42`；`GameSession.ts:9550` | 無 | 太守府（入口未驗） | 未查 | 無 | 無 | 未查 | 待查（入口） |
| 18 | 太守府升級 Lv2 | `GameSession.ts:9730`（GOV-08） | 無 | 入口未驗 | 存檔 `GameSession.ts:8648` | 無 | 無 | 未查 | 待查（入口） |
| 19 | 坐騎馴服 | `MountStable.ts`、`MountData.ts` | 未查 | 未查 | 未查 | 未查 | 不加屬性（`EquipmentBonus.ts:7`，暫定） | 未查 | 待查 |
| 20 | 傳家寶（留一件） | `LifeWorks.ts:364-373`；`LifeWorksPanel.ts:137`（提示） | 無 | 作品面板有提示 | heirloom 標記 | 無 | 無（不賣不送不分解） | 未查 | 排除（無獎勵） |
| 21 | 食物店烹飪 | `life-cooking-shop.json:4-5` | **關**（enabled=false） | — | — | — | — | — | 排除 |
| 22 | 市場買賣 | `life-market-trade.json:4` | **關** | — | — | — | — | — | 排除 |
| 23 | 結親、生子 | `life-bonds.json:8` bondsEnabled=false | **關** | — | — | — | — | 涉及戀愛，未成年排除 | 排除 |
| 24 | 活教官 | `PowFour.ts:31` | URL `?powFour=1`，預設關 | 無 UI | — | — | — | 成年才可（`LiveTutor.ts:16`） | 排除（網址預覽） |
| 25 | 傳承奧義（學府版） | `HeirArtsSwitch.ts:1-18` | URL `?heirArts=1`，預設關 | 無 UI | — | — | — | — | 排除（網址預覽） |
| 26 | 師生仇（斬首） | `PowFour.ts:21-26,43-47` | 同 powFour，預設關 | 無 | — | — | — | 君主與未滿 18 不可斬 | 排除 |
| 27 | 第二位入學 | `shard-e.md:41` | 無 | — | — | — | — | — | 排除（未實作，稽核缺口 #3） |
| 28 | 期末名次 | `Year1Goals.ts:18,334,362` | 無 | 首年目標 | 年末名次（`GameSession.ts:2002`） | 只第 1 年 | — | — | 排除（只第 1 年） |
| 29 | 城升一級 | `LobbyScene.ts:7800`；`GameSession.ts:7221` | URL `?cityTribute=1` | 測試參數 | 升級前後數字（`GameSession.ts:12549`） | 無 | 未查 | 未查 | 排除（測試參數） |
| 30 | 玩家首次宣戰 | `RivalNations.ts:250-255`；`WorldStageTypes.ts:115`（2 年春起） | 無 | UI 入口未找到 | 未查 | 2 年春起 | 無 | 未查 | 排除（入口未找到） |
| 31 | 派人打探（天下） | 未找到 | — | — | — | — | — | — | 排除（未實作） |
| 32 | 年終守城（已有） | `YearEndDefense.ts:30-38`；`year-end-defense.json` | 無 | 冬季 | 守城結果（D 實跑） | 冬季 | 獎勵檔未找到（只找到 encounterId） | 未查 | 可用（冬季已有，不用再加） |

## 統計

- 可用：沙盤插旗、沙盤 S2、官階（2／3／5）、學府結業、許願祭壇、名將挑戰賽（共 6 組，7 項，獎勵面額有幾項未確認）。
- 待查：城市建設、俘虜處置、出巡盲盒、練滿手藝、傭兵結義（成年）、作品首發、大街小玩法、兵符、培育抽籤、美女大會、太守派任、太守府升級、坐騎（共 13 項）。
- 排除：其餘（共 13 項，理由在表中）。

目前可直接用的候選只有約 7 項。要達到每年 4～6 件，還要先查完待查項的入口、記錄與獎勵（約 13 項，多數是讀碼就能查的）。

## 第三輪修正（存檔欄位與開關重驗；dba52370）

- **城市系列全部關閉**：`V66_DEFAULTS.cityTribute=false`（`V66Switches.ts`，註解：城市收益總表、城市經驗、城市升級等城市系統預設關，網址 `?cityTribute=1` 開）。因此：城市建設（#5、目標 3-1、5-1）、城升一級（#29）、派人打探他家城（#31）、太守自動任命，全部排除。
- **派人打探**：`GameSession.ts:8730` 的 `scoutCity` 也走 `?cityTribute=1`，排除。
- **玩家首次宣戰（#30）：改為可用（官階 3 起）**。征伐頁 `ui/coreux/CampaignPage.ts:3` 寫「出征或宣戰都先問一次」；大廳 `LobbyScene.ts:4752-4756` 的「征伐」由 `governorHall` 解鎖，對應官階 3（`officer-feature-unlocks.json`）。宣戰規則從 season 4（第二年春）起（`WorldStageTypes.ts:115`）。原先判「入口未找到」是錯的。
- **活教官、傳承奧義、師生仇**：確認為網址預覽（`PowFour.ts:31-32` 的 `?powFour=1`；`HeirArtsSwitch.ts:1-18` 的 `?heirArts=1`），維持排除。
- **第二位入學**：程式中找不到相關實作（`core` 無 secondEnroll／secondYouth 字樣），維持排除。
- **學府結業紀錄（#4）**：存檔有 `graduationRating`、`graduatedSeason`（`NurtureService.ts:183`，`GameSession.ts:2379-2400`），可以用來判定「第一位門生結業」與結業評級。
- **大街食肆／茶館**：存檔 `lifeStreetDay`（`LifeStreetDay.ts`，`GameSession.ts:1626-1703`）記每季次數與心情。呼叫入口（UI 哪個按鈕呼叫 `withStreetVisit`）未查，待查。
- **太守派任**：`DomesticSessionDeps.ts:41-42`；太守府入口由 `governorHall` 解鎖（官階 3）。自動任命屬 cityTribute，不算；手動派任待查。

## 六項未確認（第三輪結果）

1. 城市建設開關：已查，**關**（cityTribute=false）。
2. 出征勝場記錄：未找到（`HeroWishes.ts` 有 winCount 字樣，但屬許願，不是戰績）。
3. 招募人數：未找到。
4. 沙盤獎勵檔：未找到檔:行（`SandtableEffects.ts` 存在，獎勵內容未查）。
5. 守城獎勵檔：未找到（`year-end-defense.json` 只有 encounterId 對應 tier）。
6. 出巡／城市獎勵：盲盒類型見 `MysteryBox.ts:84`；城市獎勵因 cityTribute 關閉，不列。

## 第四輪修正（依 C2 報告摘要；C2 全文 commit 3e6abb1f 尚未取得）

- **#19 坐騎：排除**（預設關，需 `?mount=1`）。
- **#8 戰後俘虜處置：可用**。一般版四格：勸降、招募、關押、放走；斬首只在 `?powFour=1`；贖金是關押後的獨立選項。獎勵待查。
- **#30 玩家首次宣戰：待查（宣戰年限）**。征伐頁入口在 `CampaignPage.ts:168`，不是排除。宣戰規則 season 4 起（第 2 年春），征伐頁本身由官階 3 解鎖。
- **#31 派人打探：排除**（`scoutCity` 已實作，被 cityTribute 關住）。
- **公會升段：從清單刪除**（碼中不存在）。最接近的是**行會雜差**（第 1 年春、夏，家族銀兩 15／20），只限第 1 年，列為排除。
- **#12 作品「含酒不可」**：C2 指出 `GameSession.ts:3894` 只擋送禮，不擋製作；所以「含酒作品未成年不可」只能說成「未成年不能送含酒作品」。製作限制見 `PlayWorkOutput.ts:33`（推測）。
- **寄售「玩家上架」入口**：未找到。
- **#9 出巡：開局即開**（第 1 年第 1 季），不需要成人條件。所以出巡滿分盲盒可用，且 4-1 的「2 年後是否可達」已解決：可達。
- **#7 名將挑戰賽**：入口在手冊與更多選單；季以真實時間計（C2）。與先前的「14 天一季」說法需對齊；以 C2 為準，原 `TournamentSeason.ts:13-21` 的日數待確認。

## 第五輪：併入 C 報告（cloud/C-resource 的 docs/reports/year-goals/systems-c2.md）

- **兵符（#14）**：裝上、忠誠、技能都有入口與存檔欄位。技能收回受 `GameSession.ts:4230` 的 `v66On('tallyReclaim')` 功能開關控制，預設 false（`V66Switches.ts:15`）。因此「收回」不可達，**技能可達性待查**。
- **坐騎（#19）**：排除（預設關，需 `?mount=1`，`MountData.ts:10-12`）。
- **裝備（#16）**：換裝、分解可用（預設開，`GameSession.ts:4075`、`:4137`）。打造與神器在碼中找不到。傳家寶只見作品旗標，無獎勵。
- **俘虜（#8）**：一般四格：勸降、招募、關押、放走（`PrisonerDisposalController.ts:35`）。名聲獎勵 R100／SR300／SSR500（`PrisonerOfWar.ts:74`）。斬首只在 `?powFour=1`，且未滿 18 與君主不可斬（`PowFour.ts:44-46`）。贖金是關押後獨立選項（`GameSession.ts:6528`），需原勢力仍在名冊。
- **結盟**：入口在內政→外交（`LobbyScene.ts:4404`），邦交 ≥40、盟友 ≤3、未交戰（`AllianceTreaty.ts:195-210`）。起始季未查。
- **玩家宣戰（#30）**：入口征伐頁 `CampaignPage.ts:168` → `RivalNations.ts:251`。`warBlock` 未讀。諸侯 AI 宣戰 2 年春起（`WorldStageTypes.ts:115`）。**宣戰年限仍待查**，不可直接寫「第 2 年春起」。
- **打下諸侯城（#？）**：出征開；「搶先」效果需 cityTribute，預設關（`V66Switches.ts:21`）。
- **情報購買**：預設關，只在 `?intelForecast=1` 預覽（`IntelPurchaseModel.ts:11-15`）。假消息 `FalseIntelService.ts:9` ENABLED=false，排除。
- **出巡（#9）**：開局即開（`officer-feature-unlocks.json:15-19`，tier1），第 1 年第 1 季可進。民間期若無阿米會顯示等待成年提示（`LobbyScene.ts:3188`）。盲盒每日上限 3（`mystery-box.json:6-11`）。事件濾掉 adultOnly（`OutingRegionEvents.ts:538`）。
- **名將挑戰賽（#7）**：入口在手冊（`LobbyScene.ts:4458`）與更多選單（`:8302`），不是晨報派遣板。**季以真實時間計，14 天一季，前 7 天培育**（`TournamentLocal.ts:218-226`）。賽季金 100～1500（`TournamentLocal.ts:134-141`）。
- **行會雜差（新增，取代「公會升段」）**：大街行會店「來打工」（`LifeProtoScene.ts:6014-6022`），第 1 年季 1、2，需店內有自家家臣。家族銀兩 15／20（`GuildErrand.ts:14,17-18`）。**只限第 1 年，不列入 2～5 年目標。**
- **作品全服首發（#12）**：大街「我的作品」（`LifeProtoScene.ts:2886-2890`），無年季限制。**獎勵只有本機首發 `BUNDLE_LIFE_FIRST_FIND`（`reward-config.json:573`）；全服獎勵單機不發（`LifeRecipes.ts:306-309`）。** 因此 4-3 的「留名」在單機上沒有全服獎勵，需改寫成「本機首發」。
- **「含酒」限制**：`GameSession.ts:3894` 只擋送禮，不擋製作。製作端酒的未成年 gate 未查（`PlayWorkOutput.ts:33` 為推測）。
- **寄售（#？）**：「玩家上架」入口未找到（`LifePlayerListPanel` 無開啟呼叫）。排除。

## 若 v67 打開就加入（T 的要求：關著的功能不直接排除）

| 功能 | 開關 | 預設 | 若打開可用的目標 |
|---|---|---|---|
| 城市系列（建設、城升級、派人打探、搶先打城、太守自動任命） | `cityTribute`（`V66Switches.ts:21`） | false | 3 夏、5 夏的城市建設目標；派人打探他家城 |
| 兵符收回技能 | `tallyReclaim`（`V66Switches.ts:15`） | false | 兵符收回一次 |
| 情報購買 | `?intelForecast=1` | 關 | 購買一次情報 |
| 假消息（計中計） | `FalseIntelService.ts:9` ENABLED | false | 計中計一次 |
| 坐騎馴服 | `?mount=1` | 關 | 馴服一匹坐騎 |
| 活教官、傳承奧義、俘虜斬首 | `?powFour=1`、`?heirArts=1` | 關 | 活教官一次、傳承奧義一次、斬首一名俘虜 |

## 第六輪：四項未查收尾（定稿前）

1. **盲盒 isPerfect 來源**：`OutingSession.ts:209` 為「每關都勝」才是 perfect（`perfect = log.length > 0 && wins === log.length`）；`MysteryBox.ts:66` `boxEarned(isPerfect, kind)` 只看 perfect 與 kind，不看年齡。出巡本身由 `LobbyScene.ts:3188` 的成人條件擋民間期。→ **4-1 可用**（第 4 年夏，出巡開局即開）。
2. **間諜任務**：未見獨立間諜系統。派遣任務卡有 `spy` 標籤（`MissionBalance.ts:124`，scoutTags 含 spy）與 `espionage` 主題（`MissionBalance.ts:153`）。→ **排除**（屬派遣任務，與出巡／派遣重疊，無獨立入口）。
3. **18 歲判定**：統一規則在 `core/systems/AdultGate.ts`：未滿 18 或年齡不明一律當未成年。已見的套用點：婚事（`LobbyScene.ts:5579-5580`，`isAdultGeneral`、`isAdultHousehold`）、酒禮（`GiftReactionService.ts:164`，未成年的酒禮當作不喜歡）、俘虜斬首（`PowFour.ts:44-46`）、出巡事件（`OutingRegionEvents.ts:538`）。**傭兵結義（`MercenaryPanelView.ts`、`OathConfig.ts`）未找到 isAdult 檢查**。→ 4-4 **只給成年角色這條規則目前沒有實作**。
4. **SaveCompatTotal 頂層鍵比對**：以 `GameSession` 的 toJSON 鍵與 `CloudSaveSync.ts:29-40` 的 WORLD_OWNED_ROOTS 為準；`SaveCompatTotal` 不列 tally／mounts。完整 PlayerSaveSnapshot 介面逐鍵比對未做（約 326 行，超出本輪）。判定紀錄以現有鍵為準，不新增鍵。

## 定稿決定

- 4-4 傭兵結義：**移出 v67**（乙：做不到就不放）。同時移除候選表的「含酒作品」理由，只保留「未成年不能送含酒作品」（`GiftReactionService.ts:164`）。
- 4-1 出巡滿分盲盒：**確認可用**。
- 間諜任務：排除。
- 18 歲判定以 `AdultGate.ts` 為統一規則；新目標若涉及婚事、酒、斬首，一律檢查此函式。
- 練滿手藝（2-4）仍待查（記錄名未查，非本輪四項）。

## 更正：傭兵結義未成年檢查

- `GameSession.ts:2330` 有檢查（點數與名酒兩路，年齡不明不放行，`isAdultAge`），測試 AdultPaths、MercenaryOath。第六輪「未找到」是查錯檔，以此為準。傭兵結義（#11）改為**可用**（成年角色）。

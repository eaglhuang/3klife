# 人在哪、誰會出現（規格第 3、4 題）

基準 origin/cloud/stack-1228-a（1a11c96c4d）。路徑省略 `assets/scripts/`；GS＝core/managers/GameSession.ts；資料檔在 assets/resources/data/。
「實跑」＝scratchpad/wk/who.ts 用真的 GameSession、buildStreetRoster 等跑新局（seed 5）；「讀碼」＝只看程式。沒改任何程式。

## 一、記「人在哪」的資料（沒有單一一份）

占用表 shared/occupancy/OccupancyService.ts：自己只存 academy／mentorAssign／nursing／homeWar（存檔 `occupancy`，PlayerSaveService.ts:280）；
太守、大廳任務、派遣、傭兵、歷練、待產用唯讀轉接器（GS:2462-2472）。判「在不在街上」是 core/life/LifeWhereabouts.ts:87。

| 項目 | 位置與欄位 | 存檔 | 誰寫 → 誰讀 | 與占用表 |
|---|---|---|---|---|
| 大街名單 | ui/life/StreetEntry.ts:131 lifeRoster／awayIds | 否（進街重算） | LifeStreetEntry.ts:339-366 → LifeProtoScene | 只對家臣套 isAway；訪客不查 |
| 生活圈／店內 | LifeProtoScene actors.sceneId、venueFillOwned | 否 | 作息 provider:896-902、LifeVenueFill | 只吃大街名單 |
| 打工 | GS:9212 _seasonWorkers、_settleAutoWork | 只存次數與經驗 | 換季 → 季報 | 查 whereaboutsOf |
| 出巡 | core/outing/OutingSession.ts:28 actorId；OutingInflight 放 localStorage | 否（主存檔沒記誰去） | ui/outing/OutingFlow | **完全沒有** |
| 歷練 | 轉接器 expedition 回空陣列（GS:2469） | 無 | 無 | 空殼 |
| 出征編制 | GS:1193 _sortieSupport（不存）、:1195 _sortiePresets（存） | 部分 | setSortieSupport GS:8677 | 只用矩陣擋人（GS:10694）；戰鬥當場打完，沒有「出征中」 |
| 守城 | 從可出戰名冊現挑 | 否 | GS 年終守城 | 同上，沒有駐守紀錄 |
| 學府 | GS:1392 _academyRecord；占用 academy | 是 | GS:3108 對帳 → 全部 | 登記表 |
| 大廳任務（含出使 Expedition 板） | GS:7913 _missionService；`missionSave` | 是 | GS:8236 → hallBusyGeneralIds | 轉接器 hallMission |
| 大廳指派 | GS:1245 _hallAssignments | 是 | GS:8324 → 大廳抽人權重 | 無 |
| 派遣 | GS:7216 _dispatch.active；`generalDispatch` | 是 | GS:7265 | 轉接器 dispatch |
| 傭兵 | GS:1492 _mercenaries[].generalId | 是 | 傭兵系統 | 轉接器 mercenary |
| 太守／內政（含 diplomacy） | GS:7027 _governance | 是 | assignGovernor GS:7510 | 轉接器 governance；away=false |
| 盟軍援助 | GS:2956 _allyAid.generalCooldowns | 是 | GS:2982 | 無（冷卻，不是所在） |
| 我方被俘 | 名冊 g.captivity（寫入 GS:11058） | 是 | 出征、派遣、太守各自查 | **不在占用表** |
| 我方牢裡的敵將 | GS:1400 _prison | 是 | heldPrisonerIds GS:5367 | 無 |
| 懷孕 | g.pregnancySeasonsLeft | 是 | 轉接器 medical | 有 |
| 養傷 | WarInjury.ts:12-17 改武將本身 | 是 | 戰後 | **不在占用表** |
| 投奔趕路 | GS:1199 _travel | 是 | → whereaboutsOf | 占用表外，另外併入 |
| 諸侯歸屬 | GS:1471 _rivals.nations[].officerRoster；底表 rival-rosters.json | 是 `rivals` | RivalOfficers.ts／換季 → 外交、戰事、婚配 | 無；**大街完全不讀** |
| 勢力圖城主 | `hallMapOwners` | 是 | 換季 → 大廳地圖 | 無 |
| 大廳走動小人 | GS:1247 _hallSpotState；候選 GS:8364 | 否 | refreshHallSpots GS:8353 | **完全不查** |
| 分區地圖小人 | life-city-qheads.json cast | 否 | LifeCityQHeadLayer.ts:131-135 亂數 | 不查 |
| NPC 作息 | life-hero-routines(-40).json、life-profile.json 即時算 | 否 | LifeProtoScene:896-902 | 不看勢力、不看外出 |

## 二、互相矛盾

| # | 情境 | 路徑 | 確認 |
|---|---|---|---|
| 1 | 我方被俘武將照樣逛大街、在大廳走；占用表查無紀錄 | whereaboutsOf 沒讀 captivity；GS:8365 | 實跑（張飛） |
| 2 | 在學府的人大街消失，大廳還在走 | GS:8365 只濾年齡 | 實跑（魏延） |
| 3 | 派遣中的人大街消失，大廳還在走 | 同上 | 實跑（夏侯惇） |
| 4 | 派遣中的人，出征資格的占用檢查不擋 | GS:902 MATRIX_GATED_KINDS 不含 dispatch／governance／mercenary | 實跑（占用清單不含）；出征畫面未實跑 |
| 5 | 出巡不寫任何紀錄，出巡的人仍算在城（打工照領、可上街） | GS:10197-10200 註解自承 | 讀碼 |
| 6 | 內政派 diplomacy 的人仍在街上 | LifeWhereabouts.ts governance away=false | 讀碼 |
| 7 | 曹操在魏國名冊，同時在我城裡逛街 | life-street-visitor-pool.json:8 → LifeStreetEntry.ts:341 | 實跑 |
| 8 | 關進我方大牢的敵將仍可被抽成街上訪客 | pickStreetVisitorIds 只排除已擁有 | 實跑（曹操設為囚犯仍被抽中） |
| 9 | 分區地圖亂數放曹操、孫權、呂布、袁紹，清單上城裡沒這些人 | LifeCityQHeadLayer.ts:133-135 | 讀碼 |

## 三、大街、店內、大廳怎麼挑人

**大街（正式入口「出去逛逛」）**
1. LobbyScene:1431 LifeStreetEntryButton.install → LifeStreetEntry.openStreet。
2. :339 家臣＝ownedLivingGenerals（ui/core/OwnedRosterSource.ts:13，只濾死亡）。
3. :341 訪客＝pickStreetVisitorIds（life-street-visitor-pool.json 42 人，以季為種子雜湊取 24；StreetVisitorPool.ts:30-46，只排除已擁有）。
4. :343 再加 life-roster.json 裡 kind=visitor 的固定人（曹操、呂布、周瑜、孫尚香）。
5. :359 buildStreetRoster（StreetEntry.ts:131）：家臣套 isAway；訪客只排除已擁有，有全身圖者優先。faction 只用來算作息，不拿來過濾。
6. LifeProtoScene.spawnActors:1446 → 作息 provider 決定每人去哪；街上不足 6（直式 5）由 refreshStreetFill:1694 從店裡抓回。

**店內**：同一批 actors；venueChoiceOf:1599 決定在哪家；店裡不足 3 人由 LifeVenueFill（venueFillOnEnter，:4178）從其他店調。店內清單 LifeShopRoster.shopRoster（:1195）。

**分區地圖**：LifeProtoScene:2611 LifeCityMapPanel.open → LifeCityMapPanel.ts:466 LifeMarketMapView.mount → LifeCityQHeadLayer。先放該區 actors，空位（共 12 個）用 cast 扣掉 3 位市民後亂數補。

**另一條街（舊原型，正式玩家走得到）**：武將頁沒有任何關係時的「去生活」鈕（GeneralDetailPortraitWire.ts:185-187）→ LifeProtoEntry.openStreet → StreetQHeadProto，固定讀 street-qhead-proto.json（12 人，含曹操、諸葛亮、張遼），完全不看名冊。讀碼。

**路人**：CivilianStreetLayer 只用職業圖，沒有名將。life-street-civilians.json 含劉備、諸葛亮，但 LifeStreetCivilianLayer.mount 查無呼叫者。

**大廳**：LobbyScene._buildHallCast:6724 → session.hallCandidates（GS:8364，我方名冊中 5 歲以上）→ refreshHallSpots 加權抽。沒有別國人物。

## 四、為什麼新玩家街上有曹操、諸葛亮

實跑新局：我方 8 人（張飛、魏延、夏侯惇、張郃、孫策、甘寧、少年趙雲、幼苗）；訪客 24 人。
- 鮑三娘 蔡琰 **曹操(魏)** 曹華 曹節 大喬 典韋 丁夫人 董白 **關羽(蜀)** 花鬘 **呂布(呂)** **馬超(蜀)** 潘淑 孫魯班 夏侯徽 許允妻 薛靈芸 張昌蒲 **張遼(魏)** 張寧 趙夫人 **周瑜(吳)** **諸葛亮(蜀)**
- 括號依 rival-rosters.json（名冊內 7／24；接下來三季 5、7、8 位）。曹操四季都在，諸葛亮四季中三季在。

直接原因三條：
1. life-street-visitor-pool.json 列了 cao-cao（:8）、zhuge-liang（:45）；挑選只看「有圖」與「未擁有」。
2. life-roster.json 的 cao_cao（:34）是固定 visitor，每季必進。
3. StreetEntry.buildStreetRoster 的訪客過濾只有 `!ownedIds.has(g.id)`，不讀 session.rivals。

**董卓**：這個分支上大街、店內、分區地圖、舊原型、大廳的名單資料都沒有 dong-zhuo，新局實跑四季也沒出現。大廳勢力圖上的董卓諸侯頭像是地圖內容。若有人在街上看到他，請附截圖與版本，目前找不到路徑。

限制：店內分布只用基礎作息 buildSnapshot 試算（沒疊試行作息），畫面位置可能不同；名單本身是真函式結果。沒開遊戲畫面。測試沒綁他國名冊資料，歸屬用 rival-rosters.json 對照。

## 五、沒排除別國諸侯麾下／外出我方的挑人點與最小修法

| 挑人點 | 漏什麼 | 最小修法 | 分 |
|---|---|---|---|
| LifeStreetEntry.ts:341、:343（訪客） | 別國諸侯與麾下、我方牢裡敵將 | 先算 blocked＝未滅亡勢力的 officerRoster＋君主（session.rivals，空時退回 rival-rosters.json）＋heldPrisonerIds，兩處都濾 | 25 |
| LifeStreetEntry.ts:357 whereaboutsNow | 被俘 | captivity 視為不在；找人頁給地點字 | 15 |
| LifeCityQHeadLayer.ts:133（分區地圖） | 全部 | 由宿主傳 blocked 名單，或亂數補位只留市民與在野 | 20 |
| GeneralDetailPortraitWire.ts:187（舊原型街） | 全部 | 改走正式大街入口（LifeStreetEntry） | 15 |
| LobbyScene.ts:6729（大廳） | 學府、任務、派遣、傭兵、被俘 | 用 whereaboutsOf＋captivity 過濾 | 15 |
| 出巡（OutingFlow） | 出巡中無紀錄 | 面板當場走完，需定義「出巡占用幾季」才能擋；要加存檔欄位，先問使用者 | 另估 |
| 內政 diplomacy（太守轉接器） | 出使不離城 | 依 task 判 away；需 PM 定義算不算出使 | 10 |
| 歷練、出征、守城 | 沒有「外出中」狀態 | 隨戰事紀錄一起做 | 另估 |

不必動：LifeVenueFill、refreshStreetFill、LifeShopRoster、打工（都吃上面的名單，源頭濾掉即可）。

前五列合計約 90 分，加測試約 40 分，共約 2 小時 10 分（含內政一列再加 10 分）。不加存檔欄位。
人數：池 42 扣掉名冊內諸侯麾下與我方已擁有後仍有二十多位，不會空街。
注意：剩下的池內人物是否算「在野」沒有資料可證（例如大喬、蔡琰只是不在 rival-rosters.json）；曹氏女眷、孫魯班等按親屬應屬別國，名冊沒列，要 PM 補名單。life-roster.json 的周瑜、孫尚香同理。
規格第三節「第一年六位鄰居真的住在玩家城」也要一起定名單，避免被上述過濾誤刪。

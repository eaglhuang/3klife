<!-- doc_id: doc_other_4268 -->
# 天下大地圖規劃書（13 州動態大勢地圖）

> 狀態：規劃稿（Draft，只規劃不寫程式；所有數值皆暫定 `provisional`）｜作者：天下大地圖專家（ClaudeCode_claude-opus-5-5）｜任務卡：PROG-2-12189｜日期：2026-12-12
> 使用者指示（12/12 晚）：天下諸侯玩法不能只有 UI 和文字；要一張 13 州天下大地圖，與生活圈城市同一套地圖；用小動畫表達天下大勢（軍隊、商隊、外交、君主 Q 頭打架、插旗、蝗災、豐收）；含邊疆勢力。
> 與生活圈的共用：`docs/life-city-plan.md`（城市規劃書，生活圈專家，分支 `claude/life-city-plan-1212`）、`docs/life-city-map-schema.md`（`life-city-map.v1`，分支 `life/citymap-data`）。兩者尚未進 master，本文依這兩個分支的內容對齊。

---

## 0. 一句話結論

**天下大地圖不是從零開始。** master 上已經有「大廳勢力圖」：十三州分區、地形底圖、州歸屬上色、61 件季度世界事件、9 種線型／區域效果。缺的是：**城市層、道路層、全螢幕可操作的大地圖、角色／軍隊級動畫、邊疆勢力與災害的完整事件、共用地理資料檔。** 本計畫在既有資料與邏輯上加一層「天下地理資料」，並讓生活圈與天下地圖讀同一份。

---

## 1. 現況盤點

### 1.1 已有邏輯（不用重做，只缺畫面或只缺接線）

| 項目 | 現況 | 位置 |
|---|---|---|
| 十三州分區 | 已有。經緯度投影（東經 92～128、北緯 18～42，1280×960）、每州 6～15 個種子點（共 123 個，實為各郡治座標）、`centroid` | `assets/resources/data/hall-map/han13-provinces.json` |
| 地形底圖與州遮罩 | 已有 `han13-terrain.png`（RGB）與 `han13-mask.png`（灰階，值 1～13＝州序，0＝版圖外），都是 1280×960 | `hall-map/` |
| 州歸屬上色 | 已有純邏輯：各勢力領地數按比例分配十三州，根據地州優先 | `core/systems/HallMapOwnership.ts`、`HallMapOwnerLayer.ts` |
| 勢力與根據地 | 14 個勢力（魏蜀吳＋呂布、袁紹、劉璋、馬騰、南蠻＋六諸侯）與其根據地州 | `RivalNations.ts` 的 `NATION_DEFS`、`hall-map-events.json` 的 `nationSeats` |
| 季度世界事件 | 61 件，14 類（trade、gift、diplomacy、summit、war、scheme、intel、assassination、marriage、beauty_show、disaster、unrest、barbarian、domestic），每季抽 3～6 件，依君主七軸個性加權 | `world-stage/world-event-catalog.json`、`WorldStageDirector.ts` |
| 事件→地圖字章／效果 | 事件種類對應字章與效果名（clash／caravan／link／redline／shadow／festival／quake／fire／domestic） | `hall-map-events.json` 的 `eventKinds`、`WorldStageKindStyle.ts` |
| 事件聚焦鏡頭 | mini／focus／hidden 三態、兩地端點、換季事件序列 | `HallMapFocusPlanner.ts`、`HallMapTurnPlayer.ts`、`hall-map-layout.json` |
| 效果繪製 | 一顆 Graphics 節點，每次只畫一件，tween 驅動，重用不新建 | `HallMapFxLayer.ts`（9 種畫法，全是線與色塊） |
| 外交 | 結盟、盟軍援兵、請援、邦交、名望 | `core/systems/diplomacy/*`、`world-stage/ally-*.json` |
| 城池攻克與奪回 | 純邏輯已有（諸侯宣戰打玩家的失城與奪回） | `core/systems/world/CityCapture.ts`、`city-capture-tuning.json` |
| 外族事件 | 6 件 barbarian：烏桓寇邊、鮮卑來使、羌索貢、馬騰來訪、南蠻寇邊、**山越山襲**；部族→承受勢力表 `tribeNations`（NANMAN／WUHUAN／XIANBEI／QIANG／SHANYUE） | `world-event-catalog.json`、`world-stage-tuning.json` |
| 天災 | 5 件 disaster：屋頂掀翻、倒春寒、旱、水患、**飛蝗** | `world-event-catalog.json`（天候矩陣見 doc_spec_0588 §2.2） |
| 君主 Q 頭 | master 只有 `cao_cao`、`liu_bei` 兩位君主（另 15 位武將）；`dong_zhuo`、`gong_sun_zan`、`kong_rong`、`liu_biao`、`sun_jian`、`tao_qian` 在 Codex 分支 `codex/lords-qhead-20261209`（未進 master） | `assets/resources/sprites/generals/qhead/` |
| Q 頭動畫 | 可重用：`QHeadView` 池（walk／jump／idle），市井大街用 | `shared/presentation/anim/cocos/QAnimCocosView`、`StreetQHeadProto.ts` |
| 世界事件圖示 | 22 張 | `artwork/world-event-icons/` |
| 沙盤階段與插旗效果 | 規格已有：S1～S3 階段、13 州初始效果表、插旗效果型別（doc_spec_0457、doc_spec_1335 §6.6～6.7） | 資料 `sandtable-territories.json`（只有 id 與 nameKey） |

### 1.2 只缺畫面（邏輯已有）

- 軍隊推進、交戰（`war`／`attack`／`campaign`／`siege`）：現在只有箭頭與色塊。
- 攻克換色（`CityCapture`）：邏輯有，地圖上沒有「城」的概念，所以無法插旗。
- 商隊（`trade`）、送禮、外交使節（`diplomacy`／`summit`／`alliance`）：只有一條線與字章。
- 天災（`disaster`）：只有閃爍＋雲雨示意；蝗、水、旱、寒沒有各自的樣子。
- 外族（`barbarian`）：只有邊境火光。

### 1.3 邏輯也缺的（需新增）

| 缺口 | 說明 |
|---|---|
| **城市層** | 全專案沒有「天下城市」資料。`city-profiles.provisional.json` 只有洛陽、許昌；`NATION_DEFS.territories` 只是數字。 |
| **道路與河流** | 完全沒有。軍隊、商隊沒有路可走。 |
| **匈奴** | 規格（doc_spec_0734）只定義南蠻、烏桓、鮮卑、羌氐四族；事件目錄與 `tribeNations` 無匈奴。**要新增部族定義與事件。** |
| **山越** | 事件與 `tribeNations` 已有，但 doc_spec_0734 沒有山越條目，無首領與據點。**要補規格。** |
| **瘟疫、豐收事件** | 目錄 5 件 disaster 沒有瘟疫與豐收；規格只在 doc_spec_0588 §2.2 有「秋季大豐收／飛蝗」乘數與包 19 第 6 層的名稱，沒有觸發規則。**要新增事件。** |
| **商隊與外交使節的專屬規格** | 沒有。商隊只在日報與官道驛站規格附帶出現；使節無定義。本文自行設計資料欄位（暫定）。 |
| **城市級事件端點** | ~~`HallMapEvent` 只有州級~~ → **已補（PROG-2-12486，12/20 PM 裁示）**：`HallMapEvent` 的 `fromCityId`／`toCityId` 由來源事件透傳；事件有指定城就用它，沒有則退回州首府（兩層，預設州首府）。 |
| **全螢幕大地圖畫面** | 現有勢力圖只是大廳裡 460×330 的縮圖與聚焦視窗。 |

### 1.4 規格出處（已走索引確認，檔案都在 `docs/遊戲規格文件/系統規格書/`）

| 主題 | 規格 | 重點 |
|---|---|---|
| 沙盤階段 | doc_spec_0457、`大廳系統.md`（doc_spec_0002）E-4 | S1 中原統一／S2 邊境征伐（解鎖邊疆勢力）／S3 全球遠征；只負責態勢與入口；階段不倒退 |
| 13 州效果表 | doc_spec_1335 §6.7 | 各州插旗效果；資料欄位在 `sandtable-territories.json` |
| 時代更迭 | doc_spec_0495 | 最強勢力領土佔比 ≥90% 等條件，觸發地圖重組 |
| 邊疆四族 | doc_spec_0734（SPEC-FAC-TRIBE01） | 南蠻、烏桓、鮮卑、羌氐；四態 HOSTILE／TRADING／ALLIED／PACIFIED；親和度 -100～100；≥30 進互市、<-40 大叛亂；七擒孟獲 |
| 外患與天災層 | 包 19 第 5、6 層（M4） | 北胡／南蠻／西羌；旱澇、蝗疫、地震、饑荒、兵變、民變；只有名稱，無數值 |
| 天候矩陣 | doc_spec_0588 §2.2 | 春倒春寒 ×0.8、夏大旱 ×0.6／水患、秋豐收 ×1.5／蝗 ×0.7、冬寒潮 |
| 烽火台 | doc_spec_0742 | 戰術預警，非世界事件觸發器（本計畫第三期可借用其外觀作邊關烽煙） |
| 外交 | doc_spec_0497、0496、0490、0494、0590、0591、1596 | 邦交值、意圖推演、結盟門檻、援兵 |
| 手機效能 | 無專屬規格 | 只有「輕量化動態大廳設計優化」的「不佔 CPU」原則，無動畫數量上限 → 本文第 4 章自訂預算 |

---

## 2. 共用地理資料：`world-geo.v1.json`

### 2.1 原則

1. **一份資料、兩個讀取端。** 天下大地圖與生活圈城市地圖都讀它；城市 id、州別只在這份檔案定義。
2. **沿用 han13 的投影與州 id**（`sili yu yan xu qing ji you bing liang yi jing yang jiao`），不另建座標系。州遮罩（`han13-mask.png`，值＝州序）直接重用，不重畫。
3. 引擎中立：純 JSON，座標用經緯度；Cocos 與未來 Unity 各自換算像素。
4. 新增城市／道路只改 JSON，不改程式。

### 2.2 檔案與欄位

路徑：`assets/resources/data/world-geo.v1.json`（暫定，亦可拆 `world-geo/` 目錄，視大小，見 §2.5）。

```text
schema: "world-geo.v1"
projection:  沿用 han13-provinces.json 的 projection（只放引用，不重複）
provinces[]: { id, nameKey, skin(地塊皮膚), region(五大地域圈), capitalCityId, mood(氣候粒子) }
cities[]:    { id, nameKey, province, lon, lat, tier(famous|mid|small|pass|port),
               portCity?, skin?, specialties?, lifeMap?(life-city-map 的 cityId，缺省＝同 id),
               playable(是否有生活圈地圖), seatOf?(勢力 id), capital? }
roads[]:     { id, from, to, kind(road|pass|plank|ferry|sea), points?[[lon,lat]...], lengthDays? }
rivers[]:    { id, nameKey, points[[lon,lat]...], width }
terrainZones[]: { id, kind(desert|steppe|mountain|forest|jungle|lake), polygon[[lon,lat]...] }
frontier[]:  { id, tribeId, nameKey, kind(tribe|rebel), homeLon/homeLat, territory(polygon),
               leaderId?, personality, linkedNations[], offMapEdge?(north|west|south) }
landmarks[]: { id, kind(guandu|chibi|changban|yiling|taoyuan|...), lon, lat }   // 古戰場，與生活圈 out_ruins 對應
```

### 2.3 與生活圈資料的對齊與衝突

| 項目 | 生活圈現況 | 天下地圖需求 | 方案（請總 PM 轉生活圈專家確認） |
|---|---|---|---|
| 城市 id | `city-profiles.provisional.json` 用拼音小寫（`luoyang`、`xuchang`）；`life-city-map.<cityId>.json` 以 cityId 命名 | 同 | **以拼音小寫為準。** `world-geo.cities[].id` 與 `life-city-map.<cityId>` 同名；兩者不另建 id 表。 |
| 州別 | `life-city-map.province` 範本填 `template`；生活圈規劃書用中文簡稱（司隸、豫…） | han13 用拼音 id（`sili`、`yu`…） | **`province` 一律填 han13 州 id。** 生活圈規劃書的中文簡稱只做顯示，走 `nameKey`。 |
| 地理資料權責 | `city-profiles.provisional.json` 內有 `adjacency`、`region`、`terrainSkin` | `world-geo` 也要鄰接（道路）、皮膚 | **權責切分：** `world-geo` 擁有「位置、州、道路／鄰接、皮膚、港口旗標」；`city-profiles` 只留「特產、物價、治理、NPC」。`adjacency` 改由道路圖推導（`roads` 的端點），`terrainSkin`／`region` 以 `world-geo` 為準，`city-profiles` 保留欄位但改為讀取時由 world-geo 覆蓋。需要生活圈專家同意。 |
| 地塊皮膚 | 生活圈規劃書 §2.3 定 6 套，其中第 5、6 套（北疆草原邊關、嶺南熱帶海港）待企劃確認 | 州表要放皮膚 | 先照生活圈 §2.3 的「適用州」填；第 5、6 套未確認前，幽、并、交暫以 `loess_north`／`water_town` 占位並標 `provisional`。 |
| 景點 `spots` | 生活圈 `life-city-map` 管城內分區與景點 | 不管城內 | 天下地圖只到「城市」這一層；點城市→進生活圈該城地圖（`lifeMap`）。兩層不重疊。 |
| 城市規模分級 | 名城／中城／小城關寨 | `tier` | 沿用：名城＝`famous`，中城＝`mid`，小城＝`small`，另加 `pass`（關）、`port`（港）供道路與動畫判斷。 |
| 有無生活圈地圖 | 只有 `template_city`；洛陽、許昌為第一批 | `playable` | 天下地圖可有 ~50 城，大多數 `playable:false`（點了顯示城市資訊卡、不進生活圈）。 |

### 2.4 第一版城市清單（約 52 城，座標為依 han13 郡治種子與史實的估值，第一期以遮罩驗證，錯放就修）

> 座標（經度, 緯度）。粗體為名城（`famous`）。`P`＝已規劃進生活圈（洛陽、許昌、建業為生活圈範本城序）。

| 州 | 城市（拼音 id） |
|---|---|
| 司隸 sili | **洛陽 luoyang (112.45,34.65) P**、**長安 changan (108.9,34.3)**、弘農 hongnong (110.9,34.6)、河內 henei (113.1,35.1) |
| 豫 yu | **許昌 xuchang (113.85,34.0) P**、汝南 runan (114.6,33.0)、陳 chen (114.9,33.7)、譙 qiao (115.6,34.4) |
| 兗 yan | 陳留 chenliu (114.55,34.85)、濮陽 puyang (115.0,35.7)、東平 dongping (116.5,36.3)、任城 rencheng (116.6,35.4) |
| 徐 xu | 下邳 xiapi (117.95,34.3)、彭城 pengcheng (117.2,34.25)、郯 tan (118.35,34.6)、廣陵 guangling (119.4,32.4)（港） |
| 青 qing | 臨淄 linzi (118.3,36.85)、北海 beihai (119.0,36.6)、東萊 donglai (120.7,37.2)（港） |
| 冀 ji | **鄴 ye (114.4,36.3)**、南皮 nanpi (116.7,38.0)、中山 zhongshan (114.9,38.5)、鉅鹿 julu (115.0,37.2) |
| 幽 you | 薊 jicheng (116.4,39.9)、涿 zhuo (115.98,39.5)、陽樂 yangle (119.5,40.0)（關）、襄平 xiangping (123.4,41.3) |
| 并 bing | 晉陽 jinyang (112.5,37.9)、平陽 pingyang (111.5,36.1)、長子 changzi (112.9,36.1)、雁門 yanmen (112.6,39.2)（關） |
| 涼 liang | 武威 wuwei (102.6,37.9)、天水 tianshui (105.7,34.6)、金城 jincheng (103.8,36.1)、安定 anding (106.0,35.5) |
| 益 yi | **成都 chengdu (104.1,30.7)**、漢中 hanzhong (107.0,33.1)（關）、江州 jiangzhou (106.5,29.6)、建寧 jianning (103.0,25.0) |
| 荊 jing | **襄陽 xiangyang (112.2,32.0)**、江陵 jiangling (112.2,30.35)、宛 wan (112.5,33.0)、長沙 changsha (113.0,28.2)、柴桑 chaisang (116.0,29.7)（港） |
| 揚 yang | **建業 jianye (118.8,32.05) P**、壽春 shouchun (116.8,32.6)、山陰 shanyin (120.6,30.0)、廬江 lujiang (117.0,31.0) |
| 交 jiao | **番禺 panyu (113.3,23.1)**（港）、龍編 longbian (106.0,21.1)、合浦 hepu (109.2,21.7)（港）、蒼梧 cangwu (111.3,23.5) |

另有古戰場地標（`landmarks`）：官渡（兗／豫）、赤壁（荊）、長坂（荊）、夷陵（荊）、桃園（幽）、五丈原（司隸西）。

### 2.5 道路、河流與地形

- **道路**：每城至少連 2 條（鄰城），約 90 條；種類 `road`（官道）、`pass`（關隘，如潼關、虎牢、劍閣）、`plank`（棧道，益州）、`ferry`（渡口）、`sea`（海路，徐—青—揚—交）。中間折點 `points` 用來畫彎曲路徑，沒有就畫直線。**道路圖同時給軍隊、商隊、使節找路用**（Dijkstra，純邏輯，可單元測試）。
- **河流**：黃河、長江、淮河、漢水、渭水、濟水等約 8～10 條折線，只做視覺與渡口判定。
- **地形區**：沙漠（涼西）、草原（幽并北）、山地（秦嶺、太行、巴蜀）、叢林（交南）用多邊形，供氣候粒子與事件判定。
- **檔案大小**：估 30～60 KB，單檔即可；若超過 100 KB 再拆 `world-geo/cities.json`、`roads.json`、`frontier.json`。
- **驗證工具**（第一期隨附）：`tools_node/check-world-geo.js` 驗證——城市 id 唯一、州 id 存在、城市座標落在其州遮罩內、道路端點存在、每城連通、`lifeMap` 對應的 `life-city-map.*.json` 存在（有則驗證）。

---

## 3. 邊疆勢力

位置為估值（經緯度，投影範圍是東經 92～128、北緯 18～42）。**匈奴、鮮卑、烏桓的實際本部在北緯 42 以北，已超出現有地形圖**——方案見 §3.7。

| 勢力 | 部族 id | 位置（估） | 領地與據點 | 性格（暫定） | 首領 | 主要會觸發的事件 |
|---|---|---|---|---|---|---|
| **匈奴**（新增，南匈奴） | `XIONGNU` | 并州北部、河套：美稷 (111.0,40.0)；單于庭 (110.5,40.8) | 并州北緣、雁門關外 | 重利、依附中原強者、見弱即寇；平時互市，缺糧則劫 | 呼廚泉（南匈奴單于）；副手右賢王去卑（總 PM 12/12 裁決） | 冬季缺糧南下劫掠（并、冀）；互市馬匹；借兵（匈奴鐵騎）；單于來朝 |
| **羌**（羌氐） | `QIANG` | 涼州西、隴西：湟中 (101.5,36.8)；隴右 (105,34) | 金城、隴西山谷、河湟 | 部落分散、桀驁，朝貢與叛亂反覆；與馬騰友好 | 迷當、俄何燒戈（見 doc_spec_0734） | 索貢（已有 `barbarian_tribute_demand`）；叛亂破關；茶馬互市（名駒 50 匹／季）；馬騰來訪 |
| **南蠻** | `NANMAN` | 益州南中：建寧／雲南 (102.5,25.0)；也含武陵蠻（荊西南） | 益州南部山林 | 好戰、重義氣；七擒七縱可永久臣服 | 孟獲、祝融（`nanman` 勢力君主＝孟獲） | 寇邊（已有 `barbarian_nanman_border_harass`）；象兵借兵；叛亂；七擒孟獲劇情 |
| **烏桓** | `WUHUAN` | 幽州東北：柳城 (120.5,41.7)、遼西 | 幽州塞外、遼西 | 騎射、與袁氏親近；強則寇邊，弱則請盟 | 蹋頓 | 劫掠（已有 `barbarian_horse_raid`）；互市；借烏桓突騎（與 `yuan` 關聯） |
| **鮮卑** | `XIANBEI` | 幽并以北草原：約 (112,42) 邊緣、軻比能部活動在代郡塞外 | 北方草原（多數在圖外） | 擁馬、重交換；強盛時統一諸部 | 軻比能、步度根 | 皮毛來使（已有 `barbarian_fur_envoy`）；南下劫掠；互市；借兵 |
| **山越** | `SHANYUE` | 揚州山區：丹陽、會稽山 (118.0,29.5)、鄱陽 | 皖南、浙西、贛東山地 | 據山自守、不服王化；對吳（`wu`）是內患 | 費棧、尤突（總 PM 12/12 裁決） | 山襲（已有 `barbarian_shanyue_mountain_raid`）；被孫吳討伐（出兵動畫的目標）；歸附送兵 |

> 另提案（不在使用者名單內，二期後再議）：交趾蠻（交州，與南蠻區隔）、西域胡商（涼州商隊的來源）、夫餘／高句麗（幽州東北）。

### 3.1 四態如何上地圖（只用規格已有狀態機）

沿用 doc_spec_0734 的 `HOSTILE → TRADING → ALLIED → PACIFIED`，地圖上用**旗與營寨外觀**表達：

| 狀態 | 營寨外觀 | 動畫 |
|---|---|---|
| HOSTILE | 紅色營旗、營火冒煙 | 週期性劫掠隊（火光＋小兵衝向邊城） |
| TRADING | 黃色旗、帳篷、互市棚 | 駝隊／馬隊往返互市城 |
| ALLIED | 綠色旗 | 一小隊援兵跟隨玩家出征（二期後） |
| PACIFIED | 玩家色旗、營寨降為小村 | 無劫掠；偶爾牧群 |

### 3.2 規格需補（交總 PM／企劃）

1. 新增 `XIONGNU` 與 `SHANYUE` 條目到 doc_spec_0734（首領、據點、親和度初值、歲貢）；`annualTributeGold` 規格沒有給數字。
2. `tribeNations` 加 `XIONGNU`：建議 `["bing","yuan"]`（并州與袁紹）；山越已是 `["wu"]`。
3. 邊疆與勢力的「領地」概念：邊疆部族不屬於 14 個勢力、也不占十三州；以 `frontier[].territory` 多邊形表示，勢力關聯用 `linkedNations`。

### 3.3 對應事件（新增者以 ★ 標示，皆放進 `world-event-catalog.json`，文字走 i18n 申請檔）

| 事件 id | 部族 | 季節 | 地圖動畫 |
|---|---|---|---|
| `barbarian_horse_raid`（既有） | 烏桓 | 秋冬春 | 北方火光＋劫掠隊 |
| `barbarian_fur_envoy`（既有） | 鮮卑 | 春夏秋 | 外交隊伍（毛皮馬車）自圖緣進城 |
| `barbarian_tribute_demand`（既有） | 羌 | 秋冬 | 羌使節進城＋索貢字章 |
| `barbarian_nanman_border_harass`（既有） | 南蠻 | 四季 | 南疆火光＋象兵小隊 |
| `barbarian_shanyue_mountain_raid`（既有） | 山越 | 四季 | 山區火光＋山寨旗 |
| ★ `barbarian_xiongnu_winter_raid` | 匈奴 | 冬 | 騎兵隊自北邊界衝入并州 |
| ★ `barbarian_xiongnu_horse_market` | 匈奴 | 春秋 | 馬隊互市 |
| ★ `barbarian_qiang_rebellion` | 羌 | 夏秋 | 破關火光、邊關城旗轉色 |
| ★ `barbarian_nanman_elephants` | 南蠻 | 夏 | 象兵一列 |
| ★ `barbarian_shanyue_surrender` | 山越 | 秋 | 山越旗換成吳色 |
| ★ `barbarian_wuhuan_alliance` | 烏桓 | 春 | 與袁氏連線＋盟字章 |

### 3.4 邊疆與沙盤階段

`大廳系統.md` E-4：S2「邊境征伐」才解鎖邊疆勢力。所以 **S1 階段邊疆只畫旗與營寨（靜態＋偶爾冒煙）、不抽外族事件；S2 起外族事件與劫掠動畫才開放。** 規格已有此解鎖概念，沿用。

### 3.5 地圖之外的部族（§3 開頭的問題）

匈奴單于庭、鮮卑草原在北緯 42 以北。兩個方案：
- **方案 A（推薦）**：不擴地圖，在北緣畫「邊緣營寨剪影」＋箭頭，部族動畫從圖緣滑入；`frontier[].offMapEdge:"north"` 標記。成本低。
- **方案 B**：地形底圖往北延 4～6 度（北緯 48）、往西延到東經 88。要請 Codex 重畫底圖，han13 投影與遮罩都要重算，風險較大。
→ 請總 PM 裁決（見 §8）。第一期先採 A。

---

## 4. 動畫清單與手機效能預算

### 4.1 設計原則

- **事件驅動：** 動畫由季度世界事件觸發（`WorldStageDirector` 產出的事件 → `HallMapEventMapper` → 新的 `WorldMapAnimPlanner` 產出動畫工作）。沒有事件就只有極輕量的環境動畫。
- **資料驅動：** 事件→動畫對照放資料檔 `world-map-anim.json`，程式不寫死。
- **節點重用：** 小兵、Q 頭、旗、煙塵都走物件池（沿用 `createQHeadPool`），不在動畫期間新建節點。
- **一張圖集：** 地圖小物件（兵、旗、帳篷、煙塵、蝗、雨滴）打成一張 ≤1024×1024 的圖集，避免 draw call 暴增。
- **不用逐幀動畫**（使用者既有規定）：全部用 tween、旋轉、縮放、位移、色彩；Q 頭用既有的 walk／jump／idle 骨架式動作。

### 4.2 動畫總表

| # | 動畫 | 觸發來源（事件→fx） | 資料欄位 | 畫面內容 | 素材需求（重用優先） | 同時上限 |
|---|---|---|---|---|---|---|
| A1 | **軍隊推進** | `war`／`attack`／`campaign`／`siege` 的出征階段（fx=`clash`）；`HallMapEvent.fromCityId/toCityId` | 路徑＝道路圖最短路；人數＝勢力兵力分級（≤8 隻） | 一排 5～8 個小兵（旗手＋步卒）沿道路行進，隊首舉勢力旗 | 小兵剪影 1 張（可染色）＋旗杆；旗色走勢力色（`HallMapFxLayer` 已有顏色來源） | 地圖上 ≤2 隊同時行進 |
| A2 | **交戰（君主 Q 頭互打）** | 兩軍相遇／圍城（fx=`clash` 到達端點時） | 雙方君主 id（`nation-ruler-map.json`）→ Q 頭路徑 | 戰場處上空出現兩個君主 Q 頭，左右晃動互撞，中間煙塵與火花、頭上冒小汗／星星；2.4 秒後淡出 | **重用現有君主 Q 頭**（`QHeadView`）；煙塵、火花新圖各 1 張；缺君主 Q 頭見 §7 | **≤1 場同時**（兩顆頭＋1 團煙塵） |
| A3 | **攻克插旗** | 城池易手（`CityCapture` 的失城／奪回；宣戰戰勝） | 城 id、新舊持有者 | 勝方旗杆從上方落下插進城、舊旗倒下、城環換色（0.6 秒）、一圈光點 | 旗杆旗面圖（可染色）1 組；光點用既有 `festival` 畫法 | ≤1 同時 |
| A4 | **商隊** | `trade`／`gift`（fx=`caravan`）＋環境（和平時沿官道偶爾出現） | 起訖城、貨物種類（絲、糧、馬、鹽→圖示） | 2～3 輛小車／駱駝（涼州沙漠路線用駱駝）沿道路慢走，車上有貨物小圖示 | 車、駱駝各 1 張；貨物圖示重用 `artwork/world-event-icons/trade.png` | 事件驅動 ≤1 隊；環境 ≤2 隊（可關） |
| A5 | **外交隊伍** | `diplomacy`／`summit`／`alliance`／`truce`（fx=`link`）；`marriage`（fx=`redline`，紅轎） | 起訖城、結果（結盟／議和／結親） | 一人騎馬舉白旗＋一名隨從（議和／結盟用）；結親用紅轎＋紅線；到達後兩城間出現握手字章 | 使節剪影 1 張、紅轎 1 張；字章重用 `盟`／`和`／`喜` | ≤1 隊 |
| A6 | **蝗災** | `disaster_locust_swarm`（秋） | 州或城、強度 | 該州上方一團小黑點（12～20 顆，用 Graphics 點或單一圖集小圖）飄動、地表色變黃褐、字章「蝗」 | 蝗群小圖 1 張（可用點代替） | ≤1 區 |
| A7 | **水災** | `disaster_flood_fish`（夏） | 州（沿河優先） | 沿河折線水色加寬、波紋、低處城冒水波 | 無新圖（用河流折線） | ≤1 區 |
| A8 | **旱災／寒潮** | `disaster_drought_dance`、`disaster_spring_cold_snap`、`disaster_roof_blown` | 州 | 旱：地表褪色＋龜裂線；寒：雪點與藍白色罩 | 龜裂線用 Graphics；雪點重用季節粒子 `hall-season-fx.json` | ≤1 區 |
| A9 | **瘟疫（新增事件）** | ★`disaster_plague` | 州／城 | 綠色薄霧、頭上冒小骷髏／藥字章，鄰城慢慢擴散 | 霧用單張半透明圖 | ≤1 區 |
| A10 | **豐收（新增事件）** | ★`harvest_bumper`（秋，doc_spec_0588 大豐收） | 州 | 金黃色麥浪、飄動的麥穗光點、字章「豐」 | 光點重用 `festival` | ≤1 區 |
| A11 | **城池旗幟與狀態** | 持有者變化（`HallMapOwnership`） | 城 owner | 每城一面小旗隨風輕擺（兩張圖交替 or 頂點彎曲；用 tween 搖擺角度） | 城標（`famous`/`mid`/`small`/`pass`/`port` 各 1 圖）、旗面染色 | 全部可見城靜態；擺動只限焦點州 |
| A12 | **邊疆營寨** | 邊疆狀態（§3.1） | 部族狀態 | 營旗、帳篷、營火冒煙（HOSTILE 才冒）；劫掠隊 | 帳篷 1 張、營火煙 1 張 | 靜態；劫掠隊 ≤1 |
| A13 | **間諜／計略** | `scheme`／`intel`／`assassination`（fx=`shadow`） | 起訖城 | 暗色虛線＋問號／驚嘆，保留現有畫法 | 無新圖 | ≤1 |
| A14 | **節慶／表演／內政** | `beauty_show`／`domestic`／告捷（fx=`festival`／`domestic`） | 城 | 保留現有畫法 | 無新圖 | ≤1 |

### 4.3 手機效能預算（暫定，第一期用 7456 與真機驗證後調整）

| 項目 | 預算 |
|---|---|
| **同時動畫總數** | 事件動畫（A1～A10、A13、A14）全地圖 **≤3**；其中含 Q 頭的（A2）**≤1**；環境動畫（商隊、營火、旗擺）**≤4** |
| 每季節奏 | 沿用 `hall-map-layout.json` 的 `seasonTurn.maxEvents:4`、每件停留 2.6 秒；事件**依序播放、不並行**（現有行為），只有環境動畫與當前事件重疊 |
| 活動節點 | 動畫節點池上限：小兵 16、Q 頭 2、旗 8、粒子點 40；超過就丟棄最舊的環境動畫 |
| 繪製 | 小物件全進一張 ≤1024² 圖集（1 draw call）；底圖 1 張（已有 1280×960）；線型效果沿用單一 Graphics 節點 |
| 更新頻率 | 地圖頁面開啟時 30 FPS；mini 與 hidden 狀態**只播單一事件、其餘暫停**（hidden 時整層 `active=false`） |
| 記憶體 | 新增圖集 ≤1 MB（壓縮後）；城標與旗不載入每城專屬圖；**一次只載當前焦點州的氣候粒子** |
| 低階機降級 | `lowEnd` 旗標：關環境動畫、小兵數減半、A2 改為靜態兩頭＋字章 |
| 驗證 | 第一期以 7456 與 `debug_get_performance_stats` 量 draw call 與幀時間；手機真機由總 PM 驗收（既有規則） |

### 4.4 資料與程式分層（引擎中立）

```text
core/world/（純邏輯，不依賴 cc，Unity 可直接移植）
  WorldGeo.ts           載入 world-geo.v1、經緯度→0..1、州遮罩查詢、道路圖與最短路
  WorldMapAnimPlanner.ts  世界事件→動畫工作清單（含路徑、人數、君主 Q 頭 id）
  WorldMapCityOwner.ts    城市持有者＝州歸屬＋CityCapture 覆蓋
ui/world/（Cocos 讀取端）
  WorldMapPanel.ts        全螢幕大地圖（縮放、拖曳、點城、聚焦）
  WorldMapCityLayer.ts    城標與旗
  WorldMapAnimLayer.ts    動畫池與播放（army／duel／flag／caravan／envoy／disaster／frontier）
data/
  world-geo.v1.json、world-map-anim.json（事件→動畫對照與預算）
```

事件→地圖的接點：在現有 `HallMapEventMapper`／`HallMapEvent` 加選填欄位 `fromCityId`、`toCityId`、`disasterKind`、`tribeId`、`rulers[2]`，州級欄位保留相容（缺城市時退回州種子，軍隊從根據地州首府出發）。

---

## 5. 分期

### 第一期：靜態大地圖＋3 種動畫

**內容**
1. `world-geo.v1.json`（13 州、約 52 城、道路、河流、邊疆營寨位置）＋驗證工具 `check-world-geo.js`＋單元測試。
2. 全螢幕大地圖畫面：重用 `han13-terrain.png`＋`han13-mask.png`（遮罩上色，勢力色疊加）；縮放拖曳；城標分級顯示（縮小只顯名城）；點城出資訊卡（持有者、州、特產、進生活圈按鈕＝生活圈 `lifeMap` 存在才亮）；邊疆營寨靜態旗與帳篷。入口：大廳縮圖點擊展開。
3. 勢力上色：沿用 `HallMapOwnership`；城持有者＝州歸屬（`WorldMapCityOwner`），`CityCapture` 結果覆蓋。
4. **3 種動畫：A1 軍隊推進、A2 交戰君主 Q 頭、A3 攻克插旗**；`world-map-anim.json` 與 `WorldMapAnimPlanner`。
5. 缺君主 Q 頭時 A2 退回**勢力旗＋名字字章**對撞（不阻擋）。

**檔案範圍（新增為主）**
- `assets/resources/data/world-geo.v1.json`、`world-map-anim.json`
- `assets/scripts/core/world/`（WorldGeo、WorldMapAnimPlanner、WorldMapCityOwner）
- `assets/scripts/ui/world/`（WorldMapPanel、CityLayer、AnimLayer＋army／duel／flag）
- 小改：`HallMapEventMapper.ts`、`HallMapFocusPlanner.ts`（選填欄位）、大廳入口（`LobbyHallScreenBinder.ts` 一個點擊）
- `tools_node/check-world-geo.js`、`tests/world/*.test.ts`
- `i18n-requests/`：城市名、州名、地圖 UI、動畫字章（走申請制，UI 不出現「AI」「系統」）
- 場景：新 `WorldMapScene` 或 LobbyScene 內疊層（待總 PM 與大廳負責人定，建議疊層以省場景切換）

**完成定義**
- `check-world-geo.js` 與單元測試全綠；`compute-gate --profile standard` 通過；`tsc -p tsconfig.test.json` 0 錯。
- 7456 截圖：整張大地圖（13 州上色、城標、營寨）＋三段動畫各一張連續截圖（軍隊在路上、兩頭互打、插旗瞬間），**由總 PM 驗收**。
- 事件 Mock：一鍵觸發器（QA 掛鉤）可手動送出任一事件看動畫（不用等季度）。
- 效能：事件期間 draw call 增量、同時動畫數符合 §4.3；mini 狀態不跑環境動畫。
- 與生活圈共用驗證：`world-geo` 的 `luoyang`、`xuchang` 能對應 `life-city-map.*`／`city-profiles`；城市 id 零重複。

### 第二期：商隊、外交、災害、豐收

**內容**：A4 商隊、A5 外交隊伍（含結親紅轎）、A6～A8 蝗／水／旱／寒、A9 瘟疫、A10 豐收；新增事件 `disaster_plague`、`harvest_bumper` 及其 i18n；A11 旗擺與環境商隊（可關）；災害區域依 `terrainZones`／河流決定樣貌。
**檔案範圍**：`ui/world/anim/*`（caravan、envoy、disaster×5）；`world-event-catalog.json`＋`world-event-strings.json`（新事件；文字走 i18n 申請檔，不直接改四語系檔）；`world-map-anim.json` 擴充；`WorldStageKindStyle.ts`（若需新 fx 名）。
**完成定義**：每種動畫 7456 連續截圖；`WorldMapAnimPlanner` 單元測試涵蓋全部事件 id→動畫對照（目錄裡每個事件都有對應或明確「無地圖動畫」）；季度模擬跑 8 季，同時動畫數不超預算。

### 第三期：邊疆勢力事件

**內容**：匈奴／山越規格補齊並進資料；A12 邊疆營寨四態外觀與劫掠隊、象兵、互市駝隊；§3.3 的 6 件新事件；邊緣營寨剪影與圖外部族滑入（方案 A）；S1／S2 解鎖（S1 靜態、S2 才有劫掠）；七擒孟獲劇情掛鉤（只留接點，劇情另案）。
**檔案範圍**：`world-geo` 的 `frontier`、`doc_spec_0734` 補條目（規格由企劃／總 PM 確認）、`world-stage-tuning.json` 的 `tribeNations`、`ui/world/anim/frontier*`。
**完成定義**：每個邊疆勢力在四態下各有可辨外觀截圖；6 件新外族事件各一段動畫；`tribeNations` 無遺漏；與 `barbarian` 既有事件互不重複。

---

## 6. 子代理配置（規劃通過後）

依「常駐、能重用就重用」，開 3 條，全部 haiku 起步、難題才升 sonnet，派工 prompt 寫明遵守 `mass-subagent-cpu-guard`、用 `ClaudeCode_claude-opus-5-5` 上鎖：

| 常駐代理 | 負責 | 期 |
|---|---|---|
| **geo（資料＋驗證）** | `world-geo.v1.json`、`check-world-geo.js`、與生活圈資料對齊與驗證、單元測試 | 一→三 |
| **anim（動畫層）** | `ui/world/`：AnimLayer、各動畫、物件池、QA 掛鉤 | 一→三 |
| **ev（事件與整合）** | `WorldMapAnimPlanner`、事件目錄新增、i18n 申請檔、大廳入口、截圖驗收 | 一→三 |

主對話（我）管進度、合併、7456 截圖（全隊共用，一個瀏覽器）。小 PR 快合；每期一批 PR。

---

## 7. 缺圖清單（依優先順序，供總 PM 轉 Codex）

> 先用占位（Graphics 色塊＋文字字章）讓第一期能跑；以下為正式素材。尺寸皆為建議值，風格要與既有 Q 版、勢力圖底圖協調。

| 序 | 素材 | 數量 | 用在 | 優先 |
|---|---|---|---|---|
| 1 | **天下大地圖底圖（立體水墨，見 §10）**：2.5D 等角半寫實中國水墨；高低交錯山脈、河流、關隘；分三層交付（遠景山霧、主地形、前景山脊與雲）＋州界描線版；主圖 2048×1536，不含文字與人物 | 主圖 1＋層 2＋描線 1 | 一期底圖；與生活圈同一套 | **P0** |
| 2 | **君主 Q 頭補齊**（master 缺 12 位）：孫權、呂布、袁紹、劉璋、馬騰、孟獲＋已在 Codex 分支未合併的董卓、公孫瓚、孔融、劉表、孫堅、陶謙（只需合併） | 6 新畫＋6 合併 | A2 君主互打 | **P0** |
| 3 | **勢力旗幟** 14 勢力＋玩家＋邊疆 6 族（旗面圖案，可單色染色版＋裝飾邊） | 21 | 城旗、軍旗、插旗 | **P0** |
| 4 | **小兵／軍隊剪影**（旗手、步卒、騎兵，單色可染色） | 3～4 | A1 軍隊推進 | P1 |
| 5 | **城標**（名城、中城、小城、關、港，5 款；可染色底座） | 5 | 城市層 | P1 |
| 6 | **邊疆首領 Q 頭**：南匈奴單于、軻比能、蹋頓、迷當、孟獲（已列上）、山越帥 | 5 新 | 邊疆事件、A12 | P1（三期前） |
| 7 | **地圖小物件圖集**：商隊車、駱駝、使節騎馬、紅轎、帳篷、營火煙、插旗杆 | 約 8 | A3～A5、A12 | P1 |
| 8 | **特效圖**：煙塵、碰撞火花、蝗群、霧（瘟疫）、麥浪光點、龜裂紋 | 約 6 | A2、A6、A8～A10 | P2 |
| 9 | **邊緣營寨剪影**（北緣匈奴／鮮卑／烏桓、西緣羌）＋方向箭頭 | 4 | §3.5 方案 A | P2 |
| 10 | **古戰場地標小圖示**（官渡、赤壁、長坂、夷陵、桃園、五丈原） | 6 | landmarks，與生活圈 `out_ruins` 對應 | P3 |
| 11 | **災害字章**（蝗、水、旱、寒、疫、豐）＋22 張 `world-event-icons` 的補缺 | 6 | 字章 | P3 |

---

## 8. 待總 PM／企劃裁決

1. **地理資料權責**：同意 §2.3「`world-geo` 擁有位置／州／道路／皮膚，`city-profiles` 退為特產物價治理 NPC」？需生活圈專家確認，並請它在 `life-city-map` 的 `province` 改用 han13 州 id。
2. **匈奴、山越規格**：doc_spec_0734 補條目（首領、據點、親和度、歲貢）；（人名已裁決：呼廚泉、去卑、費棧、尤突）。
3. **圖外部族**：方案 A（邊緣剪影，推薦）或 B（底圖往北西延伸）？
4. **新事件**：`disaster_plague`、`harvest_bumper` 與 §3.3 的 6 件外族事件，是否同意新增（數值我自行設計為暫定）？
5. **入口形式**：大廳縮圖點擊展開成疊層（推薦），或獨立場景？
6. **邊疆解鎖階段**：S1 只靜態、S2 起事件（照 `大廳系統.md` E-4）是否維持？

> 戰場核心規則不在此文件範圍；A2 君主互打是**地圖演出**，不影響戰場結算。

---

## 9. 總 PM 裁決結果（12/12 深夜，全數採納）

1. 地理資料權責：同意。`world-geo` 管位置、州、道路、皮膚；`city-profiles` 管特產、物價、治理、NPC。
2. 匈奴＝呼廚泉（南匈奴單于）、右賢王去卑副手；山越＝費棧、尤突。首領、據點、親和度、歲貢數值由本專家設計（暫定）。
3. 圖外部族：方案 A（邊緣剪影）。
4. 新增 `disaster_plague`、`harvest_bumper` 與 6 件外族事件，數值自訂暫定。
5. 入口：大廳縮圖點擊展開成疊層。
6. S1 靜態、S2 起才有事件。
7. 缺圖清單寄 `mailbox/to-codex/`，排在生活圈共用建築之後。每個里程碑在 7456 截圖交總 PM。

---

## 10. 地圖美術方向與技術做法（使用者 12/12 深夜指示）

### 10.1 美術方向

- **很立體的三國地圖**：高低交錯的山脈、蜿蜒河流、關隘（潼關、虎牢、劍閣、陽平關等）要**看得出地形起伏**；Q 版頭像在上面行走、跳動，營造活潑的歷史感。
- **半寫實中國水墨風**：淡墨勾勒、赭石與石青點染、留白成雲霧；不是平面示意圖，也不是寫實衛星圖。
- 季節變化（春綠、夏濃、秋黃、冬雪）以疊色層處理，不重畫底圖。
- 構圖：**2.5D 等角**（俯視約 35～40°，北在上），同一視角看完整 13 州；邊緣用雲霧收邊，北緣與西緣預留邊緣營寨剪影的位置（方案 A）。
- 君主與勢力的 Q 頭、旗、軍隊都畫在底圖之上；底圖本身不放人物與文字，避免與動態元素打架。

### 10.2 技術做法評估：三案比較

| 面向 | 案 1：預繪 2.5D 等角水墨底圖＋視差分層 | 案 2：高度圖＋水墨 shader | 案 3：真 3D 地形 |
|---|---|---|---|
| 做法 | Codex／生圖產出高解析水墨圖，切 3 層：遠景山霧、主地形、前景山脊與雲；鏡頭平移時各層以 0.9／1.0／1.1 倍速移動，產生縱深 | 一張 8-bit 高度圖（約 1024×768）＋紙紋貼圖；片段著色器由高度圖算法線，描墨邊、暈染、等高暈色 | 地形網格（約 256×192）＋山脈與關隘模型＋水墨後製 |
| 手機記憶體（估） | 主圖 2048×1536 RGBA 約 12.6 MB；兩個半解析度疊層（1024×768）各約 3.1 MB；圖集約 1 MB；**合計約 20 MB**。若用 ASTC 6×6 壓縮貼圖約 6 MB。可用 4 塊 1024² 切塊依視窗載入，再省一半 | 高度圖約 0.8 MB＋紙紋約 1.3 MB＋網格頂點約 12k；**合計約 8～12 MB**；但片段著色器每像素多次取樣，GPU 負擔高 | 網格＋模型＋貼圖約 40～80 MB 以上，draw call 100+；**手機發熱風險高** |
| 水墨質感 | **最好**：完全是畫師的筆觸，最接近「半寫實水墨」 | 中：能做到墨線與暈染，但難有手繪的山石皴法與雲霧層次 | 低～中：要靠後製硬做，容易像「濾鏡」 |
| 立體感 | 中：靠等角構圖＋視差＋前景遮擋；視角固定、不能自由旋轉 | 中高：可動態光影、季節與雪線；仍是 2.5D | 最高：可旋轉、傾斜 |
| 季節與天氣 | 疊色層與粒子（成本低） | 最容易：uniform 一改全圖變色 | 容易但成本高 |
| 開發成本與風險 | 美術成本高、程式成本低；風險在「對位」（見 10.3） | 程式成本高（自訂 effect，Cocos 網頁與小遊戲平台相容性要驗）；美術調整反覆 | 最高：2D 專案引入 3D 管線、Q 頭 billboard、效能最佳化 |
| 引擎中立（Unity 移植） | **最好**：圖＋JSON | 中：shader 要重寫 | 中 |
| 縮放 | 兩段縮放（全圖／聚焦）；再放大需第二套高解析切塊 | 連續縮放 | 連續縮放 |
| 與既有系統相容 | 與現有大廳勢力圖（圖片底圖＋遮罩）同路線，改動最小 | 需重做遮罩與上色流程 | 需重做 |

**建議：採案 1（預繪 2.5D 等角水墨底圖＋視差分層）**，同意總 PM 的建議，理由：水墨質感最好、手機記憶體與發熱最可控、與現有勢力圖路線相容、引擎中立。再加兩個低成本強化（不增加繪製成本）：

1. **高度取樣圖**：另做一張 256×192、8-bit 的「高度資料圖」（只給邏輯取樣，不渲染），讓 Q 頭與軍隊走在山脊上時**隨地形上下起伏**（山上抬高、河邊降低），立體感立刻加分。
2. **季節疊色與雲霧粒子**：用半透明色層與少量雲霧粒子表現四季與天氣。
→ 若日後想要連續縮放與動態光影，再評估把案 2 的「高度圖＋shader」只用在**遠景山霧層**，不影響主流程。

### 10.3 底圖與資料的對位（重要）

等角構圖會讓經緯度與畫面像素不再是線性關係。做法：

- 邏輯座標仍用 han13 的 0..1 等距投影（`world-geo.v1` 不變），另做 `world-map-warp.json`：以約 **9×7 控制點網格**記錄「邏輯座標 → 底圖像素」，執行時雙線性插值；Q 頭、旗、軍隊、城標都經過它放到畫面上。
- 底圖交付時，Codex 需附 **10 個校準點**（洛陽、長安、鄴、建業、成都、襄陽、番禺、薊、武威、龍編）的像素座標，由我們校準控制點。
- 州遮罩（`han13-mask.png`）也要依同一個 warp 轉成與新底圖對齊的遮罩；Codex 交付的**州界描線版**可直接當遮罩來源。
- 驗證工具 `check-world-geo.js` 增加「城市落在其州遮罩內」的檢查（原本就有）；底圖換版時重跑。

### 10.4 記憶體與效能預算（底圖部分，暫定）

| 項目 | 預算 |
|---|---|
| 底圖三層合計（未壓縮） | ≤ 20 MB；改用 ASTC／ETC2 壓縮貼圖時 ≤ 6 MB |
| 同時載入 | 主圖＋兩個疊層＋圖集；其他季節疊色用單色 tint，不載額外圖 |
| 切塊 | 主圖切 4 塊 1024²，依視窗與縮放載入；縮小全圖時用 1024×768 低解析預覽 |
| 視差 | 只在拖曳時更新；靜止時零成本 |
| 高度取樣圖 | 256×192×8-bit＝48 KB，僅邏輯用 |

### 10.5 對 Codex 底圖缺圖需求的改寫

見 `mailbox/to-codex/2026-12-12-world-map-art.md` 第 1 項（已改為立體水墨 2.5D 規格，含三層、描線版、10 個校準點）。

### 10.6 參考圖定案（使用者 12/13 提供 6 張，總 PM 評估）

| 參考圖 | 採用方式 |
|---|---|
| **「選擇起兵之地」（主參考）** | 手繪質感地形當底圖；13 州做成**微微凸起的板塊**，有厚度與側邊；選中的州**金色描邊發光**；州名用**直式書法字** |
| 「山河社稷圖」 | 外圍用**灰白水墨山河**，圖外部族（匈奴、羌、烏桓、鮮卑、南蠻、山越）的剪影放在這一圈；勢力用**半透明色塊**；君主 Q 頭放在各勢力據點 |
| 科技風立體島嶼 | 只取兩點：整塊板塊有**擠出厚度與斜俯視角度**；點擊／選中的**光圈效果**。去掉科技藍光，改成**水墨金色** |
| 真 3D 地形（濮陽） | 只當季末演出「特寫鏡頭」的氣氛參考：用**預先畫好的單張特寫插圖**，不做真 3D |
| 「柴桑」 | 城市層級，轉給生活圈當城外野地地圖參考，天下地圖不用 |
| 暗色衛星圖加地鐵線 | 不採用（非水墨風） |

對 §10.2 的影響：仍採案 1（預繪水墨底圖），但**州板塊改為獨立圖層**：底圖（地形）＋13 張州板塊（凸起、側邊厚度，透明 PNG 各自對位）＋外圍山河層。選中州＝板塊上移約 6px、金色描邊與光圈（程式 Graphics，不另載圖）；州名直式書法字為圖（13 張小圖，或書法字型＋i18n，待裁決）。新增記憶體：13 張板塊合計約 4 MB（共用 1 張圖集，仍在 ≤ 20 MB 預算內）。

### 10.7 Codex 底圖需求修訂（已同步至 mailbox/to-codex/2026-12-12-world-map-art.md 第 1 項）

(a) 手繪水墨地形底（2048×1536，不含州板塊）；(b) **13 張州板塊**（透明 PNG，各含凸起、側邊厚度、斜俯視，與底圖同畫布座標，可疊合）；(c) 外圍灰白水墨山河層（含圖外部族剪影預留位置）；(d) 遠景山霧、前景山脊雲層；(e) 州界描線版、10 校準點、高度資料圖（同前）；(f) 季末特寫插圖 3 張（城下、山道、河渡）；(g) 州名不交圖：請推薦可商用書法字型（含授權說明），並只畫州名的底框裝飾。選中金色描邊與光圈由程式繪製，不需交付。

# 天下只有一份真相：現況表（只查不改）

基準：`cloud/stack-1228-a`（1a11c96c4）。讀程式與搜尋的結果，**沒有實機執行**。路徑省略 `assets/scripts/`。
本表講的是**預設狀態**。開局表開關 `worldTableOn`（`data/world-city-start-owner.v1.json`，預設關）打開時，推演的攻城與倒戈已被濾掉、「季末演出」鈕也藏起（`core/world/CityStartOwners.ts:82`、`ui/world/WorldMapPanel.ts:863,887`）。
負責：F（第 1、2、5 段與決策層）；第 3、4 段由 B 查，**本版尚未併入**。

## 先講結論

1. **大地圖的「攻下、叛變、結盟、劫掠」都是假的。** 是用亂數推演出來給畫面看的，存檔的城主、兵、糧、武將都沒變。
2. **地圖上的「季末演出」鈕播的是寫死的範例**（劉備攻許昌等），一般玩家按得到。
3. **現在沒有「諸侯打諸侯」的戰爭。** 對玩家有兩種：一次擲骰的來犯，和掠奪型諸侯的定期劫掠（真的扣玩家糧與兵）。都沒有戰事紀錄、不能跨季、不能退兵。
4. **諸侯攻下城池後城主不會轉移**：存檔沒有逐城城主欄位（總PM 初查屬實）。
5. **`settleFactionSeason` 除了測試沒有人呼叫**（總PM 初查屬實）。

## 1. 季末大地圖演出的資料來源

| 演出 | 資料哪來 | 數值有沒有真的變 | 玩家看得到嗎 | 出處 |
|---|---|---|---|---|
| 攻城 city_captured | 推演亂數（種子＝存檔識別碼＋季序） | **沒有** | 看得到（橫式、自動演出開） | `ui/world/SeasonCycleMount.ts:191-196`、`core/world/SeasonEventGenerator.ts:292-298` |
| 叛變 defection | 同上 | **沒有** | 同上 | `SeasonEventGenerator.ts:306-327` |
| 結盟 alliance | 同上，同盟只存在推演裡 | **沒有** | 同上；還會留在城池卡「近三季大事」 | `SeasonEventGenerator.ts:227-255` |
| 部族劫掠 raid | 另一組亂數 | **沒有**（沒扣任何東西） | 看得到 | `core/world/FrontierRaidEvents.ts:108-144` |
| 交易、送禮、外交、會盟 | **真的結算**（天下大勢） | 部分：他國兵力、資源、邦交有寫入 | 看得到 | `core/systems/WorldStageDirector.ts:469-491`、`core/world/SeasonShowWorldDiplomacy.ts:246-266` |
| 「季末演出」鈕 | **寫死的範例** | 沒有（畫面城色會變） | 按得到：`onSeasonShowRequest` 全專案沒人指定，一律走範例 | `ui/world/WorldMapPanel.ts:350-353,912-914`、`core/world/SeasonShowDemoData.ts` |
| 季末小報天下大事 | 和上面同一批事件 | 同各列（假的易主也寫成新聞） | 看得到 | `SeasonCycleMount.ts:254-312` |

反過來，**真的戰果不進演出**：諸侯來犯、勝敗、佔領不在演出白名單（`SeasonShowWorldDiplomacy.ts:34`）。

## 2. 諸侯戰爭現在怎麼算

| 路徑 | 做什麼 | 實際改了什麼 |
|---|---|---|
| 諸侯打玩家（`core/systems/RivalNations.ts:310-381`、`RivalExpansion.ts:88`） | 敵對或交戰中才擲骰 | 產生來犯事件 |
| 結算（`core/managers/GameSession.ts:6043-6055` → `RivalNations.ts:417`） | 雙方各乘 0.8～1.2 比大小，一次定 | 他國兵力減、邦交 −50、開戰、解盟；玩家勝則他國領地數 −1；玩家敗不扣兵糧城 |
| 掠奪型諸侯定期劫掠（`core/systems/RivalPlayerEvents.ts:121-126`、`GameSession.ts:6064-6067`） | 時間到就來搶 | **真的扣玩家糧與兵** |
| 天下大勢宣戰事件（`WorldStageDirector.ts`） | 抽事件 | 只動兵力、資源、對玩家邦交 |
| 季末推演（`SeasonEventGenerator.ts`） | 攻城、結盟、倒戈 | 只在記憶體，給演出用 |
| `core/faction/FactionSeasonSettle.ts` | 戰爭步驟是空函式 | 沒接上 |

| 能力 | 現況 | 缺什麼 |
|---|---|---|
| 跨季 | 不能 | 戰事紀錄 |
| 退兵 | 不能 | 退兵命令與結算 |
| 打輸 | 只有單場勝負 | 兵糧、武將傷亡與被俘 |
| 停戰 | 實務上停不了（交戰旗標幾乎清不掉） | 議和 |
| 盟軍加入 | 諸侯之間沒有（玩家戰場另有援軍） | 盟軍欄位 |
| 圍城 | 規則寫好但遊戲沒呼叫（`core/world/SiegeRules.ts`） | 接上執行層 |

## 3、4. 武將所在與大街挑人（B 查）

尚未併入。

## 5. 方案

### 5.1 不加存檔欄位能做到哪
- 停掉假的：推演的攻城、叛變、結盟、劫掠與「季末演出」範例不再播；地圖、小報只演有真結算的事。
- 把真的戰果（來犯、勝敗）接進演出。
- 人物所在：能由現有打工、出巡、出征、學府資料推算的部分（等 B 的清單）。
- **做不到**：城主轉移、跨季戰爭、他國武將所在。用存檔識別碼重放推演不可靠（玩家行動會改變輸入）。

### 5.2 一定要加的欄位（**使用者同意前不動**）

| 欄位 | 內容 | 沒有它 |
|---|---|---|
| 逐城城主、守軍 | 城 → 勢力、兵 | 攻下只能是假的 |
| 戰事紀錄 | 編號、攻守方、城、起始季、兵力、盟軍、每季經過、結局 | 沒有跨季、退兵、僵持 |
| 諸侯之間的邦交、盟約、停戰、舊仇 | 兩兩一筆 | 決策層沒有鄰居關係可看 |
| 諸侯上季命令、休養期 | 每家一筆 | 每季重想、打完不休養 |
| 他國武將狀態 | 所在、出使、被俘、陣亡、傷 | 不能保證一人一處 |
| 君主與繼承 | 每家一筆 | 君主陣亡後無人接 |

估計體積（未實測）：城 61 筆、戰事只留近十年，整體在數十 KB 內。

### 5.3 舊的隨機開戰要刪哪些（先刪後增，和新版同一筆）

| 刪 | 會一起失去、要在新層補上的 |
|---|---|
| `RivalNations.ts` 的來犯擲骰、`GameSession.ts:6043-6061` | 敵襲通知、母國牽掛、戰報、敵襲事件、宣戰台詞 |
| `RivalExpansion.ts` 的出征判定（成長與 `autoResolveBattle` 保留，玩家出征在用） | — |
| `WorldStageDirector.ts` 的宣戰段與 `war_declare_*` 條目 | 宣戰新聞、對玩家邦交 −25／−20 |
| `SeasonEventGenerator.ts` 的攻城、結盟、倒戈 | 演出、傳聞、小報、城池卡、劫掠都吃它，要等新層供事件後才能刪 |
| `SeasonShowDemoData` 的玩家入口 | 只留給開發預覽 |
| `core/faction/FactionSeasonSettle.ts` 與它的測試 | 建議刪：步驟表綁另一套態度模型、戰爭是空函式，不適合當執行層的底 |

不算主動開戰、另外決定：玩家宣戰、掠奪型諸侯劫掠（會實扣玩家糧兵）、盟友背叛。

### 5.4 可重用

| 用途 | 出處（`core/`） |
|---|---|
| 糧金名聲情報、內政產出、招募 | `systems/RivalGovernance.ts`、`RivalBonding.ts` |
| 他國武將名冊、年齡體力、虎符 | `systems/RivalOfficers.ts`、`RivalOfficerSeason.ts` |
| 個性（原七軸，已在接口補丁加四軸） | `resources/data/world-stage/lord-personality.json` |
| 結盟、毀約（目前只對玩家） | `systems/diplomacy/AllianceTreaty.ts`、`RivalAiDiplomacy.ts` |
| 國力、圍攻霸主 | `systems/RivalRiseFall.ts`、`RivalHegemony.ts` |
| 被圍、解圍、開戰預覽 | `world/SiegeRules.ts`、`world/WarPreview.ts` |
| 城、路、開局城主 | `world/CityStartOwners.ts`、`data/world-geo.v1.json` |
| 戰力結算（要改成任兩方） | `systems/RivalNations.ts` 的 `autoResolveBattle` |
| 失城與奪回（只處理玩家） | `systems/world/CityCapture.ts` |

### 5.5 分步與工時（工時是我自己做的估計，不含驗收與調整往返）

| 步 | 內容 | 估時 | 要新欄位 |
|---|---|---|---|
| 0 | 接口三型別檔＋假資料（本次交） | 完成 | 否 |
| 1 | 停掉假演出（`worldTableOn` 已做掉一部分）、真戰果接進演出 | 3 小時 | 否 |
| 2 | 執行層＋戰事紀錄 | 5 小時 | **是** |
| 3 | 本機規則腦 | 2.5 小時 | 否 |
| 4 | 個性（規格寫十二位；現有 14 個正式勢力＋2 位演出用諸侯，數值都有暫定） | 1 小時 | 否 |
| 5 | 測試假腦 | 1 小時 | 否 |
| 6 | 30 局十年報告（A 調校另計） | 2 小時 | 否 |

換季耗時：**未量**。規則腦是十幾家的算術，預期遠低於 0.3 秒，要在第 6 步實測手機。
上線順序建議：第 1 步可單獨先上；2～5 一起上並同時刪舊碼；6 通過才開。

## 順帶發現的舊問題
- 毀約後的重盟冷卻 `rejoinBlockedUntil` 存檔再讀就不見（`RivalNations.ts` 的 `normalizeRivalWorld` 沒帶這欄），與本案無關，建議另修。

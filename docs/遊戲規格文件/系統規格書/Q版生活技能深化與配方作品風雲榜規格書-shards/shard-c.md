<!-- doc_id: doc_spec_1522 -->
# Q版生活技能深化與配方作品風雲榜規格書（分片索引） — 7–14 共用框架、資料、存檔、接點、驗收、分批、待決

> 這是 `Q版生活技能深化與配方作品風雲榜規格書.md` 的「7–14 共用框架、資料、存檔、接點、驗收、分批、待決」分片。完整索引見 `docs/遊戲規格文件/系統規格書/Q版生活技能深化與配方作品風雲榜規格書.md`。

## 7 共用框架對應（不新造輪子）

| 本書功能 | 走哪個共用框架 | 做法 |
|---|---|---|
| 作品、半成品、材料、傳家寶 | 物品庫存 `1184` | 作品＝獨特物品實例；半成品架＝倉庫分頁；傳家櫃＝公庫＋鎖定 |
| 圖鑑（作品圖鑑、怪東西、怪癖、做到一半、評書集） | 收藏／圖鑑 COL 框架（同 `1350`、`0433` 的收錄模型） | 五個圖鑑頁都是 COL 的一頁，剪影＝「未解鎖顯示」，首發記名＝收錄欄位 |
| 名聲、材料獎勵、初創稱號、櫃位 | 獎勵 `1186` | 風雲榜與首發都發獎勵事件；`fame` 為新貨幣條目，只加資料 |
| 台詞（`lifeSkills` payload） | 台詞系統（`doc_spec_0640` 引用慣例） | 只加 payload 欄位與語氣標籤，不改台詞管線 |
| 交友傾向、送半成品 | 友誼框架 `1382` | 行為權重表加兩列：`gift_wip`、`peer_tendency` |
| 協作佔用、接力步驟 | 人員占用 `1248` | 每步佔 1 時段，沿用占用 API |
| 年末說書場 | 劇情演出 `1188` | 一段由資料驅動的演出，素材 `storyBeats` |
| 配方首發、季榜任務 | 任務 `1254`（可選） | 「本季交一件佳作以上」等小任務，第三批 |
| 技能 id 與命名慣例 | 技能 Base `1187`（只借欄位命名慣例；生活技能不進戰法系統） | — |

單機版所有重要數值（作品、名聲、榜單）走本機 adapter，與伺服器版同一個 API 形狀。

## 8 資料檔與存檔

### 8.1 新資料檔（`assets/resources/data/`；全部缺欄位 fail-fast、有 `schema`）

| 檔 | 內容 |
|---|---|
| `life-skill-catalog.json` | `categories[]`、`tags[]`、`skills[]`（第一批 `legacy` 簡項＋第二批 14 項）、各技能 `gain`（個性增長）與 `quirks[]` |
| `life-skill-works.json`（升為 v2，與配方合併） | 原技能升級作品＋`recipes[]`、`trialCost`、`hintTierFailCount`、`workEnergyCost`、`junk[]`、`lines`、`pronoun`、`firstFind`、`worldFirst`、`activeBatch` |
| `life-work-affixes.json` | `qualityBands`、`levelPoint`、詞條表（稀有度、偏好傾向、生活層效果）、命名修飾字 |
| `life-tendency.json` | 8 個傾向、`gainDivisor`、`maxShift`、決策權重表、語氣門檻、`peerFriendBonus` |
| `life-showcase.json` | 風雲榜（`submitPerSeason`、`topN`、`aiEntries`、評分、櫃位）、`wipSlotMax`、`heirloomMax`、`storyBeats` |

骨架已隨本卡放入上述 5 檔（含第一批可用的 8 條配方範例與 12 條詞條範例），數值為 PM 暫定。

### 8.2 存檔（接 `lifeSkills` 同層，新增 `lifeWorks`）

`lifeWorks{ works{uid→作品}, wips{wipId→半成品}, recipeBook{recipeId→{state,firstFinder,tries}}, tendencies{generalId→{trait→值}}, quirks{generalId→[id]}, fame, showcase[uid], boardHistory[], storyYears[] }`。

### 8.3 手機記憶體預算

- 作品只存短欄位；上限 `worksMax`＝200 件，超過者最舊的「非傳家、非前三名」作品壓縮成 `{uid,name,score}` 存檔紀錄（不能再展示大圖）。
- 圖示：配方一張共用圖集小圖＋詞條印記疊圖（程式疊色），**不為每件作品出圖**。
- 風雲榜與說書場的字串即時組合，不快取整段文字。

## 9 與既有規格的相容

- 不改 QLIFE-01／02／03、1495 本文；本書只引用。
- `LifeSkills`（QLIFE-03）的經驗結算函式新增一個**回呼接點**：每次結算後呼叫 `onSkillExp(generalId, skillId, expGained)`，供個性累積使用；無人訂閱時行為與現在完全相同。
- 1495 的 `life_*` 預留不動；第二批新技能預設不產白因子。

## 10 接點清單（與另一組正在改的畫面／作品表如何不撞）

| 接點 | 本書提供 | 另一組（畫面／`life-skill-works.json`）需要知道 |
|---|---|---|
| 作品表 | PM 裁決：已合併為 `life-skill-works.json` 一張（`recipes[]` 以 `recipeId` 為鍵），不留 `life-recipes.json` | 若該表也有「技能 → 代表作品」，請以 `recipeId` 對應，或在合併時把它當 `life-recipes.json` 的展示欄位；見 §13 第 1 題 |
| 人物頁 | 提供 `getLifeSkillSummary(generalId)`：技能列、傾向、怪癖（唯讀資料） | 畫面只讀取，不寫入 |
| 工坊／圖鑑畫面 | 提供 `tryCraft(participants, material)`、`getRecipeBookView()`、`submitToBoard(uid)` 等純邏輯 | 畫面第三批另開卡 |
| 台詞 | `lifeSkills` payload builder | 台詞系統只讀 |
| 傳承 | 監聽 `lineage.succession.done`（事件名待 1495 確認，缺則第一批先手動呼叫） | 1495 不用改 |

## 11 驗收（TC-LW）

| 編號 | 項目 |
|---|---|
| TC-LW-01 | 技能目錄：分類、標籤（每項 2～3 個、皆在標籤表）、`legacy` 項不得重複經驗欄位、新增一項只改 JSON 即生效；缺欄位 fail-fast |
| TC-LW-02 | 配方比對：技能集合無序、同一武將不重複佔位、`minLv` 不足得「差一點」不扣料；不符得怪東西且只扣 `trialCost`；3 次保底提示升級 |
| TC-LW-03 | 剪影與提示：未解配方只顯示剪影＋提示句；提示句含所有參與技能口語名（否則載入報錯）；首發記名不覆寫、存讀檔一致 |
| TC-LW-04 | 詞條與命名：1～2 個（依品質）、同 `seed` 同結果、權重隨個性與等級變化（統計測試）、`uid` 唯一；改名一次、字數、刻名作者最多 3 位 |
| TC-LW-05 | 傳家寶：`lineage.succession.done` 後轉移、代數＋1、持有者最多顯示 5 位、鎖定不可分解、不修改 1495 資料 |
| TC-LW-06 | 個性：累積夾 0～100、決策權重影響夾 ±`maxShift`、台詞 payload 的 `lifeSkills` 欄位上限（3／2／2）與分檔 |
| TC-LW-07 | 怪癖：Lv4 必得 1 個、Lv5 另 25% 第 2 個、同 seed 可重現、最多 2 個 |
| TC-LW-08 | 半成品接力：步驟必須不同武將、佔用與精力、存放上限、送禮好感、完成品 `makers[]` 與詞條來源涵蓋全部接力者 |
| TC-LW-09 | 風雲榜與說書：每季至多 2 件、不重複參賽、排名與同分規則、櫃位數、`boardHistory` 保留 8 季；年末評書素材 3～5 段、至多一場 |
| TC-LW-10 | 紅線與預算：所有玩家可見文字（四語）不含「AI」「系統」「血統」「遺傳」；`worksMax` 壓縮；無個別作品大圖載入 |

## 12 分批建議

| 批次 | 內容 | 範圍 |
|---|---|---|
| **第一批（建議先做）** | 核心 1＋2＋3：技能目錄（第一批 6 項補分類標籤）、配方比對與試錯、首發記名、作品詞條、命名刻名、傳家寶接點 | 純邏輯＋資料＋測試；畫面最小（可先用除錯面板），TC-LW-01～05、10 |
| 第二批 | 核心 4：個性傾向、決策權重、怪癖、`lifeSkills` payload；上線第二批 14 項技能（逐項開） | TC-LW-06、07 |
| 第三批 | 核心 5：半成品接力、風雲榜、展示櫃位、年末說書場、圖鑑五頁畫面 | TC-LW-08、09；畫面另開卡 |

## 13 待使用者決定（已裁決 2026-11-29）

1. **已裁決**：作品表與配方表合併為一張，`life-skill-works.json` 為主，配方欄位併入 `recipes[]`，不留兩份（`life-recipes.json` 已移除）。
2. **已裁決**：第二批技能要產生活白因子（目錄 `factorKey` 必填並載入驗證；效果數值上線逐項填）。
3. **已裁決（使用者）**：全服首發要做——首位做出某獨特作品者全服留名＋小稱號。本批做介面（`WorldFirstPort`）與單機 adapter，走共用框架、伺服器 API 形狀；伺服器端之後接。
4. **已裁決**：風雲榜的 AI 武將作品掛對手家族名（名字走世家名冊；`life-showcase.json` 的 `aiEntryRivalFamily: true`，第三批實作）。
5. **已裁決**：個性影響上限 ±15% 先用（`maxShift` 0.15），實測再調。

## 14 範圍與相容

- 本卡只交付規格、索引登錄與資料骨架 JSON；**不新增程式與畫面**。
- 文案白話；玩家可見文字不得出現「AI」「系統」「血統」「遺傳」，改用「傳承」「家傳」「世家」；引導官代號走 `ui.guide.name`。

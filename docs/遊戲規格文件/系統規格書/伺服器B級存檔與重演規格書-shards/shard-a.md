<!-- doc_id: doc_spec_1655 -->
# 伺服器 B 級存檔與重演規格書（SRV-14，分片索引） — 1–5 定位、現況缺口、伺服器持有的 B 級分片、存放位置、與客戶端存檔同步

> 這是 `伺服器B級存檔與重演規格書.md` 的「1–5 定位、現況缺口、伺服器持有的 B 級分片、存放位置、與客戶端存檔同步」分片。完整索引見 `docs/遊戲規格文件/系統規格書/伺服器B級存檔與重演規格書.md`。

# 伺服器 B 級存檔與重演規格書（SRV-14）

> 版本：v0.1（2026-12-16，PROG-2-12344）
> 上游：`docs/遊戲規格文件/系統規格書/雲端伺服器架構總綱規格書.md (doc_spec_1608)`（SRV-00）第 3 章資料分級；`docs/遊戲規格文件/系統規格書/命令上傳與伺服器重演同步協定規格書.md (doc_spec_1609)`（SRV-01）第 3、4 章；`docs/遊戲規格文件/系統規格書/伺服器權威防作弊與收據驗證規格書.md (doc_spec_1610)`（SRV-02）第 4 章；`docs/遊戲規格文件/系統規格書/伺服器資料表結構規格書.md (doc_spec_1615)`（SRV-07）第 2、5、6 章；`docs/遊戲規格文件/系統規格書/伺服器部署環境與免費額度成本路線規格書.md (doc_spec_1616)`（SRV-08）第 6 章；`docs/遊戲規格文件/系統規格書/伺服器測試規格書.md (doc_spec_1621)`（SRV-13）。
> 下游：本書第 12 章的實作卡；完成後回寫 SRV-01 第 4.1 節、SRV-07 第 2 章、SRV-08 第 6.5 節、SRV-13 第 3、4 章。
> 來源：總PM 要求「培育、任務結算這類命令要能在伺服器重演，先開卡寫規格，並附必定重演的命令清單」。

---

## 1. 定位

伺服器目前只能重演「只看命令參數與種子就能算出產出」的命令（現在只有 `wallet.earn`，見 `server-cf/src/commands/ReplayRunner.ts` 的 `REPLAYERS`）。培育、任務結算、技能升級這類命令的結果取決於玩家當下的進度（武將屬性、任務狀態、庫存），伺服器手上沒有這份進度，只能記錄、不能重演。

本書回答五件事：

1. 伺服器要持有哪些 B 級資料，存在哪裡。
2. 伺服器持有的 B 級資料怎麼和客戶端存檔保持一致。
3. 哪些命令要重演，哪些**一定**要重演。
4. 重演要滿足哪些決定性條件。
5. CPU 預算、分段、錯誤碼與實作卡怎麼切。

Unity 對照：好比伺服器上也放一份玩家的 `ScriptableObject` 進度，客戶端每做一個動作就把「動作」送上來，伺服器用同一份 C# 規則在自己那份進度上再做一次，最後比兩邊結果。

---

## 2. 現況與缺口

| 項目 | 現況 | 缺口 |
|---|---|---|
| 伺服器持有的 B 級資料 | DO `wallet` 的免費貨幣餘額；`save_snapshot` 存客戶端上傳的整份快照（`/api/v1/save/full`，只剔除 A 級欄位） | 快照是不透明的 JSON，命令上傳後不會更新它；伺服器沒有「目前進度」 |
| 重演器 | `ReplayRunner.REPLAYERS` 只登錄 `wallet.earn`；`selectForReplay` 依必重演清單＋抽樣挑命令；`runReplays` 依 `cpuMs` 累加、超出預算的交給 alarm | 重演器是無狀態函式 `replay(record, seed)`，沒有讀寫進度的介面 |
| 必重演清單 | `DEFAULT_REPLAY_POLICY.mustReplay` 為空陣列 | 清單未定（本書第 7 章） |
| 排行重演 | `assets/scripts/core/systems/RankReplay.ts`：用戰票種子跑極速決戰，陣容由 `rank.begin` 帶上來，`validateRankRoster` 只驗數值範圍 | 陣容屬性來自客戶端，伺服器無法確認武將屬性是不是正當培育出來的 |
| 培育命令 | 學府修業走 `save.write`（`domain=academy`，C 級，整份紀錄覆寫）與 `rng.issueSeed`（`AcademyHostCommands.ts`） | 沒有逐步的培育命令可重演；必須先命令化（第 6.3 節） |
| 戰鬥結算命令 | `API_COMMANDS` 沒有 `battle.settle`；一般戰鬥的產出經 `reward.claim`、`task.settle` 發放 | 一般戰鬥本身不在本書範圍，排行戰鬥沿用 SRV-03 |
| 非決定性來源 | `RewardCommands.ts` 的 `defaultEntropy()` 用 `Date.now()` 與 `Math.random()`；`MarketCommands.ts` 缺參數時用 `Date.now()`；`LocalApiAdapter` 的時鐘預設 `Date.now()` | 重演時必須改由命令紀錄提供（第 8 章） |

---

## 3. 伺服器持有的 B 級資料

### 3.1 分片

伺服器不保存整份快照當工作狀態，而是把 B 級進度切成**分片**（slice）。一個分片＝一個玩法領域的一塊進度，命令只讀寫它宣告的分片。

| 分片鍵 | 內容（客戶端 `PlayerSaveSnapshot` 欄位） | 寫入它的命令 | 階段 |
|---|---|---|---|
| `roster:<generalId>` | 單一武將的屬性、技能、狀態（`roster[]` 的一個元素） | `academy.step`（新，第 6.3 節）、`skill.*`、`item.use`、`item.breakthrough` | 第一批 |
| `nurture` | 進行中的培育會話（`nurture`）與學府修業紀錄（目前經 `save.write domain=academy`） | `academy.step`、`academy.abandon`（新） | 第一批 |
| `quests` | 任務實例、進度、結算紀錄 | `task.*` | 第一批 |
| `inventory` | 道具庫存與物品實例（`inventory`、物品帳本） | `item.*`、`reward.claim`（物品效果）、`shop.sell`、`task.settle`（經 `reward.claim`） | 第一批 |
| `collection` | 圖鑑解鎖與領獎狀態 | `collection.unlock`、`collection.claim` | 第一批 |
| `reward_meta` | 獎勵框架的 `grantKey` 紀錄與獎勵亂數狀態（`meta.rng`） | `reward.claim` | 第一批 |
| `story` | 劇情旗標、已看、待選 | `story.trigger`、`story.choose` | 第二批 |
| `family` | 家族、配偶、子嗣成長 | `family.*` 的 cmd | 第二批 |
| `economy` | 府庫、軍糧兵源（`economy`、`military`） | `grain.grant`、季末結算 | 第二批 |
| `market` | 掛單表（`marketListings`） | `market.list.sell` | 第二批 |
| `occupancy` | 武將占用（任務、修業中） | `occupancy.*`、`task.*` | 第二批 |

不屬於任何分片的欄位（設定、已讀、收藏、`savedAt`、UI 狀態）是 C 級，伺服器不持有。A 級欄位（`gems`、轉蛋保底）不得出現在任何分片，沿用 `findAuthorityField` 的檢查（SRV-07 第 6 章）。

B 級免費貨幣（金、銀兩、票券…）已經在 DO `wallet` 表，不另開分片；命令重演時 `wallet` 視為一個特殊分片 `wallet`，讀寫一律經 `SqlWalletPort`，每筆有帳本。

### 3.2 分片的擁有權

每個分片有兩種狀態：

| 狀態 | 意思 | 伺服器怎麼處理寫它的命令 |
|---|---|---|
| `owned`（伺服器權威） | 伺服器有完整基底，而且**所有**寫這個分片的命令都已登錄重演器 | 每一筆都在伺服器上執行並寫回分片（全量套用，不抽樣）；比對 `localResultHash` |
| `mirror`（只存副本） | 伺服器有客戶端上傳的副本，但還有寫入者沒登錄重演器 | 只記錄與上限檢查（SRV-01 第 4.1 節前兩種深度）；分片內容以客戶端下一次檢查點為準 |

關鍵規則：**一個分片只要有一個寫入者不能重演，就不能是 `owned`**。否則伺服器那份會漏掉那筆變更、從此對不上。所以第 7 章的「必定重演」清單是以分片為單位排的：要擁有某個分片，就得把寫它的命令全部做成重演器。

擁有權由伺服器程式內的常數表決定（`B_SLICE_OWNERSHIP`，隨 `ruleVer` 一起遞增），不由客戶端宣告。

---

## 4. 存放位置

### 4.1 DO SQLite（工作狀態）

重演的基底必須和 `command_log` 在同一個交易裡更新，所以放 `PlayerAuthority` 的 SQLite（SRV-07 第 1 章原則 1、2）。新增一張表，遷移由實作卡加進 `server-cf/src/do/schema.ts`：

```sql
-- 2.14 B 級分片（SRV-14）
CREATE TABLE b_state (
  slice        TEXT PRIMARY KEY,       -- 分片鍵，例：nurture、roster:g_caocao
  body         TEXT NOT NULL,          -- JSON；A 級欄位不得出現
  body_hash    TEXT NOT NULL,          -- shared 的分片雜湊（第 5.3 節）
  ownership    TEXT NOT NULL CHECK (ownership IN ('owned','mirror')),
  applied_seq  INTEGER NOT NULL,       -- 已套用到這個分片的最後一筆命令 seq
  rule_ver     INTEGER NOT NULL,       -- 最後寫入時的規則版本
  bytes        INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
```

- `meta` 增加兩個鍵：`bstate_base_seq`（搬家或最近一次整份檢查點對應的 `ackSeq`）、`bstate_replay_seq`（所有 `owned` 分片都已套用到的 seq，等於重演水位）。
- 單一分片大小上限 `server.bSliceMaxBytes`，初值 256 KB；超過就拒收（`E714`）。DO 單列與單值的實際上限以 Cloudflare 官方頁為準，上線前確認（Q-SRV-145）。
- 武將名冊切成每位武將一列（`roster:<generalId>`），培育一步只改一列，不必每次讀寫整份名冊。

### 4.2 R2（歷史與冷資料）

| 路徑 | 內容 | 時機 |
|---|---|---|
| `backup/bstate/<playerId>/<applied_seq>.json.gz` | 所有分片的完整副本（檢查點） | 每日冷備份 Cron（併入 SRV-11 第 3 章）；分歧修正前先存一份 |
| `config/<configVer>/...` | 重演用配表（已存在，SRV-07 第 5 章） | 重演時讀，DO 記憶體快取最近 3 版 |

R2 不放工作狀態：重演時從 R2 讀分片會多一次網路往返，也無法和 `command_log` 同一個交易。

### 4.3 免費版寫入列數

免費版 DO 每天寫 10 萬列（SRV-08 第 6.1.1 節）是瓶頸。規則：

1. 一批命令裡同一個分片被改多次，**整批結束只寫一次**。
2. 每批寫入列數＝`command_log` 列數＋被改到的分片數＋`meta` 2 列。以每人每天 20 批、每批平均改 2 個分片估算，分片只多出約 40 列／人／天。
3. `command_log` 改為一批一列（SRV-07 第 2.4 節既有預案）的時機不變。

---

## 5. 與客戶端存檔同步

### 5.1 搬家（第一次建立基底）

1. 客戶端第一次連線、伺服器沒有 `b_state` 時，伺服器回 `save.pull` 的 `bstate: 'missing'`，客戶端送一次 `save.full`。
2. 伺服器用 shared 的 `BSaveSlicer.split(snapshot)` 切成分片，全部標 `mirror`，`applied_seq`＝目前 `ack_seq`，寫入 `b_state`。
3. 同一個交易內，依 `B_SLICE_OWNERSHIP` 把可擁有的分片改為 `owned`。

搬家當下的進度是信任客戶端的（沒有更早的命令可以驗）。這和 SRV-01 第 8 章「`save.full` 只用於第一次搬家與備份還原」一致；之後的進度才由命令推進。

### 5.2 日常：命令推進

`POST /api/v1/commands` 的處理順序（擴充 SRV-01 第 4 章；新增的步驟標★）：

1. 裁決（`judgeBatch`）：連號、`ruleVer`、級別、上限檢查，照舊。
2. ★依序走過每一筆 `logged` 命令：
   - 寫的分片全部是 `owned` → 用重演器在伺服器分片上執行（第 6 章），算出產出與新分片，比對 `localResultHash`。
   - 寫到任何 `mirror` 分片 → 只記錄；這些 `mirror` 分片的 `applied_seq` 不動。
   - CPU 預算用完 → 這一筆與之後所有寫到 `owned` 分片的命令標 `pending_replay`（第 9 章）。
3. ★整批結束，把改過的 `owned` 分片一次寫回 `b_state`，推進 `bstate_replay_seq`。
4. 回應帶 `delta`（第 5.4 節）。

### 5.3 檢查點：`mirror` 分片怎麼更新

`mirror` 分片靠客戶端定期上傳檢查點更新：

- 客戶端每 `client.bCheckpointEvery`（初值 50 筆 B 級命令或 24 小時，取先到者）送一次 `save.full`，請求多帶 `ackSeq`（快照當下已被確認的最後 seq）與每個分片的雜湊。
- 伺服器處理：
  - `ackSeq` 小於伺服器的 `bstate_base_seq` → 忽略整份（`E715`），回最新水位。
  - `mirror` 分片：直接採用客戶端內容，`applied_seq`＝`ackSeq`。
  - `owned` 分片：只比雜湊。一致 → 不動；不一致 → 寫 `anomaly_log`（`E712`），依 `server.enforce` 處理（第 5.5 節）。**伺服器不採用客戶端的 `owned` 分片。**
- 分片雜湊用 shared 的 `bSliceHash(slice, body) = sha256Hex('bsh1:' + slice + ':' + stableStringify(body))`，和 `CommandResultHash` 同一套 `stableStringify`。

### 5.4 下行 `delta`

SRV-01 第 4 章的 `delta` 到此才有內容：

```json
"delta": {
  "bstate": {
    "upto": 352,
    "slices": { "nurture": { "hash": "…", "body": { } }, "roster:g_caocao": { "hash": "…", "body": { } } }
  }
}
```

- 只在 `enforce='clamp'` 且伺服器結果與客戶端不一致（`E700`、`E712`）時帶 `body`；一致時只帶 `hash` 讓客戶端自我檢查，不浪費流量。
- 客戶端收到 `body`：以伺服器分片覆蓋本機對應欄位，再把 `ackSeq` 之後還沒確認的本機命令重新套用一次（沿用 SRV-01 第 5 章 merged 流程）。

### 5.5 分歧處理與 `server.enforce`

| `server.enforce` | 重演不一致（`E700`）或檢查點不一致（`E712`） |
|---|---|
| `'log'`（M3 上線頭 2 週） | 寫 `anomaly_log`；伺服器保留自己算的分片繼續推進，**不**下發 `body`；同時把該分片降為 `mirror`，下一次檢查點採用客戶端內容後再升回 `owned` |
| `'clamp'` | 伺服器分片為準，下發 `body`；該玩家 24 小時全量重演（沿用 `replay_full_until`） |

`'log'` 模式降級為 `mirror` 的理由：頭幾週不一致多半是伺服器規則漏移植或非決定性 bug，不是作弊；讓客戶端內容回填，避免一個 bug 讓伺服器那份永遠錯下去。

### 5.6 `save.pull`

`save.pull` 回傳時，`owned` 分片以伺服器 `b_state` 為準，覆蓋 `save_snapshot.body` 的對應欄位後再組回整份快照（`BSaveSlicer.merge`）。換裝置登入拿到的就是伺服器認可的進度。

---

<!-- doc_id: doc_spec_1656 -->
# 伺服器 B 級存檔與重演規格書（SRV-14，分片索引） — 6–9 要重演的命令、必定重演清單、決定性條件、CPU 預算與分段

> 這是 `伺服器B級存檔與重演規格書.md` 的「6–9 要重演的命令、必定重演清單、決定性條件、CPU 預算與分段」分片。完整索引見 `docs/遊戲規格文件/系統規格書/伺服器B級存檔與重演規格書.md`。

## 6. 要重演的命令

### 6.1 重演器介面

`ReplayRunner` 的 `Replayer` 擴充為有狀態版本（舊的無狀態重演器視為 `reads=[]`、`writes=['wallet']`）：

```ts
interface BReplayer {
  cpuMs: number;                      // 每筆 CPU 估算（SRV-08 第 6.5 節實測值，未實測先用 1.0）
  reads: readonly SlicePattern[];     // 會讀的分片，例：['nurture', 'roster:*']
  writes: readonly SlicePattern[];    // 會寫的分片
  seedPurpose?: SeedPurpose;          // 需要種子時的用途（SRV-01 第 6.1 節）
  apply(ctx: ReplayContext, record: CommandRecord): ReplayStep;
}

interface ReplayContext {
  slices: SliceReader;                // 只能讀宣告過的分片；讀未宣告的丟 E713
  wallet: WalletReader;
  config: ConfigView;                 // 依 record.configVer 載入
  seed?: number;                      // 依 record.seedRef 查回
  now: number;                        // 伺服器夾制後的時間（第 8 章第 3 條）
}

interface ReplayStep {
  output: unknown;                    // 拿去算 commandResultHash
  sliceWrites: Record<string, unknown>;
  walletDeltas: Record<string, number>;
}
```

處理器本體與客戶端 `core/api/localserver/*Commands.ts` 用的是同一份規則：先把規則從 `LocalApiAdapter` 的處理器抽成「(分片, 參數, 情境) → (新分片, 產出)」的純函式放 `shared/` 或已隔離 `cc` 的 `core/systems/`，客戶端處理器與伺服器重演器都呼叫它（SRV-01 第 3.1 節的 `ruleVer` 範圍隨之擴大）。

### 6.2 現有 B 級命令總表

下表列 `assets/scripts/shared/api/ApiCommands.ts` 中所有 `kind: 'cmd'`、`tier: 'B'` 的命令（查詢類不重演；`tier` 依參數升為 A 的情況照 `CommandTier.tierOf`）。

| 命令 | 處理器檔 | 讀 | 寫 | 重演前要先處理的事 | 第 7 章 |
|---|---|---|---|---|---|
| `wallet.earn` | `WalletCommands.ts` | — | `wallet` | 無（已登錄） | 必定 |
| `wallet.spend` | `WalletCommands.ts` | `wallet` | `wallet` | 無 | 必定 |
| `item.grant` | `ItemCommands.ts` | `inventory` | `inventory` | 來源驗證：只允許由其他命令內部呼叫，客戶端直送一律只記錄 | 必定（隨 `inventory`） |
| `item.consume` | 同上 | `inventory` | `inventory` | 無 | 必定（隨 `inventory`） |
| `item.use` | 同上 | `inventory`、`roster:*` | `inventory`、`roster:*` | 效果處理器抽成純函式 | 第二批 |
| `item.breakthrough` | 同上 | `inventory`、`roster:*` | 同左 | 同上 | 第二批 |
| `item.settlePeriodic` | 同上 | `inventory`、`economy` | `inventory` | 時間改用 `ctx.now` | 第二批 |
| `grain.grant` | `GrainCommands.ts` | `economy` | `economy` | 無 | 第二批 |
| `shop.sell` | `ShopSellCommands.ts` | `inventory` | `inventory`、`wallet` | 收購價依 `configVer` | 必定（隨 `inventory`） |
| `market.list.sell` | `MarketCommands.ts` | `market`、`inventory` | 同左 | 缺 `timestamp` 時改用 `ctx.now`，不用 `Date.now()` | 第二批 |
| `reward.claim` | `RewardCommands.ts` | `reward_meta`、`inventory` | `reward_meta`、`inventory`、`wallet` | `defaultEntropy()` 不得在重演範圍內使用；`meta.rng` 缺時改由預發種子推導 | 必定 |
| `story.trigger`、`story.choose` | `StoryCommands.ts` | `story` | `story`（選項獎勵經 `reward.claim`） | 無 | 抽樣 |
| `skill.learn`、`skill.grant`、`skill.upgrade` | `SkillCommands.ts` | `roster:*`、`inventory` | `roster:*`、`inventory` | 學習條件讀配表 | 第二批 |
| `skill.applyModifier`、`skill.removeModifier` | 同上 | `roster:*` | `roster:*` | 無 | 第二批 |
| `occupancy.acquire`、`occupancy.release` | `OccupancyCommands.ts` | `occupancy` | `occupancy` | 無 | 抽樣 |
| `family.enrollSpouse` | `FamilyCommands.ts` | `family`、`roster:*` | `family` | 無 | 抽樣 |
| `family.resolveGrowthEvent` | `ChildGrowthCommands.ts` | `family` | `family` | 擲骰改用預發種子（用途 `family`） | 第二批 |
| `family.talkToChild`、`family.patInfant`、`family.prenatalBlessing` | 同上 | `family` | `family` | 同上 | 抽樣 |
| `collection.unlock` | `CollectionCommands.ts` | `collection` | `collection` | 無 | 必定（隨 `collection`） |
| `collection.claim` | 同上 | `collection` | `collection`（獎勵經 `reward.claim`） | 無 | 必定 |
| `task.accept`、`task.advance`、`task.clearGate`、`task.pause`、`task.resume`、`task.tick`、`task.abandon` | `QuestCommands.ts` | `quests`、`occupancy` | `quests`、`occupancy` | `task.tick` 時間改用 `ctx.now` | 必定（隨 `quests`） |
| `task.settle` | 同上 | `quests` | `quests`、`occupancy`（獎勵經 `reward.claim`） | 內部呼叫 `reward.claim` 時用 `grantKey = quest:<qid>:settle`，重演沿用 | 必定 |

`debug.*`（`tier: 'debug'`）正式環境不接受；`save.*`、`rng.issueSeed` 是特殊級別，不重演。

### 6.3 培育要先命令化

學府修業目前是客戶端整份寫回（`save.write`，`domain=academy`），伺服器看不到每一步。要重演必須改成逐步命令：

| 新命令（名稱待定，Q-SRV-141） | 參數（只含意圖） | 讀 | 寫 | 種子用途 |
|---|---|---|---|---|
| `academy.step` | 學員、本步選擇（課程、休息、外出…） | `nurture`、`roster:<學員>` | 同左 | `train` |
| `academy.abandon` | 學員 | `nurture` | `nurture` | `train`（消耗 index，SRV-01 第 6.1 節第 3 條） |
| `academy.graduate` | 學員 | `nurture`、`roster:<學員>`、`inventory` | 同左 | `train` |

- 規則本體已在 `core/systems/nurture/`（SRV-08 第 6.5 節量測用的書院培育引擎），要先確認不依賴 `cc`（依 PROG-2-11664 的隔離方式）再納入 `ruleVer` 範圍。
- 命令化之後 `save.write domain=academy` 只留給搬家與舊客戶端，`academy` 欄位不再從 `save.write` 寫進 `owned` 分片。

---

## 7. 必定重演的命令（建議清單）

### 7.1 判定標準

一個命令列為「必定重演」，至少符合下列一項：

1. **進全球榜**：結果會成為排行陣容的一部分（武將屬性、技能），因為 `RankReplay` 只驗陣容數值範圍，屬性造假會直接帶進排行戰。
2. **換得到 A 級物品**，或會產出 `requiresIssuedSeed: true` 的稀有獎勵（SRV-01 第 6.1 節第 5 條）。
3. **主要資源產出口**：一筆就能產出大量免費貨幣或物品，上限加減法擋不住的（例：結算獎勵依任務難度跳級）。
4. **同分片連帶**：和上面三類寫同一個分片的命令（第 3.2 節：分片要 `owned` 就得全部重演）。

「必定重演」＝這些命令寫的分片列為 `owned`、每筆都由伺服器執行並比對，不抽樣。其他 B 級命令維持 SRV-01 第 4.1 節的抽樣比例。

### 7.2 清單

| 批次 | 分片 | 必定重演的命令 | 依據（第 7.1 節） | 前提 |
|---|---|---|---|---|
| 0（已上線） | `wallet` | `wallet.earn` | 3 | 已登錄 `REPLAYERS` |
| 1 | `wallet` | `wallet.spend` | 4 | 無 |
| 1 | `nurture`、`roster:<學員>` | `academy.step`、`academy.abandon`、`academy.graduate` | 1、4 | 第 6.3 節命令化 |
| 1 | `quests`、`occupancy` | `task.settle`、`task.accept`、`task.advance`、`task.clearGate`、`task.pause`、`task.resume`、`task.tick`、`task.abandon`、`occupancy.acquire`、`occupancy.release` | 3（`task.settle`）、4（其餘） | `task.tick` 時間改 `ctx.now` |
| 1 | `reward_meta`、`inventory` | `reward.claim`、`item.grant`、`item.consume`、`shop.sell` | 2、3、4 | 拿掉 `defaultEntropy()` |
| 1 | `collection` | `collection.claim`、`collection.unlock` | 3、4 | 無 |
| 2 | `roster:*` | `skill.learn`、`skill.grant`、`skill.upgrade`、`skill.applyModifier`、`skill.removeModifier`、`item.use`、`item.breakthrough` | 1、4 | 效果處理器純函式化 |
| 2 | `family` | `family.resolveGrowthEvent` 與其他 `family.*` cmd | 1（子嗣將來成為武將）、4 | 擲骰改用預發種子 |

建議 `DEFAULT_REPLAY_POLICY.mustReplay` 的第一個非空值就是批次 1 的命令名。注意：批次 1 的 `roster:<學員>` 也會被批次 2 的 `skill.*`、`item.use` 寫到，所以在批次 2 完成前，`roster:*` 只能是 `mirror`；培育命令仍然每筆執行並比對產出，但名冊分片的權威要等批次 2。

### 7.3 不列入必定重演

| 命令 | 理由 |
|---|---|
| `story.trigger`、`story.choose` | 只改旗標；選項獎勵經 `reward.claim`，已在必定清單 |
| `family.talkToChild`、`family.patInfant`、`family.prenatalBlessing` | 產出小；批次 2 隨 `family` 分片一起擁有前只抽樣 |
| `market.list.sell`、`grain.grant`、`item.settlePeriodic` | 時間類產出已由伺服器時間差夾制（SRV-01 第 6 章） |
| 一般戰鬥 | 一場 14ms 以上，免費版放不進（SRV-08 第 6.5 節）；其產出經 `reward.claim`、`task.settle` 已受管；排行戰鬥沿用 SRV-03 |

---

## 8. 決定性條件

重演器（以及它呼叫到的所有規則程式）必須滿足：

1. **沒有隱藏輸入**：不得呼叫 `Date.now()`、`Math.random()`、`performance.now()`、`crypto.getRandomValues()`，不得讀全域單例（`services`、`GameSession`）。所有輸入只來自 `ReplayContext` 與 `CommandRecord`。
2. **亂數只來自種子**：一律用 `seedRef` 查回的種子建 `DeterministicRngSession`（`shared/foundation/DeterministicRng.ts`）；種子依序消耗、綁用途（SRV-01 第 6.1 節）。產生 id 的地方（物品實例、grantId）以 `idemKey`＋序號推導，不用亂數。
3. **時間只來自夾制後的伺服器時間**：`ctx.now = min(record.clientTime, 上次同步的伺服器時間 + 伺服器經過時間 + 容許誤差)`；客戶端超前的部分不算（`E705`）。
4. **版本固定**：配表依 `configVer`、規則依 `ruleVer`、內容包依 `contentVer`（SRV-01 第 3 章）；超出保留範圍的不重演（`E703`、`E707`）。
5. **順序穩定**：走訪物件一律先排序鍵；不依賴 `Map`／`Set` 以外的插入順序；陣列排序要給完整比較函式（同值時再比 id）。
6. **數值穩定**：資源與屬性一律整數；需要比例時先乘後除再 `Math.floor`；不用 `Math.pow`、三角函數這類各引擎可能有誤差的運算結果直接決定整數產出（Node 與 Bun 雙引擎黃金檔驗證，沿用 SRV-13 決定性測試層）。
7. **只讀宣告過的分片**：`SliceReader` 讀未宣告的分片丟錯，該筆標 `E713`、改為只記錄，並寫告警（這代表 `reads` 宣告寫錯，是程式 bug）。
8. **同一份程式**：客戶端處理器與伺服器重演器呼叫同一個純函式；`check-server-imports` 檢查重演器不 import `cc`。

守門工具（實作卡 6，PROG-2-12378 已完成）：`node tools_node/check-replay-determinism.js` 從 `tools_node/replay-scope.json` 的入口沿相對 import 收集重演範圍，掃描第 1 條的禁用呼叫，發現即失敗；`npm run test:determinism` 另以 Node 與 Bun 比對 `tests/fixtures/replay-golden/` 黃金檔，server-cf 的 vitest 在 workerd 比第三邊。新登錄重演器時把檔案加進 `replay-scope.json`、黃金檔加案例。

---

## 9. CPU 預算與分段

### 9.1 預算

| 參數 | 初值 | 說明 |
|---|---|---|
| `server.replayCpuBudgetMs` | 6（免費版）；升 Workers Paid 後 30 | 一次上傳請求或一次 alarm 內的重演總估算 CPU（SRV-01 第 4.1 節） |
| 每筆估算 | 重演器的 `cpuMs`＋分片載入成本 | 分片載入成本＝`server.bSliceParseMsPerKb`（初值 0.02）× 分片 KB 數，每個分片每批只算一次 |
| `academy.step` | 1.2 ms | SRV-08 第 6.5 節書院一步 P95 0.60 ms × 2 |
| 其他命令 | 1.0 ms（未實測前的保守值） | 實作卡 7 量測後回寫 SRV-08 第 6.5 節 |

估算：每人每天 60 筆培育＋10 筆任務相關＋10 筆獎勵相關，合計約 60×1.2＋20×1.0＝92 ms。每人每天 20 次上傳、每次 6 ms，容量 120 ms，免費版放得下；上傳次數少的玩家由 alarm 補（每次 alarm 也是 6 ms）。

### 9.2 分段規則

1. **只在命令邊界切**：一筆命令要嘛整筆執行完、要嘛不執行；不切在命令中間。
2. **超出就停**：累加到下一筆會超過預算時停下。這一筆與之後**所有寫到 `owned` 分片**的命令標 `pending_replay`（因為它們的前提要等前面跑完）；只寫 `mirror` 分片的命令不受影響，照常只記錄。
3. **原子寫回**：每一段結束時，在同一個 `transactionSync` 內寫回改過的分片、推進 `bstate_replay_seq`、更新這段命令的 `command_log.status`。中途例外就整段不寫。
4. **alarm 接續**：有 `pending_replay` 就排 5 秒後的 alarm（沿用 `ensureAlarm`），alarm 依 seq 由小到大接著跑，同樣受預算限制。
5. **積壓上限**：單一玩家 `pending_replay` 超過 `server.replayBacklogMax`（初值 500 筆）時，暫停該玩家的重演、只記錄（`E716`），並觸發 SRV-11 第 4 章「重演佇列積壓」告警；已擁有的分片降為 `mirror`，等下一次檢查點重建。
6. **客戶端不等**：`ackSeq` 照常前進（SRV-01 第 4.1 節）；重演結果不一致時由之後的回應帶 `delta`。

---

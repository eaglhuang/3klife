# 命令上傳與伺服器重演同步協定規格書（SRV-01，分片索引） — 6–11 種子批次與時間／內容下行／遷移／錯誤碼／待決題／實作卡

> 這是 `命令上傳與伺服器重演同步協定規格書.md` 的「6–11 種子批次與時間／內容下行／遷移／錯誤碼／待決題／實作卡」分片。完整索引見 `docs/遊戲規格文件/系統規格書/命令上傳與伺服器重演同步協定規格書.md`。

## 6. 種子批次與時間

- 種子批次：沿用 `rng.issueSeed`（`shared/api/ApiCommands.ts`），端點 `POST /api/v1/rng/seeds`（SRV-06 第 5.4 節）。上線時一次預領一批（預設 50 個）存本機，離線依序使用。用完後改本機種子，那批命令上傳時伺服器改用更嚴的上限（SRV-02 第 4 章）。
- 伺服器時間：每次連線回應帶 `serverTime`，客戶端記下時間差，離線期間以單調時鐘推算。上線時任何時間類產出（掛機、趕路、日報代勞）的可得量不超過「伺服器時間差 × 每小時上限」。
- 這補上兩處規格缺口：現有防回撥規格（doc_spec_0469）只防時鐘往回調，沒有防往前調；趕路規格明寫「離線不校正」，須改為上線時夾制。
- 送出時機：每累積一批命令、App 回到前景、進入背景前（Cocos 的 `game.on(Game.EVENT_HIDE)`，相當於 Unity 的 `OnApplicationPause`）。iOS 背景傳輸與 Android WorkManager 需原生橋接，留到 Phase 2。

### 6.1 種子使用規則（Grok M1）

預發種子若可以任意挑選，改包過的客戶端就能先試算再挑好結果。規則：

1. **依序消耗**：每個預發種子批次內的 `index` 必須從 0 開始連號使用；伺服器檢查不跳號、不重用。跳號、重用或用途不符的命令回 `E710` 並寫 `anomaly_log`。
2. **綁命令類型**：種子批次領取時指定用途（`battle`、`train`、`explore`…），不同用途各自一批，不能拿培育的種子去打仗。
3. **放棄也要記**：玩家開始一次擲骰後中途離開（例如培育擲骰後退出不存檔），客戶端仍要寫一筆 `*.abandon` 命令，消耗掉那個 index。
4. **本機種子不可自選**：預發種子用完後，本機種子由「該批最後一個預發種子＋`seq`」以固定雜湊推導（`deriveLocalSeed(lastIssuedSeed, seq)`），伺服器可以重算驗證；客戶端不得自行產生亂數當種子。
   - 推導：SHA-256(`3klife.localSeed.v1|<lastIssuedSeed>|<seq>`) 取前 4 位元組（大端序）成 uint32；實作在 `assets/scripts/shared/api/LocalSeed.ts`，客戶端與伺服器共用（PROG-2-12472）。
   - 伺服器檢查：命令的 `seedRef` 帶 `batchId` 時以該批為準（找不到該批記 `unknown_batch`），沒帶時以最新一批為準。還沒領過、該批還沒用完、或重算不符，寫 `E710` 異常，該命令不進重演。用途比對待命令→用途對照（SRV-14 seedPurpose）。
   - 客戶端：`core/api/seed/SeedPool` 依序取預發種子，用完改本機推導；命令真的產生命令紀錄才前進，命令失敗不跳號（PROG-2-12480）。
5. **高價值擲骰離線暫停**：會產出 A 級物品或稀有度以上獎勵的擲骰，預發種子用完後改為需要連線，不用本機種子。清單由企劃在配表標記（`requiresIssuedSeed: true`）。

---

## 7. 內容下行

| 內容包 | 來源 | 存放 | 版本機制 |
|---|---|---|---|
| 靜態配置 | 營運發布 | R2／CDN | 沿用 `core/storage/CloudSyncGuard.ts` 的 MD5 清單比對（doc_spec_0662） |
| 台詞包 | SRV-04 全球台詞庫 | R2／KV | 同上，只下載有變的部分 |
| 諸侯策略包 | SRV-00 第 10 章 | R2 | 同上 |
| 對手快照池 | 真實玩家凍結陣容（SRV-03 第 5 章） | R2 | 同上 |

- 客戶端在請求的 `have` 帶目前版本，伺服器只回差異的位址；下載走 CDN，不算 Worker 請求。
- 用到某一版內容包的命令必須在 `contentVer` 記下版本，伺服器重演用同一版。

---

## 8. 與既有端點的遷移

| 既有端點（doc_tech_0010） | 本協定 | 階段 |
|---|---|---|
| `POST /sync/delta` | 保留給舊客戶端；新客戶端改送 `POST /api/v1/commands` | 階段 1 起並行，階段 2 起 critical 路徑的 patch 一律拒絕（doc_spec_1182 5.12） |
| `POST /sync/full` | 只用於第一次搬家與備份還原；付費貨幣與購買紀錄欄位不得出現在可覆蓋的快照裡 | 階段 1 |
| `/sync/pull` | 改名 `save.pull`，回傳權威存檔與 saveRev | 階段 1 |
| `/sync/actions`（雜湊鏈） | 雜湊鏈保留作漏傳偵測，不再作真偽證明 | 階段 1 |

---

## 9. 錯誤碼（E700～E719；分段見 doc_spec_1182 5.3，2026-12-12 定案，由 PROG-2-11663 寫入 `shared/api/ApiErrors.ts`）

| 碼 | reason | 說明 |
|---|---|---|
| E700 | `REPLAY_MISMATCH` | 重演結果與 `localResultHash` 不一致，已以伺服器結果覆蓋 |
| E701 | `SEED_UNKNOWN` | `seedRef` 查不到對應批次 |
| E702 | `RATE_CLAMPED` | 產出超過每小時上限，已截斷 |
| E703 | `CONFIG_VERSION_EXPIRED` | 命令的 `configVer` 已超出伺服器保留範圍；與 E707 同樣**不重演**，只套每小時上限夾制，未超限的進度照收，客戶端提示一次（v0.2 起不再用最近版本重算） |
| E704 | `CONTENT_VERSION_UNKNOWN` | 命令用到的內容包版本不存在 |
| E705 | `TIME_SKEW` | 客戶端時間超出伺服器時間差允許範圍 |
| E706 | `ONLINE_ONLY` | 離線時呼叫 A 級命令（本機 adapter 回此碼並提示需要網路） |
| E707 | `RULE_VERSION_UNSUPPORTED` | 命令的 `ruleVer` 已超出伺服器保留範圍；不重演，改用每小時上限夾制（第 3.1 節） |
| E708 | `RULE_VERSION_AHEAD` | 命令的 `ruleVer` 比伺服器新；不確認，留在 outbox 下次再送（第 3.1 節） |
| E709 | `QUOTA_DEGRADED` | 免費額度用完，本次 B 級上傳不收（`ok:true`），客戶端保留 outbox 稍後再傳（SRV-02 第 9.1 節） |
| E710 | `SEED_ORDER_VIOLATION` | 預發種子跳號、重用或用途不符（第 6.1 節）；寫 `anomaly_log` |
| E711～E719 | 保留 | — |

---

## 10. 待決題

| 編號 | 題目 | 建議 |
|---|---|---|
| Q-SRV-10 | 伺服器保留多少配表版本？ | **已定案（2026-12-15，使用者與總PM）**：維持現值——配表保留最近 3 版或 30 天內發布的（取較寬），規則處理器保留 3 版（`RULE_VER_KEEP`）；程式 `server-cf/src/commands/ConfigVersions.ts` 的 `DEFAULT_CONFIG_RETENTION` 已相符（PROG-2-12345） |
| Q-SRV-11 | 「差異很大」讓玩家選存檔的門檻？ | 兩邊都有未確認命令且任一邊超過 7 天未同步 |
| Q-SRV-12 | 預領種子數量？ | 50；依實測離線時長調整 |

---

## 11. 實作卡切分（建議）

1. outbox 持久化與兩條佇列拆分（修正 doc_spec_1182 5.6 違規，可先於伺服器上線）。
2. `CommandRecord` 型別與 `configVer`／`seedRef` 記錄（放 `shared/api/`）。
3. `POST /api/v1/commands` 與 `PlayerAuthority` 重演迴圈。
4. 伺服器時間差與時間類產出夾制。
5. 內容下行 `have`／`content` 差異與 CDN 版本清單。

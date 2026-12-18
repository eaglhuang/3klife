# 命令上傳與伺服器重演同步協定規格書（SRV-01，分片索引） — 1–3 定位／兩條佇列／命令紀錄格式

> 這是 `命令上傳與伺服器重演同步協定規格書.md` 的「1–3 定位／兩條佇列／命令紀錄格式」分片。完整索引見 `docs/遊戲規格文件/系統規格書/命令上傳與伺服器重演同步協定規格書.md`。

<!-- doc_id: doc_spec_1609 -->
# 命令上傳與伺服器重演同步協定規格書（SRV-01）

> 版本：v0.4（2026-12-18，PROG-2-12490：分片；回寫第 6、6.1 節本機種子推導與檢查、`SeedRef` 本機種子帶 `batchId`）；v0.3（2026-12-16，PROG-2-12345：Q-SRV-10 定案、第 4.2 節確認 `rateCaps` 維持只記錄）；v0.2（2026-12-12，PROG-2-12010：依總PM 12/11 審查與 Grok 審 #3911 的 H1、H4、M1～M3 補第 4.1～4.3、5.1、6.1 節，E703 改為不重演）；v0.1（2026-12-11，PROG-2-11639）
> 上游：`docs/遊戲規格文件/系統規格書/雲端伺服器架構總綱規格書.md (doc_spec_1608)`（SRV-00）；`docs/遊戲規格文件/系統規格書/共用框架總綱規格書.md (doc_spec_1182)` 5.4 冪等、5.6 樂觀更新與待送佇列、5.7 存檔即 API；`docs/遊戲規格文件/系統規格書/同步API規格書.md (doc_tech_0010)`；`docs/遊戲規格文件/系統規格書/伺服端數值配表熱更新下發與客戶端版本比對快取規格書.md (doc_spec_0662)`；`docs/遊戲規格文件/系統規格書/抽卡伺服端同步記錄與離線防回撥校驗規格書.md (doc_spec_0469)`。
> 下游：SRV-02（裁決與異常紀錄）、SRV-03（排行戰鬥重演）。

---

## 1. 定位

同步的主體從「上傳存檔 patch」改為「上傳命令、伺服器重演」。快照只留作備份與第一次搬家用。命令比快照小，也比快照好驗證。

| 項目 | 現況（`server/src/sync.ts`、`core/systems/SyncManager.ts`） | 本協定 |
|---|---|---|
| 上傳內容 | 存檔 patch（白名單只擋欄位名） | 命令紀錄（名稱、參數、種子編號、配表版本、客戶端時間、冪等鍵） |
| 真偽依據 | 客戶端持有 HMAC 金鑰算的雜湊鏈 | 伺服器用同一份 `shared/` 規則重演 |
| 佇列 | 只在記憶體、超過 10 筆清空 | 持久化、不設上限、可合併壓縮 |
| 衝突 | 409 → merged → server-wins | 沿用流程，改以 baseRev 比對命令序列 |

---

## 2. 兩條佇列

| 佇列 | 內容 | 持久化 | 上限 | 可丟棄 |
|---|---|---|---|---|
| 命令 outbox | B 級命令紀錄（SRV-00 第 3 章） | 必須（原生：本機存檔同一個交易內寫入；Web：IndexedDB） | 不設上限；超過門檻時合併壓縮 | 一筆都不丟 |
| 遙測佇列 | 埋點、崩潰日誌、未知情境回報 | 建議 | 沿用埋點規格（200 筆）與崩潰日誌（50 筆） | 允許 |

- 命令寫入 outbox 與本機狀態變更必須在同一次存檔寫入完成，避免「狀態已改、命令沒記」。
- 合併壓縮只可合併同類、可交換順序的命令（例：同一貨幣的連續免費收入），並保留首尾種子編號與冪等鍵範圍；涉及亂數或順序相依的命令（戰鬥、抽取、培育擲骰）不得合併。

---

## 3. 命令紀錄格式

```ts
interface CommandRecord {
  seq: number;            // 本機遞增序號，從上次被伺服器確認的序號 +1
  name: string;           // IApiClient 命令名，例：'battle.settle'、'train.roll'
  args: unknown;          // 只含意圖；不得含價格、數量結果、獎勵內容（doc_spec_1182 5.5）
  idemKey: string;        // 沿用 5.4
  seedRef?: SeedRef;      // 用到亂數時必填
  configVer: string;      // 執行當下的配表版本（doc_spec_0662 的版本號）
  ruleVer: number;        // 執行當下的共用規則（程式）版本＝shared/api/RuleVersion.ts 的 RULE_VER（第 3.1 節）
  contentVer?: { dialogue?: string; strategy?: string; snapshotPool?: string }; // 用到內容包時必填
  clientTime: number;     // 客戶端單調時鐘推算的伺服器時間（第 6 章），只供參考
  localResultHash?: string; // 本機結果摘要，伺服器比對用；不作為真偽依據
}

type SeedRef =
  | { kind: 'issued'; batchId: string; index: number }   // 伺服器預發種子
  | { kind: 'local'; seed: number; batchId?: string };     // 預發種子用完後的本機種子；batchId＝推導所根據的預發批次（PROG-2-12480）
```

- 種子不下發原則（doc_spec_1182 5.11）只適用 A 級抽取。B 級命令使用的預發種子由伺服器產生、伺服器保存，下發給客戶端是為了離線重演一致；伺服器以 `batchId + index` 查回同一個種子。
- `configVer` 解決配表熱更新破壞重演的問題：doc_spec_0662 讓新戰鬥常數立刻生效，若伺服器用新常數重演離線那批戰鬥，結果會對不上。伺服器必須保留近期配表版本（建議至少最近 3 版或 30 天），用命令紀錄的版本重演。

### 3.1 規則版本 `ruleVer`（2026-12-12，PROG-2-11861）

`configVer` 管配表（資料），`ruleVer` 管命令處理器與規則程式。兩者分開：改常數只換 `configVer`，改程式才換 `ruleVer`。

1. **定義**：`ruleVer` 是整數，寫在 `assets/scripts/shared/api/RuleVersion.ts` 的 `RULE_VER`，只增不減。本機執行 B 級命令產生 `CommandRecord` 時一律蓋上當下的 `RULE_VER`。
2. **範圍**：伺服器重演會跑到的程式。第一階段＝`core/api/localserver/**` 與它 import 到的 `shared/**`（排除純型別與傳輸檔：`ApiProtocol`、`IApiClient`、`ServerProtocol`、`ApiErrors`、`RuleVersion`）。PROG-2-11664 隔離完 `cc` 依賴後，把命令處理器引用到的 `core/systems/**` 規則檔也納入。
3. **遞增規則**：改到範圍內的程式（註解與排版不算）就必須把 `RULE_VER` 加 1，並執行 `node tools_node/rule-ver-fingerprint.js --write` 更新 `tests/fixtures/rule-ver-lock.json`。契約測試 `tests/RuleVersionContract.test.ts` 比對指紋，忘了遞增即失敗。兩條 PR 同時遞增會在 lock 檔衝突，後合併的一方重算即可。
4. **伺服器保留**：伺服器保留最近 `RULE_VER_KEEP`＝3 版規則的命令處理器（與 Q-SRV-10 配表保留同值）。部署時把舊版處理器打包成獨立模組，依 `ruleVer` 選用。
5. **裁決**（`decideRuleVer`）：

| 命令的 `ruleVer` | 伺服器處理 | `adjusted.reason` |
|---|---|---|
| 在保留範圍內 | 用該版規則正常重演 | — |
| 比保留範圍舊（玩家很久沒連線）或非法值 | **不重演**；只套 SRV-02 第 4 章的每小時產出上限夾制，夾制後的結果寫入權威存檔；不用伺服器現版規則重算，也不整份覆蓋玩家資料 | `E707` |
| 比伺服器目前版本新（客戶端先更新、伺服器尚未部署） | 不確認、不夾制；`ackSeq` 停在前一筆，命令留在客戶端 outbox，下次再送 | `E708` |

6. **不覆蓋原則**：`E707` 只截斷超出上限的產出，玩家未超限的進度照收；不因版本不相容而回滾或清除整批。

---

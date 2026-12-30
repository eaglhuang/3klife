# 命令上傳與伺服器重演同步協定規格書（SRV-01，分片索引） — 4–5 批次上傳與裁決／衝突處理

> 這是 `命令上傳與伺服器重演同步協定規格書.md` 的「4–5 批次上傳與裁決／衝突處理」分片。完整索引見 `docs/遊戲規格文件/系統規格書/命令上傳與伺服器重演同步協定規格書.md`。

## 4. 批次上傳與裁決

請求（沿用 doc_spec_1182 5.3 封包外層 `v／reqId`）：

```json
{ "v": 1, "reqId": "…", "baseRev": 128, "fromSeq": 341,
  "commands": [ /* CommandRecord[] */ ],
  "have": { "config": "c-2026-12-10", "dialogue": "d-0412", "strategy": "s-0007", "snapshotPool": "p-0221" } }
```

伺服器（`PlayerAuthority`）處理：

1. `baseRev` 不等於伺服器 saveRev → 回 `E102 REV_CONFLICT`，附伺服器最新 saveRev 與存檔摘要。
2. 逐筆用 `shared/` 規則、`seedRef` 對應的種子、`configVer` 對應的配表重演，並套 SRV-02 第 4 章的上限檢查。
3. 全部通過 → 推進 saveRev，回傳權威結果。部分通過 → 通過的寫入，截斷或拒絕的寫異常紀錄，回 `E106 BATCH_PARTIAL_REJECT`。
4. 回應一起帶回內容包差異（第 7 章），上下行合併成一次往返。

回應：

```json
{ "v": 1, "reqId": "…", "ok": true, "saveRev": 131, "ackSeq": 352,
  "delta": { /* 權威結果，客戶端用它覆蓋本機 */ },
  "adjusted": [ { "seq": 347, "reason": "E702", "clamped": { "gold": 1200 } } ],
  "serverTime": 1765440000000,
  "seeds": { "batchId": "b-77", "count": 50 },
  "content": { "dialogue": { "to": "d-0415", "url": "…" } } }
```

客戶端收到後：以 `delta` 覆蓋本機（伺服器結果優先），刪除 `ackSeq` 以前的 outbox 紀錄，`adjusted` 內有被截斷的命令時顯示一次溫和提示，不中斷遊玩。

### 4.1 三種裁決深度與里程碑（Grok H4、總PM 審查第 1、5、6 點）

免費版 Worker 單次請求 CPU 上限 10 毫秒，逐場重演一般戰鬥與培育一定超出。所以裁決分三種深度，依里程碑逐步打開：

| 深度 | 做什麼 | 適用 | 上線里程碑 |
|---|---|---|---|
| 記錄 | 驗 `idemKey`、`seq` 連號、`ruleVer`、`configVer`，寫 `command_log`；不改玩家資料 | 全部 B 級命令 | M2 |
| 上限檢查 | 只做加減法：把命令宣稱的產出累加進 `rate_window`，超過每小時上限就截斷（SRV-02 第 4 章） | 全部 B 級命令 | M2（先只記錄不截斷，見第 4.2 節） |
| 重演 | 用 `shared/` 規則、種子、配表重跑，比對結果 | 會進全球榜或會換成 A 級物品的命令；其餘 B 級命令依抽樣比例重演 | M3 |

- **抽樣比例**：初值每位玩家每 50 筆 B 級命令重演 1 筆（`server.replaySampleRate = 0.02`），被抽中的命令在批次內隨機選，客戶端無法預知。重演不一致時，該玩家之後 24 小時改為全量重演並寫 `anomaly_log`。
- **免費版限制**：實測一場戰鬥重演中位數 14ms、一筆培育命令 0.43ms（SRV-08 第 6.5 節）。Workers 免費版每次請求只有 10ms CPU，所以免費版只抽樣重演培育類命令，戰鬥重演等升 Workers Paid 後才開（M3）。
- **全量重演**只給排行模式（SRV-03 第 3.2 節），排行戰鬥走 DO 內的重演佇列，不在上傳請求內同步完成。
- **CPU 分段**：一次請求內的重演總 CPU 估算超過 `server.replayCpuBudgetMs`（初值 6 毫秒，留 4 毫秒給其他工作）就停下，剩下的命令保留在 `command_log` 狀態 `pending_replay`，由 DO alarm 下一輪接著跑。每筆命令的 CPU 估算值見 SRV-08 第 6.5 節。
- 客戶端不會因為伺服器還沒重演完而被擋：`ackSeq` 照常前進，事後重演不一致才用下一次回應的 `delta` 覆蓋。

### 4.2 先記錄、後強制（總PM 審查第 5 點）

`E700`、`E702`、`E707` 與抽樣重演的不一致，M2 上線頭幾週只寫 `anomaly_log` 與告警，不截斷、不覆蓋。用 `server.enforce`（`'log' | 'clamp'`，初值 `'log'`）切換。收集至少 2 週真實資料、定出 `server.rateCaps` 後，再由企劃與使用者確認改成 `'clamp'`。

> 2026-12-15 裁定（使用者與總PM，PROG-2-12345）：`server.rateCaps`（每小時產出上限）**維持只記錄、不截斷**。程式現況相符：`server-cf/src/commands/BatchJudge.ts` 的 `DEFAULT_COMMAND_POLICY.enforce` 為 `'log'`，超過上限只寫異常、`allowed` 照原值放行。

### 4.3 部分拒絕後的連鎖（Grok M2）

批次中第一筆被拒絕或截斷的命令之後，後面命令的前提已經變了，逐筆比對雜湊必然全部不一致。規則：

1. 伺服器在第一筆被拒或截斷處記下 `breakSeq`，之後的命令照樣在**修正後的狀態**上重演或做上限檢查，但不再逐筆比對 `localResultHash`，也不逐筆寫 `anomaly_log`。
2. 整批只寫一筆 `anomaly_log`（類型 `batch_diverged`，附 `breakSeq` 與受影響筆數）。
3. 回應的 `adjusted` 只列第一筆與一個摘要列 `{ "fromSeq": breakSeq, "reason": "E106", "count": N }`，客戶端只提示一次。

---

## 5. 衝突處理

| 情境 | 處理 |
|---|---|
| `E102`（另一台裝置先上傳） | 拉最新存檔，把還沒被確認的命令重新套上再送一次（沿用現有 merged 流程） |
| 重套後仍失敗 | 走 server-wins，提示玩家本機的部分進度以雲端為準 |
| 兩台裝置都離線很久、差異很大（門檻待定，Q-SRV-11） | 顯示「選擇要保留的存檔」，列出兩邊進度摘要；A 級資料永遠以伺服器為準，不受這個選擇影響 |
| 重送同一批 | 冪等鍵命中回原結果（`E101`，`ok:true`） |

### 5.1 A 級命令不推進 `saveRev`（Grok M3）

A 級命令（購買、正式轉蛋、付費貨幣增減）改用獨立的版本號 `aRev`，存在 DO 的 `meta` 表，**不推進** B 級的 `saveRev`。理由：玩家在手機 A 買了東西，平板 B 離線遊玩的那批 B 級命令上傳時，`baseRev` 不應因此對不上而回 `E102`。

- 回應同時帶 `saveRev` 與 `aRev`；客戶端各自記錄。
- `save.pull` 回傳的快照把 A 級欄位與 B 級欄位分開，A 級欄位永遠以伺服器為準直接覆蓋，不參與合併。
- B 級命令若讀到 A 級餘額（例如用寶石加速），以伺服器重演當下的 A 級餘額為準；不足時該筆回 `E301` 並列入 `adjusted`。

---

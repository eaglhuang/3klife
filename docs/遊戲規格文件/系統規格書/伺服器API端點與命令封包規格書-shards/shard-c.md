# 伺服器 API 端點與命令封包規格書（SRV-06，分片索引） — 6–10 內部介面／錯誤碼／RemoteApiAdapter／契約測試／待決題

> 這是 `伺服器API端點與命令封包規格書.md` 的「6–10 內部介面／錯誤碼／RemoteApiAdapter／契約測試／待決題」分片。完整索引見 `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書.md`。

## 6. 內部介面（不對外）

| 呼叫 | 方式 | 說明 |
|---|---|---|
| Worker → `PlayerAuthority` | DO RPC（`env.PLAYER_AUTHORITY.get(idFromName(sub))` 後呼叫方法） | 方法：`cmd(req)`、`query(req)`、`commands(batch)`、`savePull()`、`saveFull(snapshot)`、`issueSeeds(n)`、`grant(order)`、`rankBegin()`、`rankSubmit()`、`dialogueQuota()` |
| Worker → NPC Brain（Render） | HTTPS，`Authorization: Bearer <NPC_BRAIN_TOKEN>` | 只在台詞 miss 且未超預算時；NPC Brain 端拿掉 `Origin` 放行，改驗此權杖 |
| Cron → Worker | `scheduled()` 處理器 | 綠界對帳、Voided Purchases、配表版本清理、D1 備份 |

---

## 7. 錯誤碼（帳號與憑證，E790～E799；2026-12-12 定案）

| 碼 | reason | HTTP | 說明 |
|---|---|---|---|
| E790 | `AUTH_TOKEN_EXPIRED` | 401 | 存取權杖過期；客戶端用更新權杖換新後重送 |
| E791 | `AUTH_TOKEN_INVALID` | 401 | 權杖格式錯、簽章不符、金鑰版本已作廢 |
| E792 | `AUTH_REFRESH_REVOKED` | 401 | 更新權杖已作廢或被重複使用；需重新訪客登入，伺服器寫異常紀錄 |
| E793 | `AUTH_LINK_CONFLICT` | 200 | 要綁定的 Google／Apple 帳號已屬於另一位玩家 |
| E794 | `AUTH_DEVICE_LIMIT` | 200 | 同一帳號綁定裝置數超過上限 |
| E795 | `AUTH_LINK_REQUIRED` | 200 | 未綁定帳號呼叫 A 級命令、付費入口或全球排行（第 5.1.1 節）；客戶端導向綁定頁 |
| E796 | `ACCOUNT_DELETION_PENDING` | 200 | 帳號在刪除冷靜期；登入成功但提示可取消（SRV-12 第 4 章） |
| E797 | `ACCOUNT_DELETED` | 401 | 帳號已刪除；客戶端清除本機存檔與 outbox |
| E798 | `AUTH_CHALLENGE_FAILED` | 200 | Web 新訪客沒帶 Turnstile token 或驗證沒通過（第 5.1.1 節第 8 點）；可重試，前端重跑 widget 拿新 token 再送（2026-12-15 新增，PROG-2-12345） |
| E799 | 保留 | — | — |

其他端點的碼見 SRV-01 第 9 章（E700～E719）、SRV-02 第 8 章（E720～E749）、SRV-03 第 5 章（E750～E769）、SRV-04 第 9 章（E770～E789）。

---

## 8. `RemoteApiAdapter` 行為

| 情況 | 行為 |
|---|---|
| 收到 `E790` | 自動呼叫 `auth/refresh`，成功後用同一個 `idemKey` 重送原請求一次 |
| 收到 `E798` | 只會出現在 Web 的 `auth/guest`：重跑 Turnstile widget 取得新 token 後重送一次；仍失敗就提示玩家重新整理，B 級照常本機玩 |
| 收到 `E792` 或更新失敗 | 清掉權杖，重新 `auth/guest`；仍失敗就把 A 級功能標為暫停，B 級照常本機玩 |
| 網路錯誤、5xx、`E008`、`E104` | A 級：同 `idemKey` 重送（第 2 章逾時規則），仍失敗回 `retryable:true` 的 `ApiFail`；B 級：留在 outbox，下次再送 |
| `E005` | 提示前往商店更新；B 級照常本機玩，命令留在 outbox |
| 回應的 `saveRev` 比本機舊 | 不覆蓋本機（舊回應晚到），只記錄 |

---

## 9. 契約測試

- `LocalApiAdapter` 與 `RemoteApiAdapter` 跑同一份測試（doc_spec_1182 5.8），放 `tests/contract/`。
- 遠端那一份在 CI 用 `wrangler dev` 的本機模擬環境（Miniflare）跑，不打正式環境。
- 每個端點至少驗：成功、冪等重送、JWT 過期、權威欄位被拒（`E103`）、限流。

---

## 10. 待決題

| 編號 | 題目 | 建議 |
|---|---|---|
| Q-SRV-60 | 存取權杖與更新權杖有效期 | 15 分鐘、30 天；更新權杖每次換發即輪替 |
| Q-SRV-61 | 命令批次每批上限 | 200 筆；上線後依重演 CPU 實測調整 |
| Q-SRV-62 | 一個帳號可同時綁幾台裝置 | 3 台；超過回 `E794`，玩家可在設定頁移除舊裝置 |

# 伺服器 API 端點與命令封包規格書（SRV-06，分片索引） — 1–4 定位／共通規則／端點總表／命令分級

> 這是 `伺服器API端點與命令封包規格書.md` 的「1–4 定位／共通規則／端點總表／命令分級」分片。完整索引見 `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書.md`。

<!-- doc_id: doc_spec_1614 -->
# 伺服器 API 端點與命令封包規格書（SRV-06）

> 版本：v0.5（2026-12-18，PROG-2-12491：分片；回寫第 5.4 節 `purpose`、`usedUpto`、同用途回同一批）；v0.4（2026-12-16，PROG-2-12345：`GuestAuthRequest` 加 `turnstileToken`、新增 `E798`，Web 新訪客人機驗證預設關閉）；v0.3（2026-12-12，PROG-2-11666：更新權杖重複使用改為作廢整個帳號的權杖；新增 `LinkRequest` 型別）；v0.2（2026-12-12，PROG-2-12010：加帳號刪除與匯出端點、E796／E797）；v0.1（2026-12-11，PROG-2-11660）
> 狀態：實作層規格，可直接開工；錯誤碼分段已定案（2026-12-12，使用者本人，PROG-2-11694）。
> 上游：`docs/遊戲規格文件/系統規格書/雲端伺服器架構總綱規格書.md (doc_spec_1608)`（SRV-00）；`docs/遊戲規格文件/系統規格書/命令上傳與伺服器重演同步協定規格書.md (doc_spec_1609)`（SRV-01）；`docs/遊戲規格文件/系統規格書/伺服器權威防作弊與收據驗證規格書.md (doc_spec_1610)`（SRV-02）；`docs/遊戲規格文件/系統規格書/戰鬥決定性重演與雙排行榜規格書.md (doc_spec_1611)`（SRV-03）；`docs/遊戲規格文件/系統規格書/NPC台詞中台全球快取鍵與配額規格書.md (doc_spec_1612)`（SRV-04）；`docs/遊戲規格文件/系統規格書/共用框架總綱規格書.md (doc_spec_1182)` 5.3 封包、5.4 冪等。
> 程式依據：`assets/scripts/shared/api/ApiProtocol.ts`（封包型別）、`ApiCommands.ts`（命令登錄表）、`ApiErrors.ts`（錯誤碼）、`IApiClient.ts`（介面）。
> 下游：SRV-07 資料表（doc_spec_1615）、SRV-09 模組拆分（doc_spec_1617）。

---

## 1. 定位

本書把 SRV-00～04 提到的每一個網路互動定成具體端點、請求與回應型別、HTTP 狀態與錯誤碼。原則只有一條：**封包外層沿用 `ApiProtocol.ts`，伺服器不另發明一套。** `RemoteApiAdapter` 把 `IApiClient.cmd()` 包成 HTTP 送出，收到的 JSON 就是 `ApiResult`，玩法程式看不出差別。

Unity 對照：`ApiRequest`／`ApiResult` 就像 Unity 專案裡共用的 Request／Response DTO 組件（例如 PlayFab 的 `ExecuteCloudScriptRequest`）；本機 adapter 是直接呼叫，遠端 adapter 只是多一層 `UnityWebRequest`。

---

## 2. 共通規則

| 項目 | 規定 |
|---|---|
| 網址 | 正式：`https://api.<網域>/api/v1/...`；開發與測試：`https://3klife-api-staging.<帳號>.workers.dev/api/v1/...`（網域見 SRV-08 Q-SRV-80） |
| 傳輸 | 只收 HTTPS（doc_spec_0683）；`Content-Type: application/json; charset=utf-8` |
| 身分 | `Authorization: Bearer <accessToken>`；除第 3 章標「免 JWT」的端點外一律必填 |
| 客戶端資訊 | `X-Client-Version`（App 版本）、`X-Platform`（`web`／`android`／`ios`）、`X-Config-Ver`（目前配表版本） |
| 封包版本 | 請求 `v` 必填；低於伺服器最低支援版本回 `E005 SCHEMA_TOO_OLD`（沿用） |
| 冪等 | 會改狀態的請求必帶 `idemKey`（doc_spec_1182 5.4）；重送命中回原結果並帶 `replayed:true`、`errorCode:'E101'` |
| 大小 | 單一請求上限 5 MB，超過回 `E007`（沿用 doc_spec_0656） |
| 限流 | 每位玩家每分鐘上限沿用 `E008`；購買、領獎等高價值命令另設每秒上限（數值放營運配表 `server.rateLimits`）；冷卻、退避與錯開規則見 `docs/遊戲規格文件/系統規格書/雲端伺服器抗轟炸與連續請求防護規格書.md (doc_spec_1618)`（SRV-10） |
| 時間 | 每個回應都帶 `serverTime`（毫秒）；客戶端以它校正時間差（SRV-01 第 6 章） |
| 逾時 | 客戶端單次請求逾時 10 秒；A 級命令逾時後以同一個 `idemKey` 重送，最多 3 次，間隔 1、2、4 秒 |

### 2.1 HTTP 狀態與 `ApiResult` 的關係

業務結果一律放在 JSON 本體，HTTP 狀態只表示傳輸層。這樣 `RemoteApiAdapter` 只要解 JSON，就能得到和本機 adapter 一樣的 `ApiResult`。

| HTTP | 何時 | 本體 |
|---|---|---|
| 200 | 請求有被伺服器處理（成功或業務失敗都算） | `ApiOk` 或 `ApiFail` |
| 400 | JSON 解析失敗、`v` 缺漏 | `ApiFail`，`E001` |
| 401 | 權杖缺漏、過期、無效 | `ApiFail`，`E790`／`E791` |
| 413 | 超過 5 MB | `ApiFail`，`E007` |
| 429 | 超過限流或全域忙碌 | `ApiFail`，`E008`，附 `Retry-After` 標頭與 `detail`（SRV-10 第 4.1 節） |
| 503 | 維護中 | `ApiFail`，`E104` |
| 5xx（其他） | 伺服器未預期錯誤 | 不保證有本體；客戶端視為可重試 |

---

## 3. 端點總表

| 方法與路徑 | 用途 | JWT | 對應命令或規格 | 階段 |
|---|---|---|---|---|
| `GET /healthz` | 健康檢查 | 免 | — | 1 |
| `POST /api/v1/auth/guest` | 訪客帳號換權杖 | 免 | SRV-00 第 5 章 | 1 |
| `POST /api/v1/auth/refresh` | 用更新權杖換新存取權杖 | 免（帶更新權杖） | 同上 | 1 |
| `POST /api/v1/auth/link` | 綁定 Google／Apple 帳號、Web 電子信箱或第三方登入 | 必 | 同上；第 5.1.1 節 | 1（Google、Web）／2（Apple） |
| `POST /api/v1/cmd` | 單一命令（A 級，或 `remote` 模式下全部命令） | 必 | `IApiClient.cmd` | 1 |
| `POST /api/v1/query` | 唯讀查詢 | 必 | `IApiClient.query` | 1 |
| `POST /api/v1/commands` | B 級命令批次上傳與重演 | 必 | SRV-01 第 4 章 | 1 |
| `POST /api/v1/save/pull` | 拉權威存檔與 saveRev | 必 | `save.pull` | 1 |
| `POST /api/v1/save/full` | 第一次搬家、備份還原 | 必 | `save.full`；A 級欄位不得出現（SRV-02 第 2 章） | 1 |
| `GET /api/v1/events?since=<rev>` | 補拉推送事件 | 必 | doc_spec_1182 5.6 | 1 |
| `POST /api/v1/rng/seeds` | 預領 B 級種子批次 | 必 | `rng.issueSeed`、SRV-01 第 6 章 | 1 |
| `POST /api/v1/content/manifest` | 內容包版本比對 | 必 | SRV-01 第 7 章 | 1 |
| `POST /api/v1/shop/order` | Web 建立付款訂單 | 必 | SRV-02 第 7 章 | 1 |
| `POST /pay/ecpay/return` | 綠界付款結果回呼 | 免（驗 `CheckMacValue`） | SRV-02 第 7 章 | 1 |
| `POST /api/v1/iap/google/verify` | Google Play 收據驗證與發貨 | 必 | SRV-02 第 6 章 | 1 |
| `POST /api/v1/iap/apple/verify` | App Store 交易驗證與發貨 | 必 | 同上 | 2 |
| `POST /pay/apple/notify` | App Store Server Notifications V2 | 免（驗 JWS） | 同上 | 2 |
| `POST /api/v1/rank/begin` | 開排行戰，領一次性種子與 `battleId` | 必 | SRV-03 第 3.2 節 | 3 |
| `POST /api/v1/rank/submit` | 交排行戰輸入紀錄 | 必 | 同上 | 3 |
| `GET /api/v1/rank/board?season=&board=&from=&size=` | 讀排行榜 | 必 | 同上 | 3 |
| `POST /api/v1/dialogue/lookup` | 依完整快取鍵取台詞 | 必 | SRV-04 第 5 章 | 1 |
| `POST /api/v1/dialogue/report` | 回報本機沒有的情境 | 必 | 同上 | 1 |
| `POST /api/v1/account/delete` | 申請刪除帳號（7 天冷靜期）；冷靜期內再送 `{cancel:true}` 取消 | 必（已綁定者需重新登入） | SRV-12 第 4 章 | 1 |
| `POST /api/v1/account/export` | 申請匯出玩家資料，回一次性下載連結 | 必 | SRV-12 第 5 章 | 2 |

階段：1＝第一批上線（Worker、PlayerAuthority、錢包、存檔、命令上傳、Web 與 Google 金流、台詞閘道）；2＝帳號綁定與 iOS；3＝全球排行。對應 SRV-00 第 8 章實作順序。

`/pay/*` 與 `/healthz` 不在 `/api/v1` 底下，因為它們不是客戶端呼叫，不走 JWT 與封包外層。

---

## 4. 命令分級對照（決定走哪個端點）

`HybridApiClient`（SRV-09 第 3 章）依下表分流；表外的新命令預設 B 級，A 級須在 `ApiCommands.ts` 登錄時標記。

| 命令家族 | 級別 | 端點 | 說明 |
|---|---|---|---|
| `wallet.*`，幣別 `gems` | A | `/cmd` | 付費貨幣；本機不樂觀加值 |
| `wallet.*`，其他幣別（`gold`、`silver`、`tickets` 等） | B | 本機回應 → `/commands` | 免費貨幣；伺服器重演與每小時上限 |
| `reward.roll`（正式轉蛋池）、`reward.pity`、`reward.pity.redeem` | A | `/cmd` | 種子與保底只在伺服器 |
| `reward.roll`（`LOCAL_GACHA_PULL` 本機抽）、`reward.claim`、`reward.pools` | C／B | 本機 | 本機抽不同步；領獎為 B |
| `shop.buy`、`shop.quote`（付費商城貨架） | A | `/cmd` | 限購計數在伺服器 |
| `shop.*`（一般商店）、`market.*` | B | 本機 → `/commands` | — |
| `item.*`、`skill.*`、`task.*`、`story.*`、`occupancy.*`、`collection.*`、`family.*`、`grain.grant` | B | 本機 → `/commands` | — |
| `save.pull`、`save.full` | 特殊 | `/save/pull`、`/save/full` | — |
| `save.commit`、`save.write`、`save.load`、`save.read`、`save.rev` | C | 本機 | 本機存檔；雲端只收命令 |
| `rng.issueSeed` | 特殊 | `/rng/seeds` | — |
| `debug.*` | 不上線 | — | 正式環境的 Worker 一律回 `E107 DEBUG_UNAVAILABLE` |

離線時呼叫 A 級命令：`HybridApiClient` 直接回 `E706 ONLINE_ONLY`，不排進 outbox。

---

<!-- doc_id: doc_spec_1614 -->
# 伺服器 API 端點與命令封包規格書（SRV-06）

> 版本：v0.4（2026-12-16，PROG-2-12345：`GuestAuthRequest` 加 `turnstileToken`、新增 `E798`，Web 新訪客人機驗證預設關閉）；v0.3（2026-12-12，PROG-2-11666：更新權杖重複使用改為作廢整個帳號的權杖；新增 `LinkRequest` 型別）；v0.2（2026-12-12，PROG-2-12010：加帳號刪除與匯出端點、E796／E797）；v0.1（2026-12-11，PROG-2-11660）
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

## 5. 資料結構

型別放 `assets/scripts/shared/api/ServerProtocol.ts`（新檔，零依賴，不 import `cc`；伺服器與客戶端共用）。`CommandRecord`（含 2026-12-12 新增的 `ruleVer`，PROG-2-11861）、`SeedRef` 沿用 SRV-01 第 3 章，不重複定義。

### 5.1 帳號

```ts
export interface GuestAuthRequest {
  v: number;
  deviceId: string;      // 安裝時產生的隨機 UUID，存本機；不是硬體序號
  platform: 'web' | 'android' | 'ios';
  clientVersion: string;
  turnstileToken?: string; // Web 新訪客的 Turnstile token；伺服器開啟 TURNSTILE_ENABLED 時必填（第 5.1.1 節第 8 點）
}

export interface TokenPair {
  playerId: string;      // 也是 PlayerAuthority 的 DO 名稱
  accessToken: string;   // JWT，有效 15 分鐘（Q-SRV-60）
  accessExpiresAt: number;
  refreshToken: string;  // 不透明隨機字串，有效 30 天，每次換發就作廢舊的（輪替）
  refreshExpiresAt: number;
  serverTime: number;
}

export interface RefreshRequest { v: number; refreshToken: string; deviceId: string; }

/** JWT payload（HS256，金鑰只在 Worker secret） */
export interface AccessClaims {
  sub: string;   // playerId
  did: string;   // deviceId
  iat: number;
  exp: number;
  kv: number;    // 金鑰版本，換金鑰時用
  lnk: 0 | 1;    // 是否已綁定帳號（第 5.1.1 節）；未綁定不可呼叫 A 級命令、付費與全球排行
}
```

- 同一個 `deviceId` 第二次呼叫 `auth/guest` 回原帳號（不開新帳號）；換裝置要靠第二階段的帳號綁定。
- 更新權杖只存雜湊（SRV-07 `refresh_tokens`）；被盜用偵測：已作廢的更新權杖被再次使用時，回 `E792`，作廢該帳號所有裝置的更新權杖並寫異常紀錄（與 SRV-13 TC-SRV-AUTH-04 一致；2026-12-12 PROG-2-11666 由「該裝置」改為「該帳號」，被盜時不留任何一條可續用的權杖）。

### 5.1.1 帳號綁定與付費門檻（2026-12-12，PROG-2-11862）

依總PM 12/11 審查第 3 點與 Grok 審查 M4：

1. **已綁定**：`accounts` 的 `google_sub`、`apple_sub`、`web_sub` 任一有值（SRV-07 第 3.1 節）。原生 App 綁 Google（Android）或 Apple（iOS）；Web 綁電子信箱或第三方登入。
2. **未綁定訪客只能玩非 A 級內容**。下列一律先檢查綁定，未綁定回 `E795 AUTH_LINK_REQUIRED`（HTTP 200，業務失敗，第 2.1 節），不進 `PlayerAuthority`：
   - 所有 A 級命令（第 4 章：`gems`、正式轉蛋與保底、付費商城）；
   - 所有付費入口：`/api/v1/shop/order`、`/api/v1/iap/google/verify`、`/api/v1/iap/apple/verify`；
   - 全球排行：`/api/v1/rank/begin`、`/api/v1/rank/submit`（讀榜 `rank/board` 不限）。
   - 判斷由共用函式 `checkLinkRequired`（`assets/scripts/shared/api/AccountLinkPolicy.ts`）提供，Worker 與客戶端同一份；客戶端據此在玩家點付費入口前先導向綁定頁，不送出會被拒的請求。
3. **權杖帶綁定狀態**：`AccessClaims` 加 `lnk: 0 | 1`。Worker 只看權杖就能擋，不必每次查 D1；`auth/link` 成功後回傳新的 `TokenPair`（`lnk:1`），舊存取權杖最多 15 分鐘後自然失效。
4. **`auth/link` 提前到第 1 階段**：付費（Web 綠界、Google Play）在第 1 階段，付費又必須先綁定，所以 Google 與 Web 綁定跟著進第 1 階段；Apple 維持第 2 階段（iOS 本來就在第 2 階段）。
5. **訪客註冊依 IP 限流**：`auth/guest` 屬 SRV-10 的 `auth` 等級——WAF 對 `/api/v1/auth/` 每 IP 10 秒 20 次、Worker 第 2 層以 IP 為鍵每 60 秒 10 次，超過回 `E008` 並套冷卻（SRV-10 第 3、4、7 章）。同一 `deviceId` 回原帳號不算新註冊，但仍計入次數。
6. **Web 更新權杖改存 HttpOnly cookie**：Web 平台的 `auth/guest`、`auth/refresh`、`auth/link` 以 `Set-Cookie: rt=<refreshToken>; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth/` 下發，回應本體的 `refreshToken` 為空字串；Web 客戶端不得把更新權杖寫進 IndexedDB、localStorage 或存檔。存取權杖只放記憶體。原生 App 的更新權杖放系統安全儲存區（Android Keystore／iOS Keychain）。存放位置由 `refreshTokenStorageFor(platform)` 決定。
7. **Web 付費入口**：綠界遊戲點數未定案（Q-SRV-20）前 Web 不開任何付費入口；本節只定門檻，不新增入口。
8. **Web 新訪客人機驗證（Q-SRV-101，2026-12-15 定案，PROG-2-12345）**：`TURNSTILE_ENABLED` 開啟時，`platform:'web'` 且 deviceId 是新裝置的 `auth/guest` 必須帶 `turnstileToken`，Worker 呼叫 Cloudflare siteverify 驗證；沒帶或沒通過回 `E798`，siteverify 連不上回 `E104`，兩者都不建立帳號。既有裝置與 android／ios 不驗。開關預設關閉；細節見 SRV-10 第 7 章。

### 5.2 單一命令與查詢

- `POST /api/v1/cmd` 本體＝`ApiRequest`（`ApiProtocol.ts`），回應＝`ApiResult`。
- `POST /api/v1/query` 本體＝`ApiRequest`（`idemKey` 可省略），回應＝`ApiResult`。
- Worker 只做驗 JWT、限流、轉發；命令本身由該玩家的 `PlayerAuthority` 執行（SRV-09 第 2 章）。

### 5.3 命令批次

沿用 SRV-01 第 4 章的請求與回應。補三個欄位定義：

```ts
export interface CommandBatchRequest {
  v: number;
  reqId: string;
  baseRev: number;
  fromSeq: number;
  commands: CommandRecord[];          // 每批最多 200 筆（Q-SRV-61）
  have: ContentVersions;
}

export interface CommandBatchResponse {
  v: number;
  reqId: string;
  ok: boolean;
  saveRev: number;
  ackSeq: number;                     // 伺服器已確認到哪一筆
  delta: ApiDeltaOp[];                // 權威結果，客戶端用它覆蓋本機
  adjusted: Array<{ seq: number; reason: string; clamped?: Record<string, number> }>;
  serverTime: number;
  seeds?: { batchId: string; count: number };
  content?: Partial<Record<keyof ContentVersions, { to: string; url: string }>>;
  errorCode?: string;                 // 整批失敗時，例：E102
}

export interface ContentVersions { config: string; dialogue?: string; strategy?: string; snapshotPool?: string; }
```

- 每批上限 200 筆，是為了讓單次重演留在 Worker CPU 時間內；客戶端 outbox 超過就分多批送。
- 一批之內依 `seq` 順序執行；遇到第一筆被拒的命令，後面依賴它的命令一起拒絕（`E106`），不依賴的照常處理。

### 5.4 種子批次

```ts
export interface SeedBatchRequest { v: number; reqId: string; count: number; }      // 上限 100
export interface SeedBatchResponse { batchId: string; seeds: number[]; issuedAt: number; serverTime: number; }
```

只發 B 級用的種子。正式轉蛋與排行戰的種子永遠不經這個端點。

### 5.5 內容包

```ts
export interface ManifestRequest { v: number; have: ContentVersions; }
export interface ManifestResponse {
  latest: ContentVersions;
  downloads: Array<{ kind: keyof ContentVersions; version: string; url: string; md5: string; bytes: number }>;
  serverTime: number;
}
```

`url` 指向 R2 公開路徑或經 CDN 快取的 Worker 路徑；MD5 清單比對沿用 `core/storage/CloudSyncGuard.ts`。

### 5.6 Web 金流

```ts
export interface ShopOrderRequest { v: number; reqId: string; idemKey: string; productId: string; }
export interface ShopOrderResponse {
  orderNo: string;                        // 伺服器產生，綠界 MerchantTradeNo（20 字以內英數）
  payUrl: string;                         // 綠界付款頁
  formFields: Record<string, string>;     // 含伺服器算好的 CheckMacValue；客戶端只負責 POST 出去
  expiresAt: number;
}
```

- 本體只有商品 id，價格由伺服器價目表（SRV-07 `products`）取，客戶端送的任何金額一律 `E103`。
- `/pay/ecpay/return` 回呼的欄位依綠界文件；Worker 驗證通過回純文字 `1|OK`，驗證失敗寫 `E727`（只紀錄）並回非 `1|OK`，讓綠界重送。

### 5.7 Google Play 收據

```ts
export interface GoogleVerifyRequest {
  v: number; reqId: string; idemKey: string;
  productId: string; purchaseToken: string; orderId?: string;
}
export interface IapVerifyResponse { granted: boolean; balance: Record<string, number>; ledgerId: string; }
```

`idemKey` 用 `purchaseToken` 的雜湊；同一張收據重送回原結果，另一位玩家拿同一張收據回 `E721`。

### 5.8 排行戰

```ts
export interface RankBeginRequest { v: number; reqId: string; board: string; rosterHash: string; }
export interface RankBeginResponse { battleId: string; seed: number; configVer: string; expiresAt: number; }

export interface RankSubmitRequest {
  v: number; reqId: string; idemKey: string;
  battleId: string;
  inputLog: BattleInputLog;   // 型別定義見 SRV-03 第 2.3 節實作卡，放 shared/battle/
  localResultHash: string;
}
export interface RankSubmitResponse { score: number; status: 'review' | 'public' | 'rejected'; rank?: number; }
```

### 5.9 台詞

```ts
export interface DialogueLookupRequest {
  v: number;
  keys: DialogueKey[];        // 一次最多 20 個（場景預取用）
}
export interface DialogueKey {
  generalId: string;
  scene: string;
  // 其餘欄位＝SRV-04 第 3 章定義的「送進 LLM 的每一個變因」，由 shared/dialogue/DialogueKey.ts 產生
  vars: Record<string, string | number>;
  keyHash: string;            // 客戶端算，伺服器重算比對；不一致回 E773
}
export interface DialogueLookupResponse {
  hits: Array<{ keyHash: string; lines: string[]; ver: string }>;
  misses: string[];           // 已排入生成，ok:true 附 E770
  quotaLeft: number;
}
```

伺服器依 `vars` 重算 `keyHash`，不採信客戶端的雜湊；`vars` 出現情境宣告表以外的欄位回 `E773`（SRV-04 第 4 章）。

---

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

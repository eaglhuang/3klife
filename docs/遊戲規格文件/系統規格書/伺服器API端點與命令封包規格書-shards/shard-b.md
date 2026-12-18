# 伺服器 API 端點與命令封包規格書（SRV-06，分片索引） — 5 資料結構

> 這是 `伺服器API端點與命令封包規格書.md` 的「5 資料結構」分片。完整索引見 `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書.md`。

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
export interface SeedBatchRequest { v: number; reqId: string; purpose: string; count?: number; }  // count 1～100，省略為 50
export interface SeedBatchResponse { batchId: string; purpose: string; seeds: number[]; usedUpto: number; issuedAt: number; serverTime: number; }
```

只發 B 級用的種子。正式轉蛋與排行戰的種子永遠不經這個端點。

- `purpose` 必填，格式 `^[a-z][a-z0-9_.-]{0,31}$`，不符回 `E001`。
- 同用途還有沒用完的批次時，回同一批與 `usedUpto`（-1＝還沒用），不另發新批，防止反覆領種子挑結果；該批用完才發新批（PROG-2-12472，總PM 2026-12-17 同意）。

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

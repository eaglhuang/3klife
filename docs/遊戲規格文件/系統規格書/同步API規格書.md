<!-- doc_id: doc_tech_0010 -->
# 同步 API 規格書

**版本**：v1.0  
**最後更新**：2026-04-06  
**作者**：Agent1  
**來源**：資料中心架構規格書.md (doc_tech_0009) §六 M5  

---

## 1. 概述

本規格書定義遊戲客戶端與後端同步伺服器之間的 HTTP API，包含：

- `POST /sync/delta` — Delta 增量同步（優先使用）
- `POST /sync/full`  — 全量同步（fallback 或首次同步）
- `POST /sync/pull`  — 拉取伺服器最新存檔與錨點（delta／full 回 409 後的恢復路徑）

所有請求需帶 `Authorization` Header（Bearer Token），回應格式為 JSON。

---

## 2. 通用設定

| 項目 | 說明 |
|------|------|
| Base URL | `https://api.3klife.game/v1`（dev: `http://localhost:3000`）|
| 內容類型 | `Content-Type: application/json` |
| 認證方式 | `Authorization: Bearer <sessionToken>` |
| 壓縮格式 | 請求 body 可選用 gzip（Header: `Content-Encoding: gzip`） |
| 逾時設定 | 15 秒（客戶端應自行處理逾時）|

---

## 3. POST /sync/delta

### 3.1 用途

上傳自上次同步點以來的 delta patch，伺服器驗證後合併至主存檔。

### 3.2 Request

```json
{
  "deviceId": "DEV_1234567890_001",
  "sessionToken": "eyJhbGciOiJIUzI1NiJ9...",
  "baseHash": "sha256:abc123...",
  "patches": [
    { "op": "replace", "path": "/generals/0/str", "value": 95 },
    { "op": "add", "path": "/generals/5", "value": { "uid": "guo-jia", ... } }
  ],
  "actionRecords": [
    {
      "seq": 42,
      "type": "BATTLE_RESULT",
      "timestamp": 1712400000000,
      "payload": { "battleId": "B-001", "result": "WIN" }
    }
  ],
  "clientTimestamp": 1712400010000
}
```

| 欄位 | 型別 | 必填 | 說明 |
|------|------|------|------|
| `deviceId` | string | ✅ | 裝置唯一識別碼 |
| `sessionToken` | string | ✅ | 當前會話 Token |
| `baseHash` | string | ✅ | 本次 patch 基準的存檔 hash（SHA-256） |
| `patches` | JsonPatch[] | ✅ | JSON Patch RFC 6902 陣列 |
| `actionRecords` | ActionRecord[] | ✅ | 本次同步批次的行動記錄 |
| `clientTimestamp` | number | ✅ | 客戶端 Unix ms 時間戳 |

### 3.3 Response — 成功 (200)

```json
{
  "status": "confirmed",
  "newHash": "sha256:def456...",
  "serverTimestamp": 1712400015000,
  "warnings": []
}
```

| 欄位 | 型別 | 說明 |
|------|------|------|
| `status` | `"confirmed"` | 同步成功 |
| `newHash` | string | 伺服器合併後的新 hash |
| `serverTimestamp` | number | 伺服器時間戳（Unix ms）|
| `warnings` | string[] | 非阻塞性警告訊息 |

### 3.4 Response — 衝突 (409)

```json
{
  "status": "conflict",
  "conflictType": "hash_mismatch",
  "serverHash": "sha256:xyz789...",
  "message": "baseHash mismatch, please perform full sync"
}
```

| 欄位 | 型別 | 說明 |
|------|------|------|
| `status` | `"conflict"` | 衝突，需走全量同步 |
| `conflictType` | string | 衝突原因 |
| `serverHash` | string | 伺服器當前 hash |

### 3.5 HTTP 狀態碼（delta）

| HTTP 狀態碼 | 說明 |
|-------------|------|
| 200 | 同步成功 |
| 400 | 請求格式錯誤（缺欄位、patch 格式非法） |
| 401 | Token 無效或過期 |
| 409 | hash 衝突，需全量同步 |
| 429 | 請求頻率過高（rate limit exceeded）|
| 500 | 伺服器內部錯誤 |

---

## 4. POST /sync/full

### 4.1 用途

上傳完整存檔（首次同步或手動強制同步）。與 delta 同一套保護：`baseHash` 必須等於伺服器錨點（不符回 409，客戶端須先重新拉取最新存檔，不得直接覆蓋），`saveData` 頂層欄位必須在存檔白名單內（不合回 400）。

### 4.2 Request

```json
{
  "deviceId": "DEV_1234567890_001",
  "sessionToken": "eyJhbGciOiJIUzI1NiJ9...",
  "saveData": {
    "version": "1.0.0",
    "generals": [ ... ],
    "battleLogs": [ ... ],
    "worldState": { ... }
  },
  "clientTimestamp": 1712400010000
}
```

| 欄位 | 型別 | 必填 | 說明 |
|------|------|------|------|
| `deviceId` | string | ✅ | 裝置唯一識別碼 |
| `sessionToken` | string | ✅ | 當前會話 Token |
| `baseHash` | string | ✅ | 客戶端所持的伺服器錨點；不符回 409 |
| `saveData` | object | ✅ | 完整存檔物件（未壓縮 JSON），頂層欄位須在白名單內 |
| `clientTimestamp` | number | ✅ | 客戶端 Unix ms 時間戳 |

> **注意**：若使用 gzip 壓縮（Header `Content-Encoding: gzip`），`saveData` 欄位應為壓縮後的 Base64 字串，並附帶 `"compressed": true` 欄位。

### 4.3 Response — 成功 (200)

```json
{
  "status": "confirmed",
  "newHash": "sha256:abc999...",
  "serverTimestamp": 1712400020000,
  "warnings": []
}
```

### 4.4 Response — 衝突 (409)

```json
{
  "status": "conflict",
  "conflictType": "version_too_old",
  "serverVersion": "1.1.0",
  "message": "Client save version is outdated"
}
```

### 4.5 HTTP 狀態碼（full）

| HTTP 狀態碼 | 說明 |
|-------------|------|
| 200 | 全量同步成功 |
| 400 | 請求格式錯誤或存檔格式非法 |
| 401 | Token 無效或過期 |
| 409 | 版本衝突（伺服器版本更新）|
| 413 | 存檔超過大小上限（5MB compressed）|
| 429 | 請求頻率過高 |
| 500 | 伺服器內部錯誤 |

### 4.6 POST /sync/pull（衝突後拉取最新存檔）

#### 用途

delta 或 full 回 409（`baseHash` 與伺服器錨點不符）時，客戶端無法自行得知伺服器目前的存檔與錨點。本端點只讀：回傳伺服器最新完整存檔與錨點，**不改存檔、不輪換 `sessionToken`、不移動錨點**。

#### Request

```json
{
  "playerId": "PLAYER_TEST_01",
  "deviceId": "DEV_1234567890_001",
  "sessionToken": "eyJhbGciOiJIUzI1NiJ9...",
  "clientTimestamp": 1712400010000
}
```

#### Response — 成功 (200)

```json
{
  "success": true,
  "snapshot": { "discoveryLevel": 5, "roster": [ ... ] },
  "anchorHash": "a3f2e1d0...",
  "serverTime": 1712400010100
}
```

`anchorHash` 就是客戶端下一次 delta／full 要帶的 `baseHash`。伺服器尚無存檔時 `snapshot` 為 `{}`。

#### HTTP 狀態碼（pull）

| HTTP 狀態碼 | 說明 |
|-------------|------|
| 200 | 成功 |
| 403 | `sessionToken` 錯誤 |
| 404 | 玩家不存在 |
| 429 | 請求頻率過高 |

#### 本機 adapter 對應

單機階段由本機 adapter 的 `save.pull` 命令對應（回 `{ snapshot, anchorHash }`；沒有存檔時兩者皆 `null`；`anchorHash` 與 `save.rev` 的 `hash` 相同），型別為 `SavePullResult`。連線版型別為 `PullSyncRequest`／`PullSyncResponse`（`shared/protocols.ts`）。

---

## 5. 錯誤碼表

| 錯誤碼 | HTTP 狀態 | 說明 |
|--------|-----------|------|
| `E001` | 400 | 必填欄位缺漏 |
| `E002` | 400 | patch 格式非法（非 RFC 6902）|
| `E003` | 401 | Token 無效 |
| `E004` | 401 | Token 已過期 |
| `E005` | 409 | 客戶端結構版本太舊（`SCHEMA_TOO_OLD`，提示強制更新）|
| `E006` | 409 | 存檔版本過舊 |
| `E007` | 413 | 存檔超過大小限制 |
| `E008` | 429 | Rate limit exceeded（每分鐘最多 10 次同步）|
| `E011` | 409 | hash 不匹配（`BASE_HASH_MISMATCH`，需全量同步）|
| `E099` | 500 | 伺服器內部錯誤 |

> 2026-12-11 修訂（Q-SRV-04-1，PROG-2-11679）：舊版本表把「hash 不匹配」寫成 `E005`，與 `shared/api/ApiErrors.ts` 及 doc_spec_0655 不一致。依 `docs/遊戲規格文件/系統規格書/雲端伺服器待決題建議方案.md (doc_spec_1613)` 第 4.1 節，`E005` 維持結構版本太舊，雜湊不符改用程式既有的 `E011`。

---

## 6. 客戶端流程

```
嘗試 /sync/delta
    │
    ├─ 200 → 更新 lastHash → 結束
    │
    ├─ 409 → 錨點衝突：POST /sync/pull 拉取最新存檔與錨點，伺服器為準
    │        ├─ delta：把本機未送出的 patch 嚴格重新套到伺服器存檔上，再用新錨點送一次
    │        │        ├─ 重套成功並送出 → 結果為 merged，呼叫端改用合併後的存檔
    │        │        └─ 重套失敗或再次被拒 → 保留伺服器版本並記錄（本機未送出的存檔變更作廢）
    │        ├─ full：不覆蓋，直接採用伺服器存檔（server-wins）
    │        └─ 拉取本身失敗 → 本機狀態不變，等下次重試
    │
    └─ 401 → 重新驗證 Token → 重試
    └─ 5xx → 排程重試（指數退避，最多 3 次）
```

---

## 7. 安全性規範

1. `sessionToken` 每 24 小時輪換一次
2. `deviceId` 與 `sessionToken` 強制綁定，防止帳號共用
3. 所有請求強制 HTTPS（dev 環境例外）
4. Action_Records payload 不得包含 PII（個人可識別資訊）
5. 伺服器驗證 `patches` 中的 JSON Pointer 路徑白名單，防止注入攻擊
6. 伺服器驗證 `patches` 的值（`/sync/delta` 回 400）：`add`／`replace` 必須帶 `value`；值內不得出現 `__proto__`／`constructor`／`prototype` 鍵、巢狀不得超過 32 層、須為純 JSON；直接寫頂層欄位時值型別須符合該欄位宣告（`SYNC_ROOT_KEY_KINDS`，必填欄位不可為 null，選填欄位可為 null 代表清空）；寫入欄位內部時，頂層欄位必須是陣列或物件，陣列的下一段須是索引或 `-`

# v66 選填存檔欄位：格式說明 v4 → 最終大小表（r34 實測）

基底：`a3dc1db14b`（origin/cloud/v66-r34）。來源 `assets/scripts/core/storage/SaveExtraFields.ts`。量測腳本只在暫存 worktree 內跑，未進補丁。
量法：`saveExtraWriteFields()`（實際寫出路徑，含上限截斷與正規化）→ `JSON.stringify` → UTF-8 位元組數；gzip／deflate 為同一字串壓縮（level 9）。欄位列為 `"鍵":值` 的位元組數（不含外層大括號）；合計列為整份寫出物件 `{...}` 的位元組數。

## 名稱對照（任務寫的名稱與 r34 實際鍵不同）

| 任務列的名稱 | r34 實際存檔位置 | 說明 |
|---|---|---|
| cityAppointments | `cityExtra.<城>.o` | 官職任命（短碼→武將 id），全世界上限 200 筆 |
| cityGrowth | `cityExtra.<城>.g` | 十項成長，20 字 |
| scoutedCities | `cityExtra.<城>.s` | 同季打探次數（1～99） |
| cityPrevStock | `cityExtra.<城>.p` | `[金, 糧]` |
| livingInstructors | 頂層 `livingInstructors` | 同名 |
| mounts | 頂層 `mounts` | 同名 |
| prisonerFameClaimed | 頂層 `prisonerFameClaimed` | 同名 |
| cityExtra | 頂層 `cityExtra` | 上列 o/g/p/s 的合併容器 |
| intelMemo | 無此鍵 | 是 `GameSession.intelMemo`（記憶體 Map），存檔鍵為 `intelBought`，已在 WORLD_OWNED_ROOTS |
| granaryQuota | 無此鍵 | r34 全 repo 搜尋不到（僅有 granary 糧倉相關詞，無 quota 欄位） |

子鍵（o/g/p/s）欄位大小：以 `{城id:{子鍵:值}}` 量，含城 id 字串與括號，各城加總後的近似拆分；四者相加略大於 cityExtra 本身（城 id 被重複計）。

## 34 城

| 情境 | 欄位 | bytes | gzip | 說明 |
|---|---|---:|---:|---|
| 主情境 | cityExtra | 2207 | 632 | o=991 g=1293 p=311 s=154（子鍵近似） |
| 主情境 | livingInstructors | 25 | 38 | |
| 主情境 | mounts | 1601 | 308 | |
| 主情境 | prisonerFameClaimed | 361 | 97 | |
| 主情境 | **整份合計（JSON）** | **4262** | **gzip 1096 / deflate 1084** | |
| 最壞 | cityExtra | 8023 | 701 | o=5779 g=1293 p=1463 s=613（子鍵近似） |
| 最壞 | livingInstructors | 1409 | 175 | |
| 最壞 | mounts | 2561 | 338 | |
| 最壞 | prisonerFameClaimed | 4401 | 421 | |
| 最壞 | **整份合計（JSON）** | **16462** | **gzip 1843 / deflate 1831** | |

## 61 城

| 情境 | 欄位 | bytes | gzip | 說明 |
|---|---|---:|---:|---|
| 主情境 | cityExtra | 3275 | 833 | o=991 g=2319 p=311 s=273（子鍵近似） |
| 主情境 | livingInstructors | 25 | 38 | |
| 主情境 | mounts | 1601 | 308 | |
| 主情境 | prisonerFameClaimed | 361 | 97 | |
| 主情境 | **整份合計（JSON）** | **5330** | **gzip 1300 / deflate 1288** | |
| 最壞 | cityExtra | 10264 | 749 | o=6238 g=2319 p=2624 s=1099（子鍵近似） |
| 最壞 | livingInstructors | 1409 | 175 | |
| 最壞 | mounts | 2561 | 338 | |
| 最壞 | prisonerFameClaimed | 4401 | 421 | |
| 最壞 | **整份合計（JSON）** | **18703** | **gzip 1934 / deflate 1922** | |

## 情境定義

- 主情境：自有 10 城有金糧（其餘城無 p）；全城有成長（中等值）；全城成長；打探每 4 城 1 次；官職 30 筆（短 id 9 字）；坐騎 40 匹其中 30 匹有 h；活教官 2；名聲已領 30。
- 最壞：全城有金糧（12 位數）；全城成長 300 滿；全城打探 99；官職 200（上限）；坐騎 40 匹全有 h；活教官 64（上限）；名聲已領 200（上限）；id 19 字。
- 名聲已領「全部人員 100」的舊情境未重跑（本次定義用上限 200 取代）。

## 與 v4 數字的關係

v4 表（3109～8891）用的是舊的 `world()` 假資料與 100 人情境，並且 v4 寫的「坐騎 40 匹」與本次實測定義不同，兩者不可直接比。以本表為 r34 準。

## 8192 位元組判斷

- 主情境（34／61 城）皆遠低於 8192（見上表）。
- 最壞情境（全城金糧＋全打探＋官職 200＋名聲 200＋活教官 64＋19 字 id）：34城 主情最壞 4262；34城 最壞最壞 16462；61城 主情最壞 5330；61城 最壞最壞 18703，皆超過 8192。gzip 後約 1.8～1.9 KB。
- 依任務指示「不可自行縮減」，未改任何上限。超標來源：cityExtra.o（官職 200 筆 × 19 字 id）、prisonerFameClaimed（200×19 字）、mounts/livingInstructors 的 id 長度。是否要限制 id 長度或改上限，待總PM裁決。

## 原規格沿用（v4，未變）

格式與讀寫規則見 `field-spec-v4.md`（同目錄）。本檔只補實測大小與名稱對照。

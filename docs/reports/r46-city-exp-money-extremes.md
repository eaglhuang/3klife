# R46 極端值測試報告（基底 cloud/v66-r43 = 1a919dde5）

## 結論

- ① 城市經驗上限：單活動上限、跨季重置、30 座城單活動上限都成立。**全城每季總上限沒有被執行**（資料檔註明「尚未實際生效」），**同季存讀會重置上限**（計數器超過存檔字數上限時整組丟掉）。這兩項是紅測試，未修，存檔相關需 T 裁。
- ② 錢糧名聲：找到 NaN 穿透入帳（creditFame／creditMilitaryFood／creditCityTroops），已修（最小防護，非有限數不入帳）。季事件負名聲效果是潛在風險，資料檔目前無負值，未修。
- ③ v65 舊存檔讀入 r43、開關 cityTribute 各 8 季：6 項全過。

## ① 城市經驗（tests/CityExpR46Stress.test.ts）

| 項目 | 結果 |
|---|---|
| (a) 單活動每季上限 | PASS |
| (b) 全城每季總上限 | FAIL：全城同季 472 > Σcap 472 × share 0.2 = 94.4 |
| (c) 同季存讀 | FAIL：讀回後 17 個活動又能加到上限 |
| (d) 跨季重置 | PASS |
| (e) 30 座城 | 單活動 PASS；全城總量 FAIL（30/30 城超出） |

### 更正

先前報告的「每季總上限 92」是錯的。資料檔計算為 472 × 0.2 = 94.4，資料檔中沒有 92。

### 原因（已讀程式碼）

- (b)：`recordActivity`（assets/scripts/core/systems/CityDevelopment.ts 約 246–247 行）只逐活動計上限，沒有全城總量計數。
- (c)：`encodeCounters` 在本體加計數器超過 `CITY_DEV_MAX_CHARS = 8192` 時，從尾端整組丟掉活動的同季計數，讀檔後上限歸零。測試造的 person 鍵多，會觸發這條路徑。
- 修法牽涉存檔格式或上限字數，依規定只寫分析，交 T 與總PM 裁。

## ② 錢糧名聲

| 項目 | 結果 |
|---|---|
| creditFame(NaN) 寫成 NaN | 紅 → 已修，綠 |
| creditMilitaryFood(NaN) 寫成 NaN | 紅 → 已修，綠 |
| creditCityTroops(NaN) 寫成 NaN | 紅 → 已修，綠 |
| adjustFood(Infinity) | 通過（上限夾住） |

修正內容：GameSession.ts 三個入帳函式與 adjustFood 開頭加 `Number.isFinite` 檢查，非有限數不入帳。未改數值、未改存檔欄位。

未驗證的 lite-reader 疑點：tradeWithRival 給出端、raid／lordDefense 糧食損失未夾 0、woundedCamp 讀檔無上下限。未驗證，未處理。

### 潛在風險（未修）

季事件（GameSession.ts 約 7654）`this._fame + effect.fame` 無下限 0。資料檔目前無負值名聲效果，讀檔時 normalizeFame 會歸零。

## ③ v65 舊存檔（tests/CityExpR46OldSave.test.ts）

6 項全 PASS：(1) 讀入不丟錯；(2)(3) 開／關／再開各 8 季，每季金糧兵名聲非負有限、玩家城非空不重複、家城 exp 非負整數；(4) 第 24 季存讀往返一致；(5) 旗標關閉讀入正常。

注意：快照頂層 `cityEconomy` 早於底版（aadf164e7），不屬 r43 新欄位，未刪，正確。

## 守門

IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard 皆 exit 0。`npx tsc -p tsconfig.test.json --noEmit` 0 錯。

## 提交（本地，未全部推上）

| 提交 | 內容 |
|---|---|
| 2c4b70526 | ② 紅測試 tests/CityExpR46Money.test.ts |
| ef29aeb85 | ② 修正 GameSession.ts（4 行） |
| 7f46a67a1 | ① 壓力測試（含 b、c 兩項紅） |
| ab648900a | ③ 舊存檔測試 |

補丁檔（本地）sha256 前 16 碼：0001 03f8cc9ece351010、0002 3c8f83090ecd4257、0003 4c22f7d3868b2678、0004 b638246141534906。本次僅推送本報告；補丁全文待 T 同意再放進 docs/patches/。

## 未做

- 未實作：全城總上限、同季存讀計數器截斷（需存檔格式裁決）。
- 未實作：季事件負名聲下限。
- 未做：CLAUDE.md 任務卡上鎖（T 裁定雲端不需要）。
- v67「學府上課讀檔後可再記城市經驗」已完成草稿並推上 cloud/A-sim（docs/patches/drafts/v67-academy-replay.md），未核准併入。

子代理（R46 本件）：lite-reader 1 次、lite-writer 2 次、其他 0 次。（更正：先前寫為 lite-writer 3 次，誤；v67 的 lite-writer 不屬本件。）

# v66 選填存檔欄位：欄位規格（底座，未接玩法）

來源程式：`assets/scripts/core/storage/SaveExtraFields.ts`。版號不升（SAVE_VERSION 不變）。沒有資料一律不寫鍵；舊檔缺欄回預設值，不清任何進度。

| # | 頂層鍵 | 格式（JSON） | 上限 | 重開天下 |
|---|---|---|---|---|
| ① | `cityAppointments` | `{ "城id": "人物id" }` | 64 城；id 1～40 字 | 清 |
| ② | `cityGrowth` | `{ "城id": [10 個整數] }`，順序 security, commerce, construction, education, population, soil, tool, fishing, catering, herding | 64 城；每項 0～9999；不足 10 項整城丟掉 | 清 |
| ③ | `scoutedCities` | `{ "season": 季號, "counts": { "城id": 次數 } }` | 64 城；次數 1～99；季號 0～9999999 | 清 |
| ④ | （不新增） | 同季活動次數沿用 `cityDev` 字串的 `@` 計數段（只存玩家根據地城，既有設計） | — | 隨 cityDev |
| ⑤ | `cityPrevStock` | `{ "season": 季號, "rows": [["城id", 金, 糧], ...] }` | 64 列；金、糧 0～1e12 整數；城不重複 | 清 |
| ⑥ | `livingInstructors` | `["人物id", ...]`（去重） | 64 筆 | 保留（照名冊規則） |
| ⑦ | `mounts` | `[{ "id": "坐騎id", "y": 取得年 }, ...]` | 40 筆；年 0～9999 | 保留（照英靈卡規則） |
| ⑧ | `prisonerFameClaimed` | `true`（只寫 true） | — | 保留（待核准） |

壞資料：型別不對或格式不合的那一筆丟掉，其餘保留；頂層不是物件的欄位整欄不讀。

送伺服器：八欄都不在 v64 白名單，`SyncServerRoots` 送出前濾掉。①～⑤（城市類）登記進 `CloudSaveSync` 的 WORLD_OWNED_ROOTS，衝突時只能從同一份存檔補回。

大小實測（JSON 字元數，八欄合計，30 人、10 年、每年 4 匹）：

| 情境 | 字元 |
|---|---|
| 34 城 | 5279 |
| 61 城 | 8438（超過 8192，見下） |
| 34 城（數值頂格） | 5622 |
| 61 城（數值頂格） | 9051 |
| 64 城、64 人、40 匹（極端） | 9704 |

分項（61 城）：cityGrowth 3737、cityPrevStock 1689、cityAppointments 1059、scoutedCities 776、mounts 892、livingInstructors 263、prisonerFameClaimed 28。

待總PM決定：61 城全欄已超過 8KB。最大的兩項是 cityGrowth 與 cityPrevStock；可選做法是把成長改成字串編碼、或把換季比較只存有變動的城。底座沒有擅自壓縮。

未核准、未加：斬首仇恨、家傳奧義標記、官階 7～10、囚徒已領裝備。
設計檔 `docs/design/city-interface-1228.md` 與 F 線坐騎設計檔在本次 v66-r32 checkout 內找不到，格式依總PM指示與既有卡片規則推定。

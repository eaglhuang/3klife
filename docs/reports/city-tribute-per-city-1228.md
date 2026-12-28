# 各城上繳逐城計算（1228）

範圍：`?cityTribute=1` 預覽版；預設關閉。關閉時行為不變（上繳只在開關開著時計算，`playerDomainCount`、`preemptedLords` 的舊路徑沒動）。沒有改價格、付款、存檔版號；沒有新存檔欄位；沒有改主翻譯檔。

## 改了什麼

- `assets/scripts/core/systems/CityTribute.ts`：純函式。逐城算（城級、首都、特產、地形、被圍、兩季內易主、太守），一支函式同時給本季實收、上季、下季預估。
- `assets/resources/data/season-grain-harvest.provisional.json` 的 `cityTribute`：改成三組預設（A、B、C，皆標 暫定），預設 B。
- `assets/scripts/core/managers/GameSession.ts`（季末 ①c）：改接新函式；糧倉上限沿用。
- `assets/scripts/core/economy/SeasonPayrollRule.ts`：上繳行多兩個可選欄位（兵、溢出糧）。
- `tests/CityTribute.test.ts`：舊的固定量測試改成逐城測試；新增上季、預估、糧倉溢出、減免原因。
- `i18n-requests/1228-c-city-tribute.json`：新增 4 個鍵。

## 逐城欄位來源

| 項目 | 來源 | 狀況 |
|---|---|---|
| 城級 | `city-garrison-grain.provisional.json` 的 `tier` | 有（famous／mid／small／pass／port） |
| 首都 | 同上 `capital` | 有 |
| 特產、地形 | `city-profiles.provisional.json` 的 `specialties`、`terrainSkin` | 有 |
| 被圍 | `_worldSave.worldWars`（守方是玩家、未結束） | 有 |
| 兩季內易主 | `worldWars` 中玩家打下（`captured`）的季（`endSeason ?? startSeason`） | 有，不必新存欄位 |
| 人口 | 只有太守府一份（`GameSession._cityEconomy`，`CityEconomy.ts`） | **缺逐城值**，乘 1 |
| 民心 | 同上 | **缺逐城值**，乘 1 |
| 太守 | 只有太守府與內政任務格，沒有逐城太守 | **缺逐城值**，`hasGovernor` 未給時乘 1 |

## 公式

每城每季：`金 = floor(預設基數[城級] × 首都乘數 × 特產乘數 × 地形乘數 × 兩季內易主乘數 × 沒有太守乘數)`；糧、兵同理（糧看 `good_farming`，兵看 `good_smithing`）。被圍的城三項皆為 0。

減免原因（一行，zhTW）：
- 被圍：「被圍，本季不上繳」
- 兩季內易主：「兩季內易主，只收一半」（本季或上季打下）
- 沒有太守：「沒有太守，少收兩成」（目前無逐城資料，不會觸發）

## 總和與上限

- 總表 = 各城加總 = 府庫實際入帳（金）。金的每季上限（原 `goldCap: 60`）與糧的上限（原 `grainCap: 30`）**已拿掉**，因為 20→34 城必須還會成長。
- 糧倉上限（`foodCap`）**保留**。滿倉時溢出的糧不入庫，另列為 `grainOverflow`，所以「入庫＋溢出＝各城糧加總」。
- 可招兵只顯示，不加進兵力。

## 上季比較的限制

- 上季城表從戰事紀錄還原：去掉本季才打下的城，加回本季才失守的城。
- 其他事件造成的易主（`city_captured` 事件等）還原不了，比較值可能有誤差。這是沒有新存檔欄位的代價；若要精確，需要存上季實收（金、糧、兵、城數等幾個數字），目前未加。

## 總表（由真實函式產生）

三城基準：洛陽、許昌、鄴（city-profiles 前三筆，皆為州治）。34 城：city-profiles 前 34 筆。

| 城 | 城級 | A 金 / 糧 / 兵 | B 金 / 糧 / 兵 | C 金 / 糧 / 兵 |
|---|---|---|---|---|
| 洛陽 | famous（州治） | 59 / 12 / 2160 | 66 / 15 / 2880 | 72 / 18 / 3600 |
| 許昌 | famous（州治） | 59 / 14 / 1800 | 66 / 18 / 2400 | 72 / 21 / 3000 |
| 長安 | famous | 39 / 8 / 1200 | 44 / 10 / 1600 | 48 / 12 / 2000 |
| 鄴 | famous（州治） | 59 / 14 / 1800 | 66 / 18 / 2400 | 72 / 21 / 3000 |
| 成都 | famous（州治） | 62 / 15 / 1890 | 69 / 18 / 2520 | 76 / 22 / 3150 |
| 建業 | famous（州治） | 65 / 13 / 1980 | 72 / 16 / 2640 | 79 / 19 / 3300 |
| 南皮 | small | 1 / 2 / 300 | 1 / 2 / 450 | 3 / 3 / 600 |
| 中山 | small | 1 / 2 / 360 | 1 / 2 / 540 | 3 / 3 / 720 |

| 預設 | 城數 | 金 | 糧 | 兵 | 金為開局三城的 |
|---|---|---|---|---|---|
| A | 3 | 177 | 40 | 5760 | 1.00 倍 |
| A | 10 | 187 | 58 | 8880 | 1.06 倍 |
| A | 20 | 327 | 107 | 17456 | 1.85 倍 |
| A | 34 | 344 | 136 | 24269 | 1.94 倍 |
| B（預設） | 3 | 198 | 51 | 7680 | 1.00 倍 |
| B（預設） | 10 | 208 | 72 | 12360 | 1.05 倍 |
| B（預設） | 20 | 374 | 135 | 24578 | 1.89 倍 |
| B（預設） | 34 | 397 | 175 | 34796 | 2.01 倍 |
| C | 3 | 216 | 60 | 9600 | 1.00 倍 |
| C | 10 | 246 | 90 | 15840 | 1.14 倍 |
| C | 20 | 456 | 169 | 31702 | 2.11 倍 |
| C | 34 | 525 | 223 | 45328 | 2.43 倍 |

- 預設為 **B**（34 城約 2.01 倍）。
- **1.5 倍做不到**：三城基準的三座城都是州治，34 城中還有襄陽、建業兩座州治，所以比例的下限約 1.7 到 1.9。因此 A 取最接近的 1.94 倍。若要 1.5 倍，需要改城的選取或改用逐城資料，屬企劃決定。
- 20→34 城仍成長（A、B、C 皆是）。兵的差異明顯（34 城：24269／34796／45328）。

## 其他規則的影響（只看現有程式碼）

- 糧食換購（granary buy/sell）：不受影響。換購在季末 ①（`GameSession.ts:10983-11000`，依 `grain-exchange.provisional.json`），早於上繳。唯一的連動是糧倉滿時溢出，已在上面說明。
- 太守府升級速度：升級用黃金與糧草（`GameSession.ts:8588-8615`）。上繳會讓府庫黃金增加，升級會更快，但無法量化，**無法判定**。
- 諸侯結盟出現的年份：`WorldRules.ts:310-315` 只有事件種類，找不到年份門檻，**無法判定**。
- 淘汰比例：`WorldLordSeason.ts:69` 只看 `lordFell`／`withdrawn`，找不到比例欄位，**無法判定**。

## 驗證

- `npx tsc -p tsconfig.test.json --noEmit`：rc=0。
- `timeout 400 bash ../run.sh CityTribute.test SeasonPayrollRule.test IterableSpreadGuard.test I18nMissingKeys.test`：37 項全過。
- `node tools_node/check-api-bypass.js`：通過（繞過點減少 1 處，未新增）。
- `node tools_node/check-resource-bypass.js`：通過（減少 19 處，未新增）。
- 測試包含真實的季末發薪路徑（`settleSeasonPayroll`，開關開與關）、糧倉溢出、上季比較、預估與實收一致、減免原因。

## 還沒做

- 沒有 UI（領地頁、季報的逐城表）。原因文字函式 `cityTributeReasonLine` 已備好，待 UI 接上。
- 沒有 push、沒有 commit。

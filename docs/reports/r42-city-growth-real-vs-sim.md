# r42 城市成長：真實 GameSession 流程 對 量具（v2，取代 v1）

> **前一版（v1）數字作廢。** 原因：v1 腳本在「不派官」與「偶爾派」每季手動呼叫 recordCityActivity 灌活動經驗（全力經營每人 3 次），不是 T 指定的玩法（不派官＝只換季、到了就升級）。v1 的「中城第 3 季」「大城第 2 年」是錯的，依此的結論全部撤回。玩家城 v1 與 v2 相同（襄陽，homeCityId / officerPostCities()[0] 皆為襄陽）。

底：cloud/v66-r42 @ 559b4b5f87b259311893d02d81a6126ee9d3a983。只量、未改遊戲程式、未改數值、未建議改規則。

## 設定（v2）
- 玩家城：homeCityId(playerHallMapSeat) ＝ **襄陽**。探針確認開局發展規模為殘破（devEntry ruined，exp 0），目錄標示首都屬性，不影響發展階梯。nanpi 不是玩家城。
- 開關：?cityTribute=1、setWorldTableOnForTest(true)（與正式方式相同）。
- 開局：startNewGameWithStarters(seed)。
- 季序：advanceSeason → 玩家動作 → cityUpgradeCheck（code ok 才 applyCityUpgrade）→ settleSeasonPayroll。
- 經驗只走正式入口：季末 settleSeasonPayroll（內含 grantPlayerSeasonExp，每季 10）。不手動呼叫 recordCityActivity。
- 玩法（T 指定）：
  - 不派官：什麼都不按，只換季，到了就升級。
  - 偶爾派：第一季 autoAppointOfficersRealm 一次，之後不動。
  - 全力經營：每季 autoAppointOfficersRealm 補空位；每季 recordBattle 出戰一次（stage yellow-turban-outskirts）；每季對其他城 scoutCity（最多 6 城）。
- 局數 20（seed 1..20），40 季（10 年）。

## 一、結果（20 局，三種玩法完全相同）
| 級 | 達成 | 中位季（年） | 最早／最晚 |
|---|---|---|---|
| 小 | 20/20 | 季 3（年 1） | 季 3 |
| 中 | 20/20 | 季 30（年 8） | 季 30 |
| 大 | 0/20 | — | — |
| 都 | 0/20 | — | — |

第 10 年結束：20 局皆為中城。動作統計：不派官 任命 0、出戰 0；偶爾派 任命 8.0/局；全力經營 任命 8.1、出戰 40、打探成功 240（每局）。三種玩法的升級季完全相同，表示任命、出戰、打探都沒有改變經驗路徑。

## 二、逐季除錯（seed 1，不派官，前 12 季；單位：經驗）
| 季 | 季初 | 動作後 | 升級後 | 季末 | 判定 |
|---|---|---|---|---|---|
| 1 | 0 | 0 | 0 | 10 | 殘破，需 20 |
| 2 | 10 | 10 | 10 | 20 | 殘破，達 20 → ok |
| 3 | 20 | 20 | **小城，經驗歸 0** | 10 | 升小城 |
| 4–12 | 逐季 +10 | | | | 小城，需 270 |

（完整原始輸出：/home/user/v2-debug.txt，不入版控。）

## 三、為什麼大城、都城是 0/20（經驗，不是產業）
- 經驗來源只有季末固定 10（grantPlayerSeasonExp）。出戰、任命、打探在真實流程中都不加城市經驗：出戰 probe 前後城市發展項目皆為 null（未寫入），三玩法的升級季完全相同，亦佐證。
- 門檻累積：小→中 270、中→大 700、大→都 1400，合計 20+270+700+1400 = 2390。要在 10 年（40 季）內到都城，平均每季需約 60 經驗；目前只有 10。
- 第 40 季時 seed 1 的經驗為 110（中城，需 700），大城類型條件 `large_type` 也未滿足，因為 exp 未達，類型選擇沒有機會執行。
- 產業不是主因：襄陽基礎產業（cityItemsOf）為 commerce 70、education 80、soil 78、tool 50、security 68、construction 62、catering 55、fishing 55、population 56、herding 30。文教（education 80 ≥ 大→都 primary 80，secondary commerce 70 ≥ 60）可滿足都城產業門檻；農（soil 78）會差 2、工（tool 50）與漁（fishing 55）更低。產業條件只在經驗達標後才會被評估。
- 另見未解：存檔中 growth 欄位（季結算後的產業成長值）與 cityItemsOf 基礎值不同（例如 growth 出現 171、64），單位與是否用於判定未查清（見六）。

## 四、與目標（使用者與總PM）
| 級 | 目標 | v2 真實 | 判定 |
|---|---|---|---|
| 小 | 第 1 年 | 季 3（年 1） | 符合 |
| 中 | 第 2～3 年 | 季 30（年 8） | 偏慢（晚 5～6 年） |
| 大 | 第 5～6 年 | 未達 | 未達 |
| 都 | 第 8～10 年 | 未達 | 未達 |

## 五、與 F 線（cloud/F-conquest）對照
- F 線報告（docs/cloud-drivers/city-first-upgrade-report.md、city-hold-report.md）：首升門檻 30→20（r42 資料已是 20），每季固定 10，「打鐵、打獵、茶、買賣等活動也給經驗」，最早第 3 年（S11）升中城。
- F 線報告沒有寫種子、城 id 與季迴圈的完整呼叫順序，無法逐筆對齊。
- 差異的主因：F 的「活動經驗」（打鐵、打獵、茶、買賣）。我方 v2 玩法未含任何日常活動，所以中城晚（季 30 對 F 的約季 11）。這點需 T 決定是否把日常活動納入「全力經營」（見六）。

## 六、需 T 決定 / 另案
1. 「全力經營」要不要加正式的日常活動（工作、宴飲、生活技能、學堂）。這些在 GameSession 已接線（約 2170、3049、3132、2397 行），以正式入口呼叫，不手動加。加了之後中城、大城的達成季才有意義。
2. 出戰不給城市經驗：真實流程未接線（grep 無 recordCityActivity 於出戰路徑；probe 驗證）。是否為預期，請 T 確認。
3. 都城 0/20 不是產業條件的問題，是經驗累積不足（需平均約 60/季）。
4. 存檔 growth 欄位與基礎產業值的單位與用途，待查。
5. GameSession.ts:8423 註解「未接入活動與季結算」已過時（季結算與活動都已接線）。

## 七、限制
- 玩法定義照 T 指定，未加活動；未做隔離實驗。
- 20 局、seed 1..20，只量襄陽。
- F 線數字無種子與城 id，無法逐季對照。

## 八、可調的參數名（只列，不建議改值）
- city-exp：steps[].exp（20／270／700／1400）、steps[large→capital].primaryMin／secondaryMin（80／60）、largeTypes[].middleMin、playerSeasonExp（10）、itemSeasonCapShare（0.2）
- city-officials：itemGrowth.rate、postCountByScale
- 量具 city-growth.ts：PLAYER_CITY 預設 nanpi（非玩家城）、UPG、ML_EXP、CAP_EXP、GROWTH_RATE

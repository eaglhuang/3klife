# r42 城市成長：真實 GameSession 流程 對 量具（只量不改）

底：cloud/v66-r42 @ 559b4b5f87b259311893d02d81a6126ee9d3a983。只量、未改遊戲程式、未改數值、未建議改規則。

## 設定
- 真實流程：tools_node/cloud-sim/real-city-growth.ts（新增）。用 GameSession 的 startNewGameWithStarters、recordCityActivity、applyCityUpgrade（玩家按下才升）、settleSeasonPayroll（季末，含 cityDevSeasonEnd）。?cityTribute=1 與 worldTableOn 開啟。
- 量具：tools_node/cloud-sim/city-growth.ts（A 線舊腳本，活動表已移除 shop_open）。
- 局數 20（seed 1..20），40 季（10 年），玩家城 nanpi（小城）。
- 玩法定義（我方假設，待 T 確認）：
  - 不派官：一般活動各 1 次，人選主將；不任命。
  - 偶爾派：同不派官，每 4 季派太守（平均 1.0 次任命/局）。
  - 全力經營：autoAppointOfficersRealm，所有活動每人 3 次（引擎擋上限）（平均 8.1 次任命/局）。
- 量具的「派官（適合度最高）」「派官（隨機人選）」「不派官」是 A 線原有的三組，strong／mid／weak 是其策略名，與上面三種玩法不是同一件事。

## 一、真實流程結果（20 局）
| 玩法 | 小 | 中 | 大 | 都 | 第 10 年城級 |
|---|---|---|---|---|---|
| 不派官 | 季1（年1） | 季3（年1） | 季7（年2） | 0/20 | 大 20 |
| 偶爾派 | 季1（年1） | 季3（年1） | 季7（年2） | 0/20 | 大 20 |
| 全力經營 | 季1（年1） | 季1（年1） | 季3（年1） | 0/20 | 大 20 |

中位季＝最早＝最晚（各級，三玩法都 20/20 同季，無變異）。

## 二、對照目標（使用者與總PM）
| 級 | 目標 | 真實 不派官 | 真實 全力 | 判定 |
|---|---|---|---|---|
| 小 | 第1年 | 年1 | 年1 | 符合 |
| 中 | 第2～3年 | 年1 | 年1 | 偏快（早 1～2 年） |
| 大 | 第5～6年 | 年2 | 年1 | 偏快（早 3～4 年） |
| 都 | 第8～10年 | 0/20 未達 | 0/20 未達 | 未達（落差最大） |

## 三、升級條件（真實程式，r42 資料檔）
| 參數（檔案 → 鍵） | 值 | 備註 |
|---|---|---|
| city-exp → steps[ruined→small].exp | 20 | 注記：兩次換季的固定經驗（playerSeasonExp 10） |
| city-exp → steps[small→middle].exp | 270 | 只看經驗 |
| city-exp → steps[middle→large].exp | 700 | 需選大城類型；注記「中玩法約第 4 年」 |
| city-exp → steps[large→capital].exp | 1400 | primaryMin 80、secondaryMin 60；注記「好好派官約第 8 年」 |
| city-exp → largeTypes[*].middleMin | 商60 工60 農65 漁50 文60 駐軍55 | 所選類型主產業門檻 |
| city-exp → playerSeasonExp | 10 | 玩家城每季固定經驗（真實有此步驟） |
| city-exp → itemSeasonCapShare | 0.2 | 單項季上限占比 |
| city-officials → itemGrowth.rate | 1.5 | status 寫「尚未實裝」，但已接線（見下） |

判定位置（真實）：CityDevelopment.ts 的 checkCityUpgrade（約 305 行起）；季末順序見 GameSession.ts 12551–12588。

## 四、量具與真實流程的不一致（量具自有的假設）
1. 玩家每季固定經驗：真實有（GameSession.ts:12287 grantPlayerSeasonExp），量具沒有。量具少算。
2. 大城類型：真實由玩家選；量具固定用 dominantLargeType。
3. 每季升級次數：真實玩家按鈕無上限；量具 UPG=1（activities.json 假設）。
4. 官職開放數：真實依 postCountByScale 隨規模增加；量具傳 BASE_CITY、依 tier，升級後不多開。
5. 派官時機：真實玩家手動或 liveAppointments 保留；量具開局一次全派。
6. 季內順序：真實先產業成長（12585）再判定升級；量具先升級、後成長（city-growth.ts:157–196）。
7. 玩家城的 NPC 當地累積：真實季末跳過玩家城（GameSession.ts:12278）；量具玩家城也跑。量具多算。
8. 活動計分：真實只有已接線的活動記錄；量具全部活動都計。dom_* 五項與 pop_growth、locals 人口項在真實程式中未見呼叫（GameSession 內直接搜不到，未逐一追到所有來源）。量具的 strong／mid 大量依賴這些項，可能高估經驗。

## 五、量具數字（同 r42，20 局，city-growth 原有三組）
| 策略·派官 | 小 | 中 | 大 | 都 |
|---|---|---|---|---|
| mid·派官（適合度最高） | 年1 | 年1 | 年4 | 20/20（中位年8） |
| strong·派官（適合度最高） | 年1 | 年1 | 年2 | 20/20（年4–10） |
| weak·派官（適合度最高） | 年1 | 年3 | 年10 | 0/20 |
| mid·不派官 | 年1 | 年1 | 年4 | 0/20 |

量具與真實「不派官」在大城、都城差異很大：真實大城年2、都城 0/20；量具 mid 不派官大城年4、都城 0/20。這兩者不可直接互換。

## 六、未查明、需另案追
- 真實流程三種玩法都到不了都城（0/20）。原因未查：候選是 large→capital 的產業門檻（primaryMin 80、secondaryMin 60）在真實季結算後未達，或玩家城的產業值未達到。需要另外印出玩家城產業值才能判定，本次未做。
- 偶爾派與不派官的結果完全相同。依目前證據，派官不影響經驗路徑；派官影響產業（稅與 income），而升級判定依賴產業門檻，這一點待追。
- itemGrowth.status 仍寫「尚未實裝」，但 CityExtraSave.ts 已接線。文字過時，需 A 線或總PM 決定是否修正。

## 七、限制
- 玩法定義是我方假設，未經 T 確認。
- 20 局、seed 1..20，只量玩家城（nanpi）。
- 未做隔離實驗（只改 rate、只改玩家每季經驗、只改派官），因此不能把落差分攤到各參數。

## 八、可調的參數名（只列，不建議改值）
- city-exp：steps[].exp、steps[large→capital].primaryMin／secondaryMin、largeTypes[].middleMin、playerSeasonExp、itemSeasonCapShare
- city-officials：itemGrowth.rate、postCountByScale（官職數）
- city-growth 量具：ML_EXP、CAP_EXP、GROWTH_RATE、UPG、plan.upgradesPerSeason

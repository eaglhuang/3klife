# r42 城市成長：真實 GameSession 流程 對 量具（v3，取代 v2 與 v1）

> **v1、v2 的全力經營與偶爾派數字作廢。** v1 手動灌活動經驗（已作廢）。v2 的「不派官」數字（小城季 3、中城季 30）仍成立；但 v2 的偶爾派與全力經營不含日常活動，不符 T 的最新定義，已由 v3 取代。
> v3 的升級機制更正：升級扣掉門檻（exp 39 → 19），不是歸 0。v2 文字寫「經驗歸 0」是巧合（exp 恰為 20），已更正。

底：cloud/v66-r42 @ 559b4b5f87b259311893d02d81a6126ee9d3a983。只量、未改遊戲程式、未改數值、未建議改規則。

## 設定（v3）
- 玩家城：homeCityId(playerHallMapSeat) ＝ 襄陽（開局發展殘破，exp 0）。
- 開關：?cityTribute=1、setWorldTableOnForTest(true)。開局 startNewGameWithStarters(seed)。
- 季序：advanceSeason → 玩家動作 → cityUpgradeCheck（code ok 才 applyCityUpgrade）→ settleSeasonPayroll。
- 經驗只走正式入口：季末 settleSeasonPayroll（grantPlayerSeasonExp 固定 10，外加季末其他來源）、applyLifeSkillPractice（生活技能練習，由方法擋次數）。
- 玩法（T 最新定義）：
  - 不派官：什麼都不按，只換季，到了就升級。
  - 偶爾派：第 1 季 autoAppointOfficersRealm 一次；每季 1 次日常活動（主將練一項生活技能）。
  - 全力經營：每季 autoAppointOfficersRealm 補空位；每季日常活動做到正式上限（4 位武將各練到方法擋下為止；每人每季 3 次）。
- 未納入（腳本無法用正式入口呼叫）：outing、trading、sparring、dom_*、mishap_duel（無記點或 UI 層）、academy_class（需真實上課）、academy（需修業結業）、banquet（需酒品資料）、cooking_brew／storytelling／street_stall（經由同一方法但需對應技能 id，本次未接）、主角練習上限 6（未納入）。
- 打工（work）：自動打工在季末結算內，本設定下季末其他來源為 0，未見額外經驗。
- 局數 20（seed 1..20），40 季（10 年）。

## 一、結果（20 局，依玩法 × 級）

| 玩法 | 級 | 達成 | 中位季（年） | 最早 | 最晚 | 目標 | 判定 |
|---|---|---|---|---|---|---|---|
| 不派官 | 小 | 20/20 | 3（年1） | 3 | 3 | 第1年 | 符合 |
| 不派官 | 中 | 20/20 | 30（年8） | 30 | 30 | 第2～3年 | 晚 5～6 年 |
| 不派官 | 大 | 0/20 | — | — | — | 第5～6年 | 未達 |
| 不派官 | 都 | 0/20 | — | — | — | 第8～10年 | 未達 |
| 偶爾派 | 小 | 20/20 | 2（年1） | 2 | 2 | 第1年 | 符合 |
| 偶爾派 | 中 | 20/20 | 21（年6） | 21 | 21 | 第2～3年 | 晚 3～4 年 |
| 偶爾派 | 大 | 0/20 | — | — | — | 第5～6年 | 未達 |
| 偶爾派 | 都 | 0/20 | — | — | — | 第8～10年 | 未達 |
| 全力經營 | 小 | 20/20 | 1（年1） | 1 | 1 | 第1年 | 符合 |
| 全力經營 | 中 | 20/20 | 7（年2） | 7 | 7 | 第2～3年 | 符合 |
| 全力經營 | 大 | 20/20 | 22（年6） | 22 | 22 | 第5～6年 | 符合 |
| 全力經營 | 都 | 0/20 | — | — | — | 第8～10年 | 未達 |

第 10 年結束城級：不派官、偶爾派皆為中城 20/20；全力經營為大城 20/20。

## 二、每季平均經驗（全部來源，40 季平均）與目標需要量

| 玩法 | 現在每季平均 |
|---|---|
| 不派官 | 10.0 |
| 偶爾派 | 14.8 |
| 全力經營 | 45.5 |

要達到目標（門檻累計：小→中 270、中→大 700、大→都 1400，各階起點消耗門檻，累計 20+270+700+1400 = 2390）：

| 目標 | 需累計 | 每季平均需要 |
|---|---|---|
| 中城 第 2 年（季 8） | 290 | 約 36 |
| 中城 第 3 年（季 12） | 290 | 約 24 |
| 大城 第 5 年（季 20） | 990 | 約 50 |
| 大城 第 6 年（季 24） | 990 | 約 41 |
| 都城 第 8 年（季 32） | 2390 | 約 75 |
| 都城 第 10 年（季 40） | 2390 | 約 60 |

判讀：全力經營的平均 45.5 足以達成中城與大城目標，但不足以達成都城。依第 22 季升大城的時點，剩餘 18 季要累計 1400，每季需約 78；另外產業也未達標。

## 三、都城 0/20 的卡點（全力經營，seed 1 第 40 季）
- 經驗：828／1400（差 572）。
- 產業（大城→都城）：commerce 73.2／80（差 6.8）；catering 55／60（差 5）。
- 結論：都城同時卡在經驗與產業兩個條件。經驗是主因（差距大）；產業在全力經營下也未達，是第二道門檻。
- 產業值來源：季結算後的 growth 值已計入判定（grownCity → cityUpgradeItemsOf → checkCityUpgrade）。

## 四、經驗來源與佔比（20 局合計）

| 玩法 | 來源（活動 id） | 次數 | 名目 | 實際 | 占比 | 上限削減 |
|---|---|---|---|---|---|---|
| 偶爾派 | smithing | 80 | 480 | 480 | 12.9% | 0 |
| 偶爾派 | hunting | 80 | 480 | 480 | 12.9% | 0 |
| 偶爾派 | music_tea | 80 | 480 | 480 | 12.9% | 0 |
| 偶爾派 | fishing | 60 | 360 | 360 | 9.7% | 0 |
| 偶爾派 | ferrying／herbal／tea_roast | 各 60–80 | 各 240–320 | 同名目 | 各約 8.6% | 0 |
| 偶爾派 | weaving／pottery／carpentry／wrestling | 各 60 | 各 240 | 同名目 | 各約 6.5% | 0 |
| 全力經營 | smithing | 880 | 3300 | 3300 | 11.7% | 0 |
| 全力經營 | hunting | 880 | 3240 | 3240 | 11.5% | 0 |
| 全力經營 | fishing | 860 | 3240 | 3240 | 11.5% | 0 |
| 全力經營 | music_tea | 860 | 3180 | 3180 | 11.3% | 0 |
| 全力經營 | herbal／wrestling／tea_roast／carpentry／ferrying／pottery／weaving | 各 860–880 | 各 2120–2240 | 同名目 | 各約 7.5–7.9% | 0 |

- 哪一種活動佔最多：全力經營中 smithing 與 hunting 各約 11.5–11.7%；偶爾派中 smithing、hunting、music_tea 各約 13%。
- 哪些活動不給經驗：本設定中 11 種生活技能都給經驗。未納入的活動見「設定」。
- 上限削減：名目與實際相同，削減為 0。每城每季單項上限（活動 cap，smithing 18 等）與合計上限（itemSeasonCapShare 0.2，合計 92）在本設定下都未碰到；全力經營每季平均約 45，遠低於 92。

## 五、與目標的差距（摘要）
- 小城：三玩法皆達標（第 1～2 季）。
- 中城：只有全力經營達標（第 2 年）；偶爾派晚約 3–4 年，不派官晚約 5–6 年。
- 大城：只有全力經營達標（第 6 年，目標 5–6 年）。
- 都城：三玩法皆未達。卡點是經驗（全力經營 828／1400）與產業（commerce、catering）。

## 六、growth 欄位單位（一句話）
growth 陣列為 10 項產業的季成長，單位是十分之一點（整數）、範圍 0～300；升級判定讀的是「起始值＋成長後」的值，不是純基礎值（證據：SaveExtraFields.ts:23、:40；CityExtraSave.ts:76–77；CityItemGrowth.ts:24、:28；GameSession.ts:12300–12325）。

## 七、F 線對照（v3）
- F 線報告（docs/cloud-drivers/city-first-upgrade-report.md）：首升 30→20、每季固定 10、活動（打鐵、打獵、茶、買賣）給經驗、最早第 3 年升中城。
- v3 全力經營中城為第 2 年、偶爾派為第 6 年，與 F 的約第 3 年（季 11）同量級；F 報告無種子與城 id，無法逐筆對齊。

## 八、已知限制
- 玩法定義照 T 最新指定；未納入的活動見「設定」，因此經驗偏低，會低估偶爾派與全力經營。
- 主角練習上限（6 次）未納入；全力經營的 4 位武將為主將加官職池前 3 名。
- 20 局、seed 1..20，只量襄陽。
- 本次只量，未做隔離實驗，無法把落差分攤到各參數。

## 九、需 T 決定 / 另案
1. 偶爾派與全力經營是否也納入 cooking_brew、storytelling、street_stall（同一方法，需對應技能 id），以及 academy、banquet、outing 等（需真實流程）。加入後經驗會上升。
2. 出戰不給城市經驗：真實流程未接線（grep 與 probe 確認），已列為發現，交總PM 裁，不改。
3. 產業：全力經營下 commerce、catering 未達都城門檻，是否為預期，交 T 判斷。

## 十、可調的參數名（只列，不建議改值）
- city-exp：steps[].exp（20／270／700／1400）、steps[large→capital].primaryMin／secondaryMin（80／60）、largeTypes[].middleMin、playerSeasonExp（10）、itemSeasonCapShare（0.2）、activities[].exp／playerExp／cap／repeatMul
- life-skill-practice-mini：quota.perGeneralPerSeason（3）、quota.protagonistPerSeason（6）
- city-officials：itemGrowth.rate（1.5）、postCountByScale
- 量具 city-growth.ts：PLAYER_CITY（預設 nanpi，非玩家城）、UPG、ML_EXP、CAP_EXP、GROWTH_RATE

# r43 城市成長量測（真實流程）與城市經驗探測

底：cloud/v66-r43 = 1a919dde5。量測只走正式入口，未手動灌城市經驗。

## 一、量測結果（20 局 × 40 季，玩家城）

目標（總PM）：小城第 1 年、中城第 2～3 年、大城第 5～6 年、都城第 8～10 年。

| 玩法 | 級別 | 達成 | 中位季（年） | 最早 | 最晚 | 目標 | 判定 |
|---|---|---|---|---|---|---|---|
| 只打仗（battle_only） | 小 | 20/20 | 3（0.75） | 3 | 3 | 第 1 年 | 符合 |
| 只打仗 | 中 | 20/20 | 22（5.50） | 22 | 22 | 第 2～3 年 | 晚約 2.5～3.5 年 |
| 只打仗 | 大 | 0/20 | - | - | - | 第 5～6 年 | 未達 |
| 只打仗 | 都 | 0/20 | - | - | - | 第 8～10 年 | 未達 |
| 每季練習 1 次（occasional） | 小 | 20/20 | 2（0.50） | 2 | 2 | 第 1 年 | 符合 |
| 每季練習 1 次 | 中 | 20/20 | 20（5.00） | 20 | 20 | 第 2～3 年 | 晚約 2～3 年 |
| 每季練習 1 次 | 大 | 0/20 | - | - | - | 第 5～6 年 | 未達 |
| 每季練習 1 次 | 都 | 0/20 | - | - | - | 第 8～10 年 | 未達 |
| 全力經營（full） | 小 | 20/20 | 1（0.25） | 1 | 1 | 第 1 年 | 符合 |
| 全力經營 | 中 | 20/20 | 4（1.00） | 4 | 4 | 第 2～3 年 | 早約 1～2 年 |
| 全力經營 | 大 | 20/20 | 13（3.25） | 13 | 13 | 第 5～6 年 | 早約 2 年 |
| 全力經營 | 都 | 0/20 | - | - | - | 第 8～10 年 | 未達 |

第 40 季結束城級：只打仗 middle 20/20；每季練習 middle 20/20；全力經營 large 20/20。

平均每季經驗（全部來源）：只打仗 14.00；每季練習 14.85；全力經營 80.00。

## 二、經驗來源（20 局合計）

全力經營：

| 來源 | 佔比 |
|---|---|
| 季末固定 playerSeasonExp=10 | 12.5% |
| hunting、street_stall、music_tea | 各 7.3% |
| fishing、smithing | 各 7.2% |
| cooking_brew | 7.1% |
| battle_win | 5.0% |
| ferrying、tea_roast、pottery | 各 4.9% |
| herbal、carpentry、weaving | 各 4.8% |
| wrestling、storytelling | 各 4.7% |
| banquet | 0.5% |

只打仗：battle_win 28.6%、季末固定 71.4%。每季練習：季末固定 67.3%，其餘每項約 1～3%。

- 零增量活動：無（所有呼叫的實際增量皆非 0）。
- 上限削減：全部 0。本情境未觸發任何上限。
- 被擋：練習 quotaExhausted 4000 次（全力經營）；宴飲 affinity-full 720 次（全力經營）。

## 三、達成目標需要的每季經驗 vs 現況

累計門檻：小→中 270、中→大 700、大→都 1400，加上起始 20，合計 2390。

| 目標 | 累計需要 | 每季平均需要 | 現況 |
|---|---|---|---|
| 中城 第 2 年（季 8） | 290 | 約 36 | 只打仗 14.00、每季練習 14.85 不足；全力經營 80.00 足夠 |
| 中城 第 3 年（季 12） | 290 | 約 24 | 只打仗、每季練習不足；全力經營足夠 |
| 大城 第 5 年（季 20） | 990 | 約 50 | 只打仗、每季練習不足；全力經營足夠 |
| 大城 第 6 年（季 24） | 990 | 約 41 | 只打仗、每季練習不足；全力經營足夠 |
| 都城 第 8 年（季 32） | 2390 | 約 75 | 全力經營 80.00 在數字上足夠，但都城 0/20 |
| 都城 第 10 年（季 40） | 2390 | 約 60 | 同上 |

都城 0/20 的原因本次未確認。全力經營的經驗在數字上已足夠，r42 的結論是產業門檻（commerce、catering）為第二道門檻，本次量測腳本未輸出產業值，故未重新驗證。

## 四、錯與修

### 4.1 已修：academy_class 的 recordPoint 指向不存在的函式（設定引用錯）
- 現象：city-exp.provisional.json 的 academy_class.recordPoint 寫 AcademyHostCommands.ts:lessonCompletedOf，該檔與函式都不存在。
- 實際函式：ui/core/AcademyFlowController.ts 的 academyLessonCompletedOf（由 LobbyScene 的上課完成流程呼叫）。
- 影響：recordPoint 在程式中只作為型別欄位，不影響數值或行為，屬於文件引用錯。
- 修法：字串改為正確路徑（補丁 03）。探測測試先紅（補丁 01），測試格式修正（補丁 02）後，此項通過。

### 4.2 未修（紅）：學府上課去重只在記憶體，讀檔後會再加經驗
- 現象：GameSession.recordAcademyLesson 以 childId|completedTurn 去重，鍵存於 _academyLessonsCounted（記憶體）。存檔再讀檔後，同一堂課重記會再加一次經驗（合計 3 → 4，期望不變）。紅測試在補丁 01。
- 修法選項：要持久化去重鍵，需新增存檔欄位，依本次規定需 T 裁定。
- 已排除的做法：用既有存檔的 committed 快照判斷（completedTurn ≤ completedTurnsOf(committed) 即擋）。committed 在 academy.step 落盤後已前進，正常第一次上課的 completedTurn 就等於 committed 的值，這樣會連第一次都擋掉。不可行。

### 4.3 未驗證：itemSeasonCapShare 總上限（92）在較小總和時是否收緊
- 本情境未觸發任何上限（削減皆 0）。
- 單城單活動上限的探測通過（battle_win cap 12、smithing cap 18）。
- 需壓力案例（同季大量呼叫同一城的多種活動）才能驗證總和上限。

### 4.4 通過的檢查
- 存讀：累積經驗後存檔再讀回，各城 exp 與級別一致（探測2）。讀檔後城經驗未減少。
- 升級扣門檻：ruined（25）→ small 得 5；small（300）→ middle 得 30（探測5）。middle→large、large→capital 未測。
- 季末結算：每季固定 +10，城級不變；量測中無升級扣除不符。
- 歸因：量測中每筆名目與實際一致，無異常。
- 打贏仗：battle_win 每季有記入（4 點，遠低於上限 12）。

## 五、補丁清單與 sha256

| 補丁 | 提交 | sha256 |
|---|---|---|
| docs/patches/r43-01-probe-red.patch | 01c49d9ad | 836b27c608fe85e7fa4ed12a1995678a5bb8bab0dd73e7d8f484835474a5715d |
| docs/patches/r43-02-probe-path-fix.patch | 1924a63d9 | 6ed93afbc7de69be0c8a106730af01b978d47b6e18734847c06564e352cb6de8 |
| docs/patches/r43-03-city-exp-recordpoint-fix.patch | 7c156a15a | 57f87bd5c8453662784e95c77267963e74d58c588584efbc9a451c4319a124ff |
| docs/patches/r43-04-cloud-sim-v4.patch | 2e7c90dc6 | c82af0300e30c77036c45fe021c221d453ae1e8282ad394b2241f5c209a91289 |

以上皆為 git format-patch，基底 1a919dde5。

## 六、測試結果
- `npx tsc -p tsconfig.test.json --noEmit`：0 錯（含新測試檔）。
- tests/CityDevelopment.test.ts：37/37 通過。
- tests/CityExtraSave.test.ts：16/16 通過。
- tests/CityExpR43Probe.test.ts：5 項中 4 項通過，1 項紅（4.2）。
- 未跑：全套測試、compute-gate。

## 七、沒做到
- 未接入量測：academy、academy_class（需真實上課流程）、outing、trading、sparring、mishap_duel（無紀錄點）、dom_*（DomesticTasks.ts:22 未接線）、work（經 LifeWorkDesk，不在 applyLifeSkillPractice 路徑）。
- 量測迴圈未含讀檔循環（存讀只在探測中驗證）。
- 未做上限壓力案例（4.3）。
- 都城卡點未重新確認（3）。
- 量測時酒以 addItem 補入（ITEM_WINE_GREEN_PLUM，每次宴飲前 1 瓶），僅供量測，不是正式產酒來源。
- 任務卡：未上鎖（派工單沒有任務卡編號）。

## 八、需 T 裁
1. 學府上課去重是否要持久化（需新增存檔欄位）。同意後再出修補。
2. 是否安排總上限（itemSeasonCapShare）的壓力案例。

子代理：lite-reader 2 次、lite-writer 2 次、其他 0 次（無）。

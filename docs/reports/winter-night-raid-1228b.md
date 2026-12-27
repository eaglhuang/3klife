# 冬天黃巾小夜襲：建議關卡值

**結論：照下面的值，一定在第 5 回合結束（代打 200 場全勝），但幾乎都是「撐到時間、敵軍退走」算贏，不是打倒敵將——5 回合內代打打不到敵將。故事上剛好是「守住這一夜」。**

底 c4fdc4985；只出資料，沒改規則。代打、趙雲帶隊、軍糧＝保底 20、種子 20261227 起、各 200 場，真的開戰流程含關卡保護。

建議值：回合上限 5、敵方只在第 2 回合出 1 隊（秋天是 2 隊）、敵將張寧血量比例 0.3（同秋天）、不放開場布陣、夜景、軍糧保底 40。

| 情況 | 勝率 | 回合 | 時限判勝 | 主將血 |
|---|---|---|---|---|
| 帶黃月英＋郭嘉 | 100% | 全部 5 | 100% | 100% |
| 只帶黃月英 | 100% | 全部 5 | 100% | 100% |
| 只帶蔡琰 | 100% | 全部 5 | 100% | 100% |
| 軍糧 40／100／725 | 100% | 全部 5 | 93～94% | 100% |

試過敵將血 0.01～0.3、波次 0～2 隊：上限 5 時幾乎都打滿。想讓多數場次是「打倒敵將」，上限要放到 8～10（敵將血 0.05 時，上限 8 約一半、上限 10 約 77% 靠打倒）。

## 給 B 的條目（貼進 `encounters.json` 的 `encounters` 陣列）
```json
{"id":"yellow-turban-night-raid","_note":"第一年冬末劇情關（建議值）：黃巾殘部小夜襲。","firstYearStory":true,"sortieFoodFloor":40,"protection":{"enemyGeneralHpRatio":0.3,"turnLimit":5,"enemyDeployByTurn":[0,1]},"recommendedSlotCount":1,"name":"黃巾夜襲","nameKey":"battle.encounter.name.yellow_turban_night_raid","battleKind":"field","allowQuickResolve":"after-clear","difficulty":"easy","playerGeneralId":"zhao-yun","enemyGeneralId":"zhang-ning","backgroundId":"bg_normal_night","weather":"SUNNY","playerEquipment":[],"enemyEquipment":[],"terrain":[["plain","plain","plain","forest","plain","plain","plain","plain"],["plain","plain","plain","plain","plain","plain","plain","plain"],["plain","plain","plain","plain","plain","plain","plain","plain"],["plain","plain","plain","plain","plain","plain","plain","plain"],["plain","plain","plain","forest","plain","plain","plain","plain"]]}
```
接流程時要注意（讀碼）：
- `firstYearCurrentStages` 會挑「第一個還沒打贏的 firstYearStory 關」：打贏秋天黃巾後，第一年秋天就會挑到這關。要另外限冬末。
- `FirstYearGoals` 只認秋天那關。
- 關卡名翻譯鍵 `battle.encounter.name.yellow_turban_night_raid` 還沒建。
- 敵將沿用張寧；資料裡的張梁、張寶武力 80 以上，沒試。

## 保底改 40 後（總PM 1540）
底 827d50469；玩家倉庫軍糧 0、靠關卡保底（真正最糟情況），各 200 場，代打。

| 關 | 勝率 | 平均回合 | 第 8 回合前打完 | 時限判勝 |
|---|---|---|---|---|
| 秋季首戰 | 100% | 7.7 | 72% | 4% |
| 秋季重打 | 100% | 7.8 | 67% | 6% |
| 冬夜襲 | 100% | 5.0 | 100% | 93%（守到第 5 回合＝贏，已同意） |

- 對照保底 20：秋季約 8.5～8.7 回合、時限判勝 21～25%。
- 要回到「八成第 8 回合前打完」，保底要到 60（87%／84%）；45、50 和 40 一樣。
- 更正：上一版寫「軍糧 40 就夠」是直接給倉庫 40 糧量的，那樣後勤官還會多給 5 點；走保底沒有這 5 點。

沒量：手動打法、實機。

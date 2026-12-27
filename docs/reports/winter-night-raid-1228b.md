# 冬天黃巾小夜襲：建議關卡值

**結論：照下面的值，一定在第 5 回合結束（代打 200 場全勝），但幾乎都是「撐到時間、敵軍退走」算贏，不是打倒敵將——5 回合內代打打不到敵將。故事上剛好是「守住這一夜」。**

底 c4fdc4985；只出資料，沒改規則。代打、趙雲帶隊、軍糧＝保底 20、種子 20261227 起、各 200 場，真的開戰流程含關卡保護。

建議值：回合上限 5、敵方只在第 2 回合出 1 隊（秋天是 2 隊）、敵將張寧血量比例 0.3（同秋天）、不放開場布陣、夜景、軍糧保底 20。

| 情況 | 勝率 | 回合 | 時限判勝 | 主將血 |
|---|---|---|---|---|
| 帶黃月英＋郭嘉 | 100% | 全部 5 | 100% | 100% |
| 只帶黃月英 | 100% | 全部 5 | 100% | 100% |
| 只帶蔡琰 | 100% | 全部 5 | 100% | 100% |
| 軍糧 40／100／725 | 100% | 全部 5 | 93～94% | 100% |

試過敵將血 0.01～0.3、波次 0～2 隊：上限 5 時幾乎都打滿。想讓多數場次是「打倒敵將」，上限要放到 8～10（敵將血 0.05 時，上限 8 約一半、上限 10 約 77% 靠打倒）。

## 給 B 的條目（貼進 `encounters.json` 的 `encounters` 陣列）
```json
{"id":"yellow-turban-night-raid","_note":"第一年冬末劇情關（建議值）：黃巾殘部小夜襲。","firstYearStory":true,"sortieFoodFloor":20,"protection":{"enemyGeneralHpRatio":0.3,"turnLimit":5,"enemyDeployByTurn":[0,1]},"recommendedSlotCount":1,"name":"黃巾夜襲","nameKey":"battle.encounter.name.yellow_turban_night_raid","battleKind":"field","allowQuickResolve":"after-clear","difficulty":"easy","playerGeneralId":"zhao-yun","enemyGeneralId":"zhang-ning","backgroundId":"bg_normal_night","weather":"SUNNY","playerEquipment":[],"enemyEquipment":[],"terrain":[["plain","plain","plain","forest","plain","plain","plain","plain"],["plain","plain","plain","plain","plain","plain","plain","plain"],["plain","plain","plain","plain","plain","plain","plain","plain"],["plain","plain","plain","plain","plain","plain","plain","plain"],["plain","plain","plain","forest","plain","plain","plain","plain"]]}
```
接流程時要注意（讀碼）：
- `firstYearCurrentStages` 會挑「第一個還沒打贏的 firstYearStory 關」：打贏秋天黃巾後，第一年秋天就會挑到這關。要另外限冬末。
- `FirstYearGoals` 只認秋天那關。
- 關卡名翻譯鍵 `battle.encounter.name.yellow_turban_night_raid` 還沒建。
- 敵將沿用張寧；資料裡的張梁、張寶武力 80 以上，沒試。

## 順帶發現：秋天黃巾在保底軍糧下偏慢
`turban-tail` 的 [0,1,1]，軍糧 40 以上：平均約 7.5 回合、時限判勝 2～4%。**軍糧只有保底 20 時：平均 9.7 回合、時限判勝 66%**（上次量測用 725，沒看到）。要維持「八成第 8 回合前打完」，秋天關保底提到 40 就夠。

沒量：手動打法、實機。

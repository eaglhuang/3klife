# 學府P2接線草案（12/07） — 二、既有檔與接線點（只讀確認）

> 這是 `學府P2接線草案_1207.md` 的「二、既有檔與接線點（只讀確認）」分片。完整索引見 `../學府P2接線草案_1207.md`。

## 二、既有檔與接線點（只讀確認）

### 1. AcademyTrainingEngine.ts

- resolveAcademyAction（約第 165 至 185 行）：外部推進學府的唯一入口。輸入快照、輸出新快照，內部以快照內的 prngSeedHex 與 stepIndex 建立 RNG。AUTO 模式下會連續處理打斷點。
- applyAction（第 187 至 221 行）：TRAIN 分支在第 208 至 214 行，呼叫 applyTrain 後更新心情；休息分支在第 215 至 218 行。onTurnStart、onTurnEnd 與 endTurn 也在此函式內呼叫。
- applyTrain（第 249 至 278 行，未 export）：單次訓練結算。順序為抽精力消耗、呼叫 gimmick.onTrain、套用師承共鳴加成、抽 variance、依精力算失敗率並擲骰（精力大於 70 時不擲骰）、計算增益、扣精力。回傳 resonance、mentor、failed 三個欄位。
- 接線注意：applyTrain 沒有 export。若新模組要在訓練結算中途介入，需要改成可注入的寫法，或在 applyAction 的 TRAIN 分支前後包一層呼叫。

### 2. AcademyFacilityLevel.ts

- recordTraining（約第 48 行）：記錄某學堂的訓練次數，未知學堂 id 會丟錯。
- summerTraining（約第 70 行）：夏季訓練結算，需要季序為非負整數。
- seasonOfTurn（約第 101 行）：由回合數換算季序。

### 3. 其他可能的接線位置（接線前需確認）

- AcademySchoolEventEngine.ts：事件獎勵的發放處，可能是秘技事件給予的接線點。
- AcademyGraduationPurchase.ts：畢業後購買池，可能是 assertNoSecretInPurchasePool 的呼叫點。
- AcademyFlowController.ts 與 AcademyFlowView.ts：流程控制與畫面，可能是季末結算畫面資料的消費端。
- 學會技能的既有入口：本草案未逐一找出，需於接線批次前確認。

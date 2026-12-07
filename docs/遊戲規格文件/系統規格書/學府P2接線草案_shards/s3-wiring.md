# 學府P2接線草案（12/07） — 三、各模組的接線點與風險

> 這是 `學府P2接線草案_1207.md` 的「三、各模組的接線點與風險」分片。完整索引見 `../學府P2接線草案_1207.md`。

## 三、各模組的接線點與風險

### 1. 快學特質（AcademyQuickLearnTrait）

- 接線點：學會技能的既有入口呼叫 recordSkillLearned；季初呼叫 resetSeason；訓練或學習速度要讀取 quickLearnTier 時，在讀取處加一個查表。
- 接線方式：純記數與查等級，不改變既有骰流。若快學的效果要影響學習速度，需由 PM 先定效果（見第四節）。
- 風險：若快學改變學習速度，會改變既有學會時機與收益數字。快照若新增欄位，需走存檔遷移，並補舊檔預設值。

### 2. 天賦覺醒（AcademyTalentAwaken）

- 接線點：applyTrain 之後，或 applyAction 的 TRAIN 分支內，每次訓練後呼叫 rollTalentAwaken。
- 接線方式：rollTalentAwaken 的隨機來源是由呼叫端傳入的 seed，經 HMAC 導出獨立的 RNG，不讀取快照 RNG。因此只要呼叫端不使用快照 RNG，就不會改變既有重播的骰流。呼叫端需提供每季不重複的 seed。
- 風險：rollTalentAwaken 需要「本季訓練回合數」作為輸入。目前快照是否已有此計數欄位，需接線前確認；若沒有，需新增欄位並走存檔遷移。若呼叫端改用快照 RNG，會改變 stepIndex 與後續所有骰流，既有存檔的重播結果會不同。

### 3. 機緣技能（AcademyOpportunitySkill）

- 接線點：季內需要挑選機緣技能的時機，例如某個事件或季內節點。此時點需由 PM 指定。
- 接線方式：pickOpportunitySkill 接收候選與 seed，內部用 DeterministicRngSession 擲骰，不用 Math.random。接線時傳入 seed 與候選清單即可，回傳 reason 為 GRANTED、SEASON_LIMIT_REACHED 或 NO_CANDIDATE，呼叫端依此處理。
- 風險：每季上限與候選權重來自 JSON 設定檔，改數值會改變機緣的觸發頻率。存檔需保存 readOpportunityState 所需的狀態。

### 4. 事件給予秘技（AcademySecretEventGrant）

- 接線點：AcademySchoolEventEngine.ts 的事件獎勵處，呼叫 grantSecretByEvent；AcademyGraduationPurchase.ts 的購買池載入處，呼叫 assertNoSecretInPurchasePool 做防呆。
- 接線方式：grantSecretByEvent 回傳授予結果，呼叫端寫入快照。isSecretTactic 用於判斷秘技 id。
- 風險：秘技來源先只收 EVENT（12/07 總 PM 裁決），PURCHASE、GRADUATION、INHERIT_MASTER 列為後續。若購買池的既有選項含有秘技，接線後會被阻擋，會改變現有購買選項，需對照 AcademyGraduationPurchase 既有測試。

### 5. 季末結算畫面資料（AcademySeasonEndViewModel）

- 接線點：季末 endTurn 之後，由流程控制組裝畫面資料，消費端可能是 AcademyFlowController.ts 與 AcademyFlowView.ts。
- 接線方式：buildSeasonEndViewModel 只產出資料，不寫快照，不改存檔。
- 風險：本身不改收益與存檔。畫面文字需走 i18n，文案與版面屬 UI 範圍，不在本草案內。

### 6. 學堂等級（AcademyFacilityLevel）

- 接線點：TRAIN 分支在訓練成功後呼叫 recordTraining，帶入學堂 id；夏季訓練接在季序切換處呼叫 summerTraining。
- 接線方式：若只做紀錄，接線較單純，不改增益。若要讓學堂等級影響增益，需要把加成乘入 applyTrain 的 bonusPct 或 policy 其中之一，此時會改變既有收益數字。
- 風險：學堂 id 的來源需接線前確認。若學堂等級影響增益，會直接改變既有收益數字，且需要存檔遷移。

### 7. AcademyFacilityBonus

- 檔案不存在，本草案不列接線點。

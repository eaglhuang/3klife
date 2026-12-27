# 戰鬥結束各出口都清暫存（battle-resume-fix4-1228b.patch）

底：a7d55c6cc 依序疊 fix2、fix3 v2 後套本支（三支實套過）。新增檔 tests/BattleResumeExits.test.ts（無 .meta）。

## 改法
清暫存不再逐個出口補：_settleRosterBattle 外面包一層 finally，只要沒把這場交給 recordBattle 就清（先過 onBattleSettling；別的分頁接手回 false，不清）。以後新增早退也會被蓋到。

## 戰鬥結束但不走 recordBattle 的出口（讀碼逐一列）
都在 BattleUIBridge.ts：

| 出口 | 原本 | 現在 |
|---|---|---|
| 阿米免費重打戰敗／撤退早退（D 的洞） | 不清 | 清 |
| 沒有主將編號早退 | 不清 | 清 |
| 結算寫回中途丟錯（呼叫端接住、照樣開窗） | 不清 | 清 |
| 另一分頁已接手 | 不清 | 不清（暫存歸接手頁） |

所有 BattleEnded 來源（撤退、勝敗判定、QA 略過、極速決戰、單挑收場、最後一擊等待、首敗援兵、演出中離場）最後都進 _settleRosterBattle，落在上表或正常入帳。

## 刻意保留暫存（不是「已結束已處理」）
- 單挑收場演出中場景被銷毀（`!this.scene.isValid` 早退）：結束事件沒送出、沒結算，留著讓接回重播後結算。
- recordBattle 回傳失敗：沒清。本次開遊戲內 lastBattleClaimId 已記下，大廳視為已入帳、會安靜清掉；重開遊戲則可接回重結算（讀碼）。

## 取捨
中途丟錯那條清掉＝這場沒入帳的部分就沒了。留著的話接回會重播到同一個結束點再丟錯（和 D 的洞一樣卡住），盟軍結算也可能套兩次。

## 驗過
新測試 5 條，未修版 3 條紅（免費重打、缺主將、丟錯）、修後全綠；tsc 0；全套 23629 過、4 紅（缺圖／圖清單＋tally_frame_white，本支沒動圖）；api-bypass、ui-selfdraw 不增。

## 沒驗、沒做
- 新測試用真的 BattleUIBridge 結算函式，但 onBattleSettling 用計數器代替紀錄器；沒跑 D 那種大廳↔戰場整圈、沒跑引擎或手機。

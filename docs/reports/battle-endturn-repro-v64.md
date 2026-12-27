# 公開版 v64「第 2、3 場按結束回合不動」目前判斷（只讀碼＋無介面測試，未實機）

**還沒重現到確定的原因。** 無介面用真的 BattleController 連打三場 150 組（6692 回合，含中途丟下不收尾接下一場）沒有卡住、沒有例外；沒有包含畫面層、單挑、實際關卡地形。

`battle-endturn-repro-v64.patch`：候選情境的測試，v64 與 e2d85353a2 都紅。**不要疊進主線**（紅的）。

## 請先看卡住當下畫面跳什麼字（行號為 v64 的 battle/views/TurnFlowManager.ts）
| 按下後 | 代表 | 位置 |
|---|---|---|
| 紅字「還沒派兵上場！」 | 候選一：場上沒兵、手動模式擋回合 | :132-139 |
| 單挑待決定的提示 | 單挑邀請窗在等人選（刻意無時限） | :90、:695 |
| 敵方行動中／回合處理中 | isAdvancingTurn 沒清 | :90-103 |
| 即將自動結束回合 | _autoEndPending 沒清（排程沒跑到） | onEndTurn 開頭 |
| 完全沒字 | 代打暫停窗開著 (:121)、戰鬥已分勝負、或流程狀態不是 planning (:127) | |

## 候選一
名冊出征的一般戰整場不回補糧草（BattleController.ts:1268 `perTurn: 0`）。打到糧草或軍勢不夠、場上又沒兵時，手動結束回合一律擋（:134）。人可以按「出陣」派主將脫困；只會按結束回合的試玩腳本就會停在那裡。這是 PROG-2-12502 的現行設計，要不要在「派不出任何兵」時放行由戰場組決定。

## 次要觀察（沒有重現到觸發來源）
resolvePlayerTurn／finalizeEnemyTurn 若在 beginTurnResolution 之後丟例外，流程狀態停在 resolving-turn，之後 :127 無聲返回；TurnFlowManager 的 catch 只放 isAdvancingTurn、不還原狀態。

## 沒查到
跨場殘留：換場是重新載入 BattleScene，未見帶到下一場的旗標；「再戰」(BattleSceneFlow.restartBattle) 沒有重置 TurnFlowManager 的 _autoEndPending 等欄位，但未重現出後果。

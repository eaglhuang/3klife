# 第 2 年夏訓方針（學府第 22 回合）查證

版本：公開第 65 版截圖（直屏 390×844，DPR 2）。讀碼：cloud/v66-r61 07517b2378（唯讀）。

## 讀碼結論（v66-r61）
- 點卡即選定，沒有第二步確認：方針頁點列 → pickAcademySummerCampSelectItem → onPick（ui/core/AcademySummerCampSelectView.ts:191–198）→ AcademyFlowController.pickSummerPolicy（ui/core/AcademyFlowController.ts:1377–1383）→ startSummerCamp（:1485）。
- 精力判定是 >=：canStartSummerCamp 回傳 energy >= requiredEnergy（core/systems/nurture/AcademySummerCamp.ts:93–95）。requiredEnergy = energyFloor + energyCostPerTurn × turns（:88–90），本次 82 = 82，所以 82 是可以開始的。
- 方針頁的「選這個方針」文字有 fallback key（AcademySummerCampSelectView.ts:49），但畫面上看不到這個文字（見下）。

## 遊戲實測（第 65 版，存檔：第 2 年 1 季，學府第 22 回合，精力 82/100）
1. 點「均衡」卡中央（座標 195,501）：方針頁關閉，跳出「夏訓事件」卡「一天全練」，數值 武+1 智+1 魅+1、心情+4，按「確定」收下。精力 82→78，剩餘回合 18→14。
2. 三次點擊測試：第一下就開始了，不是「點三個位置都沒反應」。之後兩下（120,470 與 300,530）落在事件卡上，沒有作用（事件卡只有「確定」能關）。
3. 更早的一次（mclick 找文字「均衡」）方針頁沒有關閉，我再點返回才離開。推測是點到文字節點而不是卡的點擊區。這點未重現，所以只記為「不確定」。
4. 畫面上沒有「選這個方針」字樣；方針頁只能靠點卡選，玩家不知道點卡就會開始（見 shots/summer-pick.svg）。
5. 主控台有 3 筆 ERR_CONNECTION_REFUSED（請求的主機不是本機 8782，未能歸因到夏訓）。

## 未完成
- 離開學府再進來，方針與夏訓進度是否還在：兩次嘗試都在導航上走偏（停在城池地圖與大街），未完成。下一步：從大廳直接點「培育」→學府。
- 「返回」後方針頁是否還會出現：未確認。

## 判定
- 「點了沒反應」不成立：點卡中央會開始夏訓。
- 不確定之處是 mclick 那次的點擊位置，以及「沒有確認按鈕、文字也看不到」的可讀性問題。
- 精力 82/82 邊界：通過（>=）。

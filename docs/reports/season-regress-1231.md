# 換季層級對比（基準 131458dc39 對 r39 / r40）

腳本：tools_node/cloud-sim/season-regress-131458-e47c5b75fc.ts（檔頭有執行指令）
結果：scratch/season-regress-131458-e47c5b75fc（r39）、scratch/season-regress-r40（r40）

## 設定
- 4 種子（20261227～20261230）× 大地圖（關／開 worldTableOn=1）× 情境（plain／inject），共 16 格；每格 A、B 各跑 40 季。
- 每季取 createSnapshot(new Date(0))；autoSave 開，每季 1 次 save。
- inject 情境：開局 falseIntel 放一個 believed（生效季 1）；cao 先真實退役，再把虎符掛在他身上；zhao 任太守後放進我方監獄名單。讀檔後不動作直接比。
- 扣除欄位（實際出現才扣）：只有 falseIntel 出現（僅 inject 格）。progressSeq、pristine、heirCards、unificationSeen、intelBought 在這些快照中都沒出現，所以沒有扣除，也沒有比到。

## r39 初跑（e47c5b75fc）差異清單
- 差異季合計 192（32 格中 8 格，全是 inject 格，每格 20～29 季，首差季 1）。
- 差異只有一處：save.tallyHoldings。A 版 TT-INJ-ZHANG 仍由 cao 持有；B 版第 1 季就收回（null）。
  - 來源：B GameSession.ts:4172-4181 `_reclaimRetiredTallies`（無開關）。
  - 呼叫點：B :12830（retireGeneral；季內超齡強制退役 _forceRetireOverAge :12772-12784 會走到這裡，依程式路徑推斷，未逐步除錯確認）；另 B :14996 讀檔後處理。
  - 131458 沒有這段函式（grep 為 0）。這正是 020dae45ee「退役虎符收回倉庫」的行為。
- 無差異：plain 全部 8 格、其餘 inject 欄位。

## r40（a05b1887e6，四開關預設全關）
- 差異季合計 0（16 格 × 40 季，共 1280 季比對）。
- r39 那筆 tallyHoldings 差異消失。原因：r40 把它包進開關 v66On('tallyReclaim')，預設關（cmpC GameSession.ts:4173，有開關）。
- 其餘三個開關（rumorHold :7077、eraCities :7238、vacatePosts :12743）在 r40 預設關，本矩陣沒有觸發到它們的差異。

## 讀檔與 save 次數
- 每季 autoSave：兩邊都是每季 1 次 save（r39、r40 皆然）。
- 讀檔（另開會話 load）期間 save 次數：A 0、B 0（r39 與 r40，16 格全部）。
- 讀檔往返差（讀回快照與讀檔前快照比）：0。

## 來犯與天下大亂（覆蓋不足，不能當成「沒差」的證據）
- 40 季 × 32 格，來犯事件 0 次，天下大亂重組 0 次，兩邊一致，但這不代表新規則已比過。
- 嘗試補強：REL=-60（諸侯交情壓到敵對門檻 -40）與 ERA=1（諸侯領土歸零）。兩者都沒逼出來犯或天下大亂。
  - 原因未查清。已知線索：來犯需 evaluateExpansion 通過（RivalNations.ts:330-350）；天下大亂需玩家領土占比門檻（RivalRiseFall.ts:60-102）。
- 因此來犯結果、天下大亂觸發季、以及 eraCities／rumorHold／vacatePosts 的效果，本次都沒有實測。

## 未完成
- 來犯與天下大亂的逼出方式未解決（見上）。
- 假消息（rumorHold 關）與被擒太守（vacatePosts 關）在 inject 情境中沒有產生可見差異，但因為覆蓋不足，這不能證明它們沒有影響。

**結論：77 點屬 (a) 測試驅動器問題——讀檔續念那條路沒記「本年已入學」，下一季又付一張入學令送第二名同儕；遊戲沒有讓同一人重複結業或白拿獎勵，不需補丁。**

## 77 點（版本 a674ff940545；行號皆指此版）
- 驅動器：`rerun/lib/TenYearPlayDriver.ts` 只在新入學分支設 `enrolledYear=Y`；`int/mkdrv.py` 加的 `if (isAcademyActive) playAcademy` 漏設。對照組一年一名，中斷組春季念完、夏季再入學。
- S492.2：黃月英兩邊都在 Y3 春結業（相同）；中斷組多的是郭嘉（graduatedSeason 9＝夏季），入學令帳本另有一筆 -1 ENROLL，結業券鍵 `support-ticket:graduation:guo-jia`（mentorTickets 30→45、能力與年齡上升，代價 1 令）。
- 反證：驅動器只補 `enrolledYear = Y`，重跑 77 點，名冊差異全消；有傾印的 76 點只剩 `questState.instances.acceptKey`（`AcademyFlowController.ts:1053` 用 Date.now 亂碼），另 1 點與同磁碟點共用結果。
- 遊戲本來就不限一年一次：入口 `AcademyFlowController.ts:704` 只分「續念／開入學畫面」，入學令每季發 1（`ItemConfig.ts:157`）。
- 公開流程最小重現（`AcRepro.ts`、`runrepro.sh`；控制器＋假名冊，結業卡收尾用替身）：v64／v65／v66 讀檔與不讀檔結果逐字相同——A 只結業一次，續念不再扣令；要再按入學並扣 1 令才有 B。
- 重跑：`ONLY=$(cat out/ac/ids.txt) DUMP=1 out/ac/run.sh a674ff940545`（修正版驅動器 `mkdrv_fixed.py`）。

## 其他 6 點與季末 4 點
- W785、W1575、W293、W1534：換季寫檔後、季末步驟前被關。v66 的補跑在**下一次按換季時**才做（`LobbyScene.ts:9667`→`GameSession.ts:10879`），不是進大廳時。
  - 驅動器改成讀檔後立刻補跑（`run2.sh`）：W1575、W293 與對照完全相同，W785、W1534 只剩季末摘要卡。
  - 但真實玩家也是先行動再換季，所以是**實際的小損失**：W785／W1575 董卓私產 -16、書法 -2、廚藝 -1（推定因補跑時他已被派遣、不算上工；`GameSession._settleAutoWork` 看當下狀態）；W293／W1534 任務板與武將數值走向不同。
  - v64（ae06a01459）沒有 `settleMissedSeasonEnd`，整輪季末步驟直接漏掉。建議（未做）：讀檔進大廳就補跑。
- W284、S1757.2：**實際問題 (b 類，非重複結業)**：入學途中被關，玩家白扣 1 張入學令。
  - `AcademyFlowController.ts:1048` 扣令先落盤 → `:1053` 開任務 → `:1065` 才存修業紀錄；退令只在丟例外時，被關掉不退，讀檔也沒有補償；另留一筆沒人用的 ACADEMY_36 任務。
  - 傾印：讀檔時令已 -1、無修業紀錄，重按入學再扣一次。S1757.2 結果少 1 令（3→2）；W284 因持有上限 3，表現為少 100 金（溢出折金）。v64、v65 同樣順序（讀碼，未另跑）。
  - 建議（未做）：三步併成一次存檔（沿用現有 hold-saves），不動欄位與數值。
- W37（魯肅好感 10→20、首年目標完成順序不同）、S1829.2（任務板／黃金）：**仍未定性**。

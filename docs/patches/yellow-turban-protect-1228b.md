# 黃巾關教學保護數值＋面板軍糧（worktree wt-prot，基於 origin/cloud/stack-1228-b d852f7e2c1，未 push）

最新頭原本沒有保底軍糧，第一個提交 de19b2383f 是套用 yellow-turban-food-1228b.patch；第二個提交是本次保護。

## 做法
- 資料：encounters.json 黃巾關 `protection`（敵將血量 0.3、10 回合到算贏、敵方出兵波次）。其餘數值沿用 GAME_CONFIG.tutorial*。
- 判定：FirstYearFlow.firstYearStageProtection（開關開＋新流程存檔＋firstYearStory），與保底軍糧同一條件；看關卡、不看年份。
- 旗標：新增 BattleController.configureStageProtection / protectedRules，**不開 tutorialBattle、不設 params.tutorial、不設 teachingSpirit**。
- 路徑：首戰 BattleScene、再戰 BattleSceneFlow、手動與代打（同一 controller）、極速決戰（保護關一律判勝，結算照常）。

## 旗標盤點
| 讀取處 | 性質 | 保護時 |
|---|---|---|
| Controller：敵將血量、開場 SP、10 回合算贏、關卡時限讓位 | 數值 | 套 |
| Controller：計謀滿、兵源池下限、戰法條件略過 | 數值 | 套 |
| Controller：每回合出兵數、不開場布陣、基本兵種規則關、兵種互剋關 | 數值 | 套（DeployLaneHintView 顯示跟著） |
| Controller：敵必應單挑、血量下限、單挑到位排、代打 SP 滿就放 | 數值 | 套 |
| BattleEnemyDeployPhase：波次表、迎面出兵、不吃敵糧、無親衛／限增援 | 數值 | 套 |
| BattleEnemyDeployPhase：敵軍來路／沒人守提示 | 教學文字 | 不套 |
| GeneralDuelFlow：敗方不逃不擒 | 數值 | 套 |
| 同上：事件 tutorial=true（不記戰績、不給名聲） | 結算副作用 | 不套（事件維持 false） |
| LobbyScene／BattleSceneFlow：不帶盟軍 | 數值 | 套（大廳不取用，邀請保留到下一場） |
| publishEnemyIntent | 顯示 | 隱藏（波次表出兵，預告會報錯） |
| Controller：部隊擒將、戰中名聲 | 結算 | 不套 |
| teachingSpirit（GameSession、BattleUIBridge 獎勵）、清單通關紀錄 | 結算 | 不套 |
| BattleScene：回合說明、倍速預設與提示、BattleTutorialHint（箭頭／引導）；TurnFlowManager 節奏與自動推進提示 | 教學 UI | 不套 |
| FeatsDirector、EnemyTurnNotices、FirstDefeatReinforcement、DuelAftermath、LifeProfileBattle、Captivity | 結算／一般 UI | 不套 |
| SortieSetupController（預測字、一鍵推薦）、大廳雙軌出征、任務戰法 | 教學 UI／大廳 | 不套 |

## 勝率
實走 FirstYearAutoBattleSim（已接 configureStageProtection 與保底軍糧），軍糧 0、tutorial=false、趙雲帶隊 2 人 5 組＋3 人 10 組：**750/750**。回合數多在 9～10。

## 面板
出征前面板軍糧顯示 max(帳本, 20)＋後勤加成；其他關不變。

## 驗證
- tsc 0 錯；RULE_VER 指紋一致、未遞增；主翻譯檔未改。
- FirstYearStageProtection 9/9；暫時突變（保護失效、拿掉條件、再戰不接、單挑標教學、教學提示跟著出、帶盟軍、面板舊值、極速不保護）皆轉紅。
- 相關套件結果見文末。

## 沒驗到／請知悉
- 沒做實機畫面驗證；BattleScene 首次開戰與 LobbySortieSetup、極速決戰的大廳接線只有原始碼字串測試。
- 勝率只量代打、趙雲帶隊；手動操作、其他主將沒量。樣本全勝不是數學保證。
- 真正的存檔第一仗（還沒打贏任何關）本來就走教學戰，維持原樣；「無教學 UI」指的是重打與非首戰。
- 保護時 HUD 不顯示 10 回合上限（與教學戰同一呼叫），玩家到第 10 回合會直接判勝，沒有事先告知。
- 出征面板的粗估勝率沒改，可能顯示偏低（實際幾乎穩贏）。

## 相關套件
FirstYear／Tutorial／Duel／Sortie／QuickSortie／AllyAid／RuleVersion 等 81 套全部 ALL PASS（未跑全套）。

> 追加：挑錯後修了保護關單挑誤顯示「落荒而逃、兵力折半」（TurnFlowManager）。全測 23087 過／1 紅（底頭既有：框圖檔案守門）／4 略；底 75532b56fa。
> 待裁：HUD 不顯示 10 回合上限（第 10 回合直接判勝）；極速決戰改判勝時戰報前段仍可能寫我軍苦戰。

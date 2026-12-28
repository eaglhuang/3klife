結論：v65 候選 dbdc9a63e5 續戰有 3 個問題（A 換版誤結算、B 舊分頁收掉新分頁的戰鬥、C 被接手的分頁仍抓將）；卡死、兵糧/出兵名額重扣未發現。
重現腳本 out/n3/repro-ZzRs.test.ts（放到 tests/ 以 ts-node 單跑；路徑省略 assets/scripts/）。未比對三項是否 v65 才新增。

A【高】關卡回合上限調低後接續：重播中途就判時限敗並發出結算，畫面卻說「重播對不上，已收掉」。
  重現：打到第 7 回合→上限 10 改 2→接續：ready=false、battle-ended(enemy-win,time-up)、暫存清空（實跑）。
  檔：battle/shared/BattleJournal.ts:145-153（只在重播完比摘要，摘要不含回合上限）；battle/views/BattleResumeSession.ts:294-299；core/systems/BattleResume.ts:142（只比 RULE_VER，不比關卡資料版本）。
  自我推翻：實戰監聽在重播前已掛（BattleScene.ts:816-834），重播非敵方演出中，故會立即入帳（BattleUIBridge.ts:2475-2480）；「敗仗實際扣兵糧」是讀碼推論，實跑只到事件與清暫存。僅限 24 小時內換版。改數值使重播中提早分勝負者同路徑（未實跑）。

B【高】舊分頁（記憶體進度較舊、尚未發現自己過期）按出戰：把新分頁進行中的暫存當「進度不同」清掉，再搶分頁鎖；新分頁打完「本頁不結算」，獎勵全沒。
  重現：新分頁打 1 回合→舊分頁 clearedStageIds 不同→gate=free、暫存空、toast「已收掉」→舊分頁開戰→新分頁 settle()=false（實跑，同行程模擬兩分頁）。
  檔：battle/views/BattleResumeSession.ts:117-121、232-236；不檢查 staleTab（core/services/PlayerSaveService.ts:1282）。
  自我推翻：舊分頁一旦存過檔就會被擋畫面（SavePausedHint.ts:91-98），但 localStorage 暫存不受版本戳保護，存檔前即已清掉；舊分頁自己那場也存不進去。

C【中】分頁已被接手，之後它打贏：仍呼叫抓敵將，才顯示「本頁不結算」。
  重現：onBattleSettling 回 false＋player-win → _captureEnemyGeneral 呼叫 1 次（實跑，抓將本體以替身計次）。
  檔：battle/views/BattleUIBridge.ts 的 _writeBackBattle：抓將在 `const settled = this.onBattleSettling` 之前；core/managers/GameSession.ts:5853-5856 會存檔。
  自我推翻：新分頁若已先存檔，舊分頁存檔被版本戳擋下，無害。若舊分頁先贏（新分頁未存），推論：俘虜入檔、新分頁反成過期而結算存不進；重開重打可能遞補抓第二人（未實跑）。

已排除：(1) 中途關閉再接，兵糧/兵力打完才扣、battleId 去重，未見重領或重扣。(2) 連續中斷：第 3 次收掉、不卡死、不扣兵糧（既有 SortieResumeV65 測試涵蓋，本次只讀未跑）。
設計提醒（非缺陷判定）：載入中連關 2 次即可免損脫離敗局；攻城戰壽命已扣不退，而「連續開不起來」提示沒講（BattleResumeSession.ts:81、102-108）。

# 戰鬥暫存 驗收清單（查核時間 2026-12-27 台北約 13:45）

## 現況
- 產品碼（origin/cloud/stack-1228-b 48fb73563）：**沒有**續戰。`core/systems/BattleSnapshot.ts`、`OfflineBattleSnapshot.ts` 是戰績／戰報，不能續打。
- 剛交 core：origin/cloud/A-sim e8c9244ab `docs/patches/battle-resume-core-1228a.patch`（底 46e1aea8f）。**尚未套用、畫面未接**（預定今天 18:30）。
- 做法：記操作＋重播。存 localStorage 另一把鑰匙 `3klife.battleResume`；掛紀錄器時寫一次、之後每一步寫；清除時點＝畫面層呼叫 `recordBattle` 時（只寫在註解，未實作）。
- 丟棄條件：壞檔／版本／超過 24 小時／存檔指紋不同。需求：mailbox/to-cloud/20261227-1640。
- 代號：J=`battle/shared/BattleJournal.ts`、R=`core/systems/BattleResume.ts`（補丁套用後行號）；其餘為 stack-1228-b 的 `assets/scripts/` 行號。
- 驗法：【控】真 BattleController（照補丁 `tests/BattleResume.test.ts` 的 setup/run，重建 services＋控制器）；【控＋畫】再加真 TurnFlowManager／BattleUIBridge＋假畫面元件（參考 tests/TurnFlowDuelStuck.test.ts）；【機】只能實機。
- 共同判定：`battleStateDigest`＋下一批亂數＝沒中斷的對照組。digest 不含狀態異常、士氣、冷卻（J:45-58），驗收要另外比這三項，或再打 3 回合比結果。

## 驗收項目（步驟｜預期｜自動驗｜風險）
- [ ] **1 半回合（我方已動）**：部署一隊、放一招後重開｜兩個動作都在，部署次數／糧／SP 不回復，仍是我方回合｜【控】逐步切點全掃（每個 op 後各斷一次）｜只記清單內方法（J:17-27），畫面另呼叫改狀態的方法就會漏
- [ ] **2a 對手回合**：分別斷在 resolvePlayerTurn 後、resolveEnemyTurn 後｜自動補完敵方回合一次，不重跑、不跳過｜【控】補丁已有；【控＋畫】補做順序｜R:81-90 只回報缺哪步；正常流程中間還有 checkDuelChallenge（battle/views/TurnFlowManager.ts:213,225），接回漏叫就少一次單挑與一次擲骰
- [ ] **2b 敵方回合丟例外後重開**｜照當時吞掉、結果一致｜【控】注入丟錯｜J:93-96
- [ ] **3a 單挑選擇窗開著**重開｜重開同一個窗、同勝率、同敵方意向；不可當作避戰｜【控＋畫】｜pendingDuelChoice 要由畫面層重開（R:11）
- [ ] **3b 按了「單挑」、演出前／中**重開（高風險）｜單挑必須照樣結算｜【控】只做 takeDuelChoice 就斷 → 接回後檢查雙將血量｜**takeDuelChoice 與 resolveDuelChallenge 是兩步**（battle/controllers/BattleController.ts:3065,3043；BattleUIBridge.ts:486-494）。斷在兩步之間，pending 已空、R:81-90 也不處理，單挑會消失＝可靠重開避戰
- [ ] **3c 單挑演出中（已結算）**重開｜不重打、不重扣血、名聲／斬將紀錄保留｜【控＋畫】比 duelOutcomes、generalCaptures｜靠事件收集（BattleUIBridge.ts:2187-2189），監聽掛好前重播就遺失
- [ ] **3d 自動代打單挑的停頓中**重開｜依存下的代打設定處理，或改問玩家｜【控＋畫】｜TurnFlowManager.ts:703-719
- [ ] **4a 結算窗、已呼叫 recordBattle**重開｜不再詢問續戰；獎勵、經驗、軍糧、精力只算一次｜【控＋畫】入帳前後比存檔快照｜`_lastBattleClaimId` 只在記憶體（core/managers/GameSession.ts:1172,11212-11216），重開擋不住，全靠清鑰匙
- [ ] **4b 清鑰匙與存檔之間**殺掉頁面（高風險）｜二擇一：已入帳或可完整重結；不可兩者皆無、也不可半套｜【控】讓 save() 掛住／丟錯後重建 session｜recordBattle 分多次存檔（GameSession.ts:11301,11307,11408）；先清後存＝敗仗消失
- [ ] **4c 清完又被寫回**（高風險）：撤退或回合中分出勝負｜鑰匙保持空白｜【控＋畫】結束後讀 storage｜BattleEnded 在呼叫內同步發出（BattleController.ts:2816），清掉後 J:92-96 的 finally 又呼叫 onStep 寫回；onStep 須判斷已結束
- [ ] **4d 勝負已定、尚未入帳**（等最後一擊）重開｜接回後直接進結算一次，掉寶相同｜【控＋畫】比 victoryRewards｜BattleUIBridge.ts:2455-2461；rewardSeed 是私有欄位且開場重抽（:388,:2200），畫面層要能寫回 setup.rewardSeed
- [ ] **5 換存檔**：打到一半→匯入別的檔／開新遊戲→重開｜舊暫存丟棄並說明，新檔兵糧名冊不變｜【控】startNewGame、importSave 後 readBattleResume｜**指紋只有季、主將、進度、兵、名冊（R:59-63），兩個新局同樣開場會撞號**。建議加存檔唯一碼，且新局／匯入時直接清鑰匙（core/services/PlayerSaveExport.ts:115、GameSession.ts:5277）
- [ ] **6a 時鐘往後**超過 24 小時｜不接、退兵糧、說清楚原因｜【控】now 傳 savedAt+TTL+1｜R:108；改鐘即可無損丟掉必敗局（見待確認 A）
- [ ] **6b 時鐘往前**（savedAt 在未來）｜有定案行為（建議照接但不重設期限）｜【控】now = savedAt−1 年｜R:108 差值為負，永不過期
- [ ] **7a 兩分頁**：A 打到一半，B 開遊戲接著打｜只有一頁能繼續；另一頁鎖住或提示｜【控】兩組 session 共用同一 storage；【機】真分頁與 iOS 背景分頁｜全庫沒有 storage 事件／鎖；R:66-78 直接覆寫
- [ ] **7b 兩分頁**：B 結算後回 A 繼續打完｜A 不可再入帳，也不可用舊存檔蓋掉 B｜【控】同上｜claimId 不跨分頁（GameSession.ts:1172）；A 的 onStep 會把鑰匙寫回
- [ ] **8a RULE_VER 改了**｜不接、退兵糧、說原因｜【控】ruleVer+1｜R:104
- [ ] **8b 只改戰鬥碼或數值配表**｜重播對不上時不接、亂數還原、不扣不賞｜【控】改一個傷害參數再重播｜**RULE_VER 指紋不含 battle/ 與 core/systems**（tools_node/rule-ver-fingerprint.js:31），版本判定攔不到，只靠 digest；digest 沒含的欄位可能悄悄不同
- [ ] **9a localStorage 滿**（setItem 丟錯）｜戰鬥不中斷不卡；舊暫存不可讓人回到較早狀態｜【控】假 storage 丟 quota｜R:75 清掉舊的＝之後重開無損脫戰；清也失敗（R:94）則留舊進度＝悔棋
- [ ] **9b 壞值**：半截 JSON、`{}`、ops 含未知方法名、rng 非整數、被改參數｜不當機；丟棄並清鑰匙、只提示一次｜【控】逐一餵入｜R:92-110；清鑰匙要由畫面層做
- [ ] **9c 超過 200KB**（長局／代打）｜上限內；超過時有提示｜【控】跑 40 回合量大小與每步寫入耗時；【機】卡頓｜R:70；每步整包 stringify＋sha256（J:45-58，回報最大 85KB）
- [ ] **10a 撤退後**重開｜不詢問；撤退損失只扣一次｜【控＋畫】｜同 4c；BattleUIBridge.ts:2381
- [ ] **10b 按「放棄」**｜接回後走撤退結算，有損失；放棄中途再重開仍不重扣、不免扣｜【控】retreatBattle＝enemy-win（補丁已有）；【控＋畫】入帳｜重播失敗時放棄走哪條路未定
- [ ] **10c 極速決戰**後重開｜不可回到打之前｜【控＋畫】｜不經控制器，要另外清（R:14）；勝負用 Math.random（BattleUIBridge.ts:2264），沒清就能重抽
- [ ] **11a 亂數重現**：同一點重開 10 次，下一招命中／暴擊／逃脫／敵 AI／掉寶全相同｜【控】多切點＋比後續亂數｜J:85,131；出口在 runtime/BattleCombatResolver.ts:109、BattleGeneralDuelFlow.ts:386,595
- [ ] **11b 重開後改偏好**（委任、代打、速度、語言）再接｜結果不變｜【控＋畫】｜R:9 要求從 setup 帶回；缺糧折扣、出征支援同此
- [ ] **11c 守城保底步兵、免費重打關**中斷再接｜保底券不多發、免扣身分不變｜【控】守城局｜battle/views/BattleScene.ts:769
- [ ] **12 實機**：iPhone 13 打到 10 回合以上滑掉分頁／被系統回收｜跳「接著打／放棄」大按鈕，四語正常，重播 3 秒內｜【機】｜畫面未做；重播時特效、音效、飄字不可整批爆出

## 需要總 PM 確認的設計點
- A. 過期／版本／壞檔「退兵糧、不算敗」與「不可無損離開」衝突：改鐘、清鑰匙、等改版都能躲敗仗。是否接受？
- B. 攻城主將壽命出征即扣、作廢不退（A 線已回報）。
- C. 兩分頁由誰贏：建議後開者接手，寫入帶分頁代號，代號不符的舊頁停手。
- D. 匯入「同一進度的舊備份」後可否接舊暫存（目前會接）。
- E. 進大廳前就必須詢問（重播會把亂數源撥回，R:13）。

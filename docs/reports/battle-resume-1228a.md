# 戰鬥中途暫存 core 第三版（底 stack-1228-b e6f776bf6）

**結論：每場有編號、掉寶種子由存檔亂數推出、打完的場接不回來、規則版號不同即丟。多一個選填存檔欄位 `lastBattleClaimId`（伺服器同步白名單一併加了，不升 SAVE_VERSION）。畫面由 E 做，這支本身玩家用不到，沒實機。**

補丁：`docs/patches/battle-resume-core-1228a.patch`（取代第二版）

## 第三版介面（相對第二版）
- `session.nextBattleSeed()`：開戰準備時取，當掉寶種子（含重打）；`battleClaimId` 照舊 `battle-${種子}`。
- 快照多必填 `battleId`。
- `readBattleResume(storage, now, RULE_VER, saveKey, session.lastBattleClaimId)`：已結算回 `discard/settled`。
- `recordBattle` 把已結算編號跟結算寫進存檔；主將不在名冊那條路改成全部入帳完才存一次。

## 還沒做到
- 要等 E 把 `BattleUIBridge` 的隨機種子換成 `nextBattleSeed()` 才防得住重開重抽。
- 戰鬥中若有別的存檔（戰功、戰場橋接各一處）把亂數推進了，之後暫存作廢（過期、換版）再開新場，種子會不同。
- 結算途中的領獎若內部自己存檔，編號會先落盤；剛好在那一瞬間關掉會漏掉後半的獎勵（不會重複領）。

## 給畫面層
- `battleResumeSaveKeyOfSession(session, leadId)`：寫入與讀取都用它。
- `BattleJournal.flush()`：只在記憶體的旗標變了（免費重打）時重寫。
- 接線要守的事：
  1. 開戰準備前記亂數起點；接續時寫回，失敗要寫回原值。
  2. 事件監聽與 `openDeputyAutoCast` 做完才重播／掛紀錄器；自動代打的開啟移到之後。
  3. 委任、免費重打、缺糧折扣、掉寶種子、出征支援放 `setup.extra` 帶回。
  4. 重播後清排隊演出與陣亡殘影；單挑要重開窗；半回合先問單挑再補完敵方回合。
  5. 呼叫 `recordBattle` 時清暫存；重播中就結算掉的不可再掛紀錄器。
  6. 再戰另掛新紀錄器；返回大廳要清；首戰教學／QA／預覽不暫存；詢問窗玩家繞不過。

## 數字
- 12 關代打 48 場（種子 900、901）重播全同；最長 31 回合重播最慢 48ms（電腦）；暫存最大 85KB。
- 紀錄器不另存第二份大物件：寫入時才組字串，寫完即丟。
- `lastBattleClaimId` 測試：舊存檔缺欄照常讀、存檔版號不變、只記最後一場。同步白名單：`server/schema/sync06-patch-whitelist.ts:99`（根鍵清單加 `lastBattleClaimId`）、`:340`（型別表 `string`）。
- 全測 23401 過、2 紅（版內政策檔、新框美術缺檔，原有）。tsc 過；型別全檢與乾淨底相同；RULE_VER 指紋一致；api-bypass 不增。
- 三種特殊情況是在控制器層用固定腳本對照，不是實際關卡。

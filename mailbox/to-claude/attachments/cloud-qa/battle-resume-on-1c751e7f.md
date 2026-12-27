# 開關改 true 的獨立驗收（wt-on 1c751e7f6d＋本機 BATTLE_RESUME_DEFAULT_ON=true）

## 結論：可開（程式面沒找到一般操作會踩到的擋住項）。公開前要做下面三件
1. 改三條預設值測試，否則全套紅：tests/BattleResumeFix.test.ts:97、:109，BattleResumeFix2.test.ts:99。（實跑）
2. 圖檔：本工作樹 60 個 png/jpg 只有 .meta 沒本體，全套 5 紅（大廳底圖 lite、npc_01 頭像、hall-bleed、虎符白框、立繪清單過期）。與開關無關；出包要確認帶了二進位檔。（實跑；出包流程沒驗）
3. 引擎＋真機做一次中斷接回（含阿米免費重打、結算後立刻關頁）。本次沒引擎、瀏覽器、真機、真 IndexedDB。

## 全套（實跑）
23780 過、8 紅、4 略過；tsc 0。紅＝3 條因開關改 true（上列 1）＋5 條缺圖（上列 2），沒有其他。

## 實跑通過（真 GameSession／紀錄器／BattleUIBridge 結算＋記憶體存檔、假 localStorage、假領獎；臨時測試已刪）
- 打 0/1/2/4 回合後重開接回：戰場摘要、亂數狀態相同。
- 勝／敗／平結算：編號與獎懲一次落盤後才清暫存；逐寫入點切斷沒有遺失或半套（領獎正常回來時）。
- 再戰：上一場未落盤時 replayGate 不放行、暫存保留（舊缺口已修）；載入失敗不再誤判另一分頁、可再按（已修）。
- 兩分頁：舊大廳出征被擋、暫存保留；接手後舊頁結算 0 次寫入、再戰被擋。
- 舊存檔無新欄位、舊 ruleVer／舊版本／壞 JSON 暫存：各提示一次後清掉；殘留分頁鎖不擋新場。
- 換季時暫存仍在：回報 save-changed 後丟棄（不扣兵糧，等於免打這一場）。
- 盟軍結算併入同一次落盤（舊缺口已修；BattleUIBridge 既有測試＋讀碼）。

## 仍在的窄窗缺口（不擋；需領獎卡住或寫檔失敗）
A. 未修：結算窗「返回」不等落盤（ResultPopupComposite.ts:1128）；大廳 check 看記憶體的已結算編號就清暫存（BattleResumeSession.ts lobbyBattleResumeCore.load；GameSession.ts:11486）。
   重現：領獎不回來→返回→關頁→磁碟沒編號、暫存空，整場遺失。（實跑）正常本機領獎是毫秒級。
B. 未修：壓存檔 5 秒逾時（GameSession.ts:11438-11449）只寫編號不寫獎懲；關頁重開判「已入帳」清掉。（實跑）
C. 未修：寫檔失敗後回大廳，暫存被當已入帳清掉；按再戰則被新場覆蓋。（實跑，模擬丟錯）
建議修 A～C：只有「落盤成功」的編號才可清暫存。

## 只讀碼
- LobbyScene.ts:9756 _resumeYearEndRollover 不看 _battleResumePending；需要「年終守城後、自動換年前又開一場並中斷」才撞到，沒找到實際走得到的路。
- 戰功賞銀在清暫存後另一次存檔的可能：去重鍵防重複；兩次存檔間關頁只會少、不會多（BattleFeatsDirector.claim）。本次沒能實跑到賞銀入帳。
- 阿米免費重打券與暫存是兩次寫入（AmiDefeatTutor.ts AmiFreeRetryRunner），毫秒窗，沒實跑中斷。

## 沒驗
BattleScene.start 本體、同步伺服器／換裝置、單挑與首敗援兵演出中斷。

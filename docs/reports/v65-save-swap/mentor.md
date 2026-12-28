結論：v65 候選 dbdc9a63e5 對師徒存檔（傳道、待領師傅、導師引導旗標）讀入→存→再讀逐欄比無欄位消失、值不變（違規 0）；學府師傅未造出。
查證（v64 ae06a01459）：
- 傳道 legendaryMentoringUsedIds：存檔型別 PlayerSaveService.ts:266，寫 GameSession.ts:11452，讀 :11908。
- 待領師傅 gachaMentorJournal：型別 PlayerSaveService.ts:406，真方法 queueGachaMentorDraw GameSession.ts:10589，寫 :11537，讀 :11940。
- 導師引導 resources.mentorGuideDone／mentorUnlockPromptShown：型別 PlayerSaveService.ts:436，真方法 markMentorGuideDone :11308、markMentorUnlockPromptShown :11299，寫 :11480-11481，讀 :11981-11985。
- 學府師傅：academy（PersistedAcademyRecord，PlayerSaveService.ts 約 :411）內才有 schoolMentorBond；需完整修業紀錄，本次未造，現有 y* 檔 academy 皆為空。
- MASTER_STUDENT：只是靜態史實關係型別 KinRelation.ts:15，無存檔欄位，與上一版 README 說法一致。
做法：n5/swap.ts 加 mentor 模式（真方法＋傳道 id 腳本寫入，同 enrich），由 saves/y05.json 產出 n5/saves/m05.json（傳道 2 人、待領師傅 18 筆）。
結果：run.sh 指向 dbdc9a63e5 工作樹、SAVES_LIST=m05：主將 zhang-fei 可出戰 23/23，違規 0；命中的只有既有 ALLOW 三類（趙雲數值、天下欄位）。
結果檔：/tmp/claude-0/s/290967889439/scratchpad/out/n5/o/dbdc9a63e5/result.txt
未做：v64 基準自測；無引擎、無 UI、未驗換季續玩。
原 out/swap/ 未動；臨時工作樹與 node_modules 連結已移除。

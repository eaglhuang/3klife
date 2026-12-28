# 半套存檔修正（基底 dbdc9a63e5，補丁 out/pay/fix.patch）
- 目標／稱號／歲末獎勵：遊戲的 api 外層對 reward.claim／roll 壓住存檔（ServiceLoader＋SavesHeld.ts），入帳與發放紀錄同一筆；不改 localserver／shared／RuleVersion。
- 行會雜差：LifeWorkDesk 工錢＋季次數同一筆。街上初見：好感＋兩記號同一筆。首年目標／典禮時刻：入帳＋已領＋不計年收入同一筆（fix3、fix1）。
- 基底沒有 holdActionSaves：照 origin/cloud/stack-1230-a 同寫法補進 GameSession、SavesHeld.ts 同檔；日後合併會撞 RewardCommands 的同類改法（兩層並存無害）。
- 紅→綠：拿掉修正時新測試 5 敗（雜差、reward.claim、初見、時刻、目標），修後全過。寫檔失敗案例：修後不留「有記號沒錢」。
- tsc test 0 錯；assets/scripts TS2304/2552＝0。
- 全套：24008 過、4 略過、5 失敗；基底全套同樣 5 失敗（FirstYearEntrust 1、i18n 2、SeasonInterrupt 2，後者單跑會過）。
- 限制：無引擎、未實機驗；舊檔已重複領的不追回；SavesHeld.ts 的 .meta 待 Cocos 產生；未重跑 out/n2 中斷腳本。

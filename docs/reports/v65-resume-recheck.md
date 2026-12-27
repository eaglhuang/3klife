不擋公開
# v65 重驗（wt-v＝afb3bd1a95＋e.patch）
實跑＝真 GameSession／大廳 check／結算窗與橋接方法／SceneManager＋假 localStorage、記憶體存檔、假領獎。沒引擎、真機、瀏覽器、真 IndexedDB。臨時測試已刪，沒改原始碼。10/10 案例無失敗（結果看輸出值）。

## ① 勝新關＋寫檔失敗：通過（實跑）
- 寫失敗→check 回 none、暫存在、磁碟 0；舊檔重開→ready；重結後通關 1 筆、暫存清（BattleResumeSession.ts:60-65,75）。
- 不關頁，由 save／大廳快速戰鬥／換季／flush／check 各自觸發下一次寫入：各寫一次，check 回 none、暫存清、不重複。
- 寫成後、大廳清暫存前就關頁：重開回 none、清掉、通關仍 1（BattleResume.ts:153 先判 settled 才比指紋）。
- 邊角（讀碼）：一直寫不進時按出征，紀錄器拒開、無說明彈回大廳（BattleResumeSession.ts:157）。

## ② 結算不回來：通過（實跑；畫面與按鈕是假的）
- 返回／再戰／阿米重打／switchScene(大廳,戰場,登入) 都不放行；提示無按鈕，預設 20000ms（測試用 20ms 觸發）。回來後提示銷毀、可切場景（SceneManager.ts:34）。
- 讀碼：擋住期間的轉向重載會被丟掉（OrientationManager.ts:134）。

## ③ 正常流程誤擋：未發現
- 實跑後計數皆 0：勝、敗、平、"retreat" 字串、免開盤、守城、同場並發 3 次、重複呼叫、寫檔失敗、早退補寫丟錯、結算中途丟錯。
- 讀碼：撤退走結算窗、不同步換場（BattleUIBridge.ts:2432）。阿米免費敗在 recordBattle 前早退，不加（BattleUIBridge.ts:2964）。盟軍併在同一次結算。直接換場時計數 0。
- 加減點（GameSession.ts）：+1＝11437；-1＝11439（同 epoch 才減）；歸零＝11508（_dropBattles，呼叫處 5460 開新局、12660 applySnapshot）。讀取：11463、ServiceLoader.ts:140、BattleUIBridge.ts:2912。

## ④ 開新局：通過（實跑）
卡住時 save 不落盤；startNewGame 後 save 寫 1 次；舊結算晚回，計數 0、編號仍 null。

## 上一輪第 2 項 `_backRefused`：只修一半（建議順手修，不擋）
- ResultPopupComposite.ts:1122 在 _onAfterBuildReady（1096，建窗一次），不是每場；再戰 1157 有清，阿米免費重打（_onClickAmiRetry）沒清。
- 實跑方法：返回被拒→阿米重打→下一場結算未回時按返回，直接 hide＋back（略過等待）。switchScene 會擋，結算窗已收、人留在戰場。
- 條件窄（先寫失敗、再用免費重打、又搶按）；讀碼：再按撤退可叫回結算窗（BattleUIBridge.ts:2422-2425），未實跑。
- 修法：在 showResult（596）或 _onClickAmiRetry 歸零。

## 上一輪第 3 項 盟軍 id：已處理（實跑）
歷史滿 12、同季同國兩場：id 不同，邦交 10→18→26（GameSession.ts:3273）。

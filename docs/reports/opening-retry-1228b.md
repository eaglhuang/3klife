# 第一年開局失敗可重試（opening-retry-1228b.patch）

底：cloud/stack-1228-b a7d55c6cc。總PM 尚未點頭，先放著。無新 .meta；新增檔 tests/OpeningRetry.test.ts。

## 問題
startWithoutDraw() 回 false 時只跳提示，畫面沒有可按的東西。另外重現到：開局進行中再叫一次開場，會同時跑兩次開局。

## 改法
- 失敗出共用確認窗（showConfirmModal），只有一顆「重試」；按下才再開局，再失敗就再出一次。
- 開局中與等重試期間，重複叫開場不動作；不重複開局、出窗、存檔。
- 翻譯用既有鍵：ui.retry、ui.battle_resume.failed（「剛才沒有成功，請再試一次。」）。沒有申請新鍵；後者掛在戰鬥接續的鍵名下，若要獨立鍵名再改。

## 驗過
4 條測試，未修版全紅、修後全綠；tsc 0；全套 23617 過、4 紅（缺圖／圖清單三支＋tally_frame_white，本支沒動圖）；api-bypass、ui-selfdraw 不增。

## 沒驗、沒做
- 沒在引擎、瀏覽器或手機跑過；確認窗實際有沒有蓋在開場畫面之上沒看過。
- 開局超過等待上限後才失敗的情況（畫面已往下走）不在本支。

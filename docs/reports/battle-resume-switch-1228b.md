# 戰鬥暫存總開關，預設關（battle-resume-switch-1228b.patch）

底：cloud/stack-1228-b 43dab25964（a7d55c6cc 上也套得上、tsc 0、本支新測試過）。

## 開關關著（預設）
- 不寫、不讀、不掛分頁鎖、不出任何接續畫面；大廳啟動時清掉舊暫存與舊分頁鎖。
- 掉寶種子、副將開場放招、自動代打開啟時機、再玩一次都走原本路徑；存檔不寫 lastBattleClaimId。
- 預覽：網址加 ?battleResume=1。
- 開關位置：assets/scripts/core/config/BattleResumeSwitch.ts。

## 教學戰
沒掛過分頁鎖的紀錄器不受鎖影響（tests/BattleResumeSwitch.test.ts 第一條）。

## 驗過
43dab2596 上：tsc 0；全套 23461 過、1 紅（tally_frame_white 缺檔，原有）；api-bypass、ui-selfdraw 不增。

## 沒驗
沒在引擎、瀏覽器或手機跑過。其餘驗收項目（單挑、戰功、極速決戰）不在本支，開關打開前仍有那些問題。

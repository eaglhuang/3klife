# 戰鬥暫存修正（battle-resume-fix-1228b.patch，含極速決戰那支，取代 battle-resume-quick-1228b.patch）

底：cloud/stack-1228-b 26b1d33219（43dab2596 上也套得上、全套過）。出巡名單另一支，不在這裡。

## 對照 D 的驗收
| # | 修法 |
|---|---|
| 1 教學戰卡死 | 沒掛過分頁鎖的紀錄器（教學、預覽、開關關著）不受鎖影響 |
| 2 重載跳過單挑 | 停在半個回合時照原順序：判單挑→敵方回合→判單挑→收尾；單挑窗沒關不往下，期間不能按結束回合；已判過的不重問 |
| 3 戰功歸零 | 接著打時等戰功目標表載完才重播 |
| 5 極速決戰重抽 | 勝負決出後、公布前寫進暫存；接回照同一份，不重擲、不再扣次數 |
| 6 總開關 | core/config/BattleResumeSwitch.ts，預設關；網址加 ?battleResume=1 開 |

④（結算中途關頁漏領）在 GameSession，隊長指派 A，本支沒改。

## 開關關著時
不寫、不讀、不清暫存、不掛鎖、大廳不詢問；掉寶種子回到原本的隨機（newBattleRewardSeed 恢復）；副將開場放招、自動代打開啟時機、再玩一次都走原本路徑；存檔不寫 lastBattleClaimId（GameSession 一行）。

## 動到別人的檔
- GameSession.ts 一行（存檔欄位受開關控制），A 改 ④ 時注意。
- tests/BattleResume.test.ts 兩條存檔欄位測試改成先打開開關。
- 戰場檔與 fix/battle-mem-1227（05640ca945）沒有重疊檔。

## 驗過
- tests/BattleResumeFix.test.ts 前五條修之前紅、修之後綠（網址參數那條是新模組本身）。
- 在 43dab2596 上：tsc 0；全套 23465 過、1 紅（tally_frame_white 缺檔，原有）；api-bypass、ui-selfdraw 不增。

## 沒驗
- 沒在引擎、瀏覽器或手機跑過；戰場場景接線只有型別與原始碼檢查，單挑補判用假畫面測順序。
- 重播對不上時暫存照舊丟掉，已決出的極速決戰結果也跟著沒了。

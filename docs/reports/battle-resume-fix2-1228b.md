# 戰鬥暫存開關打開前四項（battle-resume-fix2-1228b.patch）

底：cloud/stack-1228-b a7d55c6cc（已含 fix）。無新 .meta；新增檔只有 tests/BattleResumeFix2.test.ts。

| D 重驗 | 修法 |
|---|---|
| 雙分頁重抽極速決戰 | 建紀錄器掛鎖後重讀本機最新暫存；暫存已不在就不接。另外，被接手的分頁按極速決戰不擲、不扣次數，直接提示（D 列的時序靠這條擋） |
| 自動代打接回遇單挑停擺 | 補完敵方回合後重排代打 |
| 放棄留下單挑窗 | 放棄與已決出勝負都不補回合、不開單挑窗 |
| 正式版可用網址開 | ?battleResume=1 改走既有 previewSearch()，只有 cc PREVIEW 有效 |

## 注意
- 網頁測試包不是 cc PREVIEW，從此無法用網址開；要在測試包開，得改 BATTLE_RESUME_DEFAULT_ON。

## 驗過
五條新測試先紅後綠；tsc 0；全套 23618 過、4 紅（缺圖／圖清單過期三支＋tally_frame_white，本支沒動圖）；api-bypass、ui-selfdraw 不增。

## 沒驗、沒做
- 沒在引擎、瀏覽器或手機跑過。雙分頁是用紀錄器與假畫面測。
- D 表中第 3 項附註（戰功目標表載入失敗仍歸零、永不回來則卡住）不在指派的四項，沒改。
- 第 ④ 項（結算中途關頁漏領）是 A 線。

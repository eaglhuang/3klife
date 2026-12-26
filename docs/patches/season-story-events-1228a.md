# 一次性季事件框架（season-story-events-1228a）

基底 origin/cloud/stack-1228-a @ 1a11c96c4d。套用 season-story-events-1228a.patch。R 編號：派工未給編號。

## 做了什麼
- 資料：assets/resources/data/season-story-events.json（enabled:false，總開關）。
- 示範 2 列：CL-03（6 年冬，需張飛）、CL-63（8 年冬，不需武將）。年季照 32 季表。
- 邏輯：core/systems/SeasonStoryEvents.ts；GameSession.advanceSeason 放進 payload.storyEvents。
- 大廳：結束本季與快進都排進 LobbyEventModals 共用佇列（新種類 story-card，排在領獎後、季事件前）。
- SeasonStoryHost 已登記到 SeasonEventHost 的各名單（轉向重排、彈窗層序、來訪讓位、整頁閘、橫直分級、playtest 殘窗），有測試鎖住。
- 快進（SeasonFastForward）遇到小卡就停，提示「有新的見聞」（翻譯鍵 ui.season_story.fast_forward_reason，缺翻譯用同一句）。
- 彈窗沿用共用 EventModalView，新增只有文字按鈕的版型（1 或 2 鈕）。沒用成長小事彈窗，因它綁孩子頭像與五維效果。

## 加一條線索
在 events 加一列：id、clueId、year、season(1春～4冬)、generalIds（依序取第一位在名冊者，空陣列＝不需要）、titleKey、bodyKey；
二選一另給 optionAKey＋optionBKey（本版沒有任何效果，也不記錄選了哪個）。文字鍵另開 i18n-requests。

## 行為與限制
- 沒加任何存檔欄位。只在「過季進到該年該季」觸發，季數只前進所以天然一次。
- 小卡還沒看就關遊戲：錯過就沒了。開總開關時已過那一季的存檔：看不到。
- 讀回較早的存檔或開新局，到該季會再出（本來就是重玩那一季）。
- 武將離世、退隱（教官卡）、被擒算不在名冊，該條跳過、不補出。
- 除錯指令（DevDebugHost）直接過季不會跳小卡。
- 翻譯表沒收到鍵時顯示佔位字（例「（線索 CL-03 文字待寫）」），不顯示鍵名。開總開關前要先換成正式文字。
- 內文框短，長文字會縮字或裁切；正式文字到了要看實機。
- 總表寫 CL-03「第 2 年」、CL-63「第 1 年」，本版照 32 季表排 6 冬、8 冬。

## 文字
i18n-requests/season-story-events-1228a.json：4 鍵佔位字＋快進停因 1 鍵，note 附總表描述供 Antigravity 改寫。收起鈕沿用 ui.season_digest.btn_ack。

## 驗證
- tsc -p tsconfig.test.json：0 錯。i18n-requests-check：OK（警告皆為他人檔案）。
- SeasonStoryEvents 12 過（突變自驗：等佇列、單鈕版型、離隊過濾、story() 進佇列、名單、翻譯鍵皆會變紅；含：某季觸發一次、換季不重複、存讀檔不重演、快進停下、佇列順序）。
- 相關既有套件（快進、彈窗佇列、大廳守衛、存檔／季結算等約 19 套，修正後再跑受影響 11 套）全過。全套 22706 過、0 紅、4 略。
- 未驗：沒開 Cocos 實機，小卡版面沒看過。

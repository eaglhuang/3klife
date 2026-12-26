# 季事件小卡：重開同季還看得到（season-story-reopen-1228a）

worktree：/tmp/claude-0/s/630551815126/scratchpad/wt-ev2（detached，未 push）
基底 origin/cloud/stack-1228-a @ 45816127bf；第 1 個 commit＝套 B-intel 的框架 patch，第 2 個＝本次增量。

## 做法（沒加存檔欄位、沒加新的本機鍵）
- 「看過」＝按掉小卡時 story.trigger SEASON_STORY_<id>，寫進既有 storyMeta.seen（同一週劇情的記法）。
  storyMeta 本來就在分片與差異上傳白名單。表內多的只是既有表裡的項目。
- 進大廳時補出「本季、條件合、還沒看過」的小卡（GameSession.pendingSeasonStories）。
- 換場、清佇列收掉的小卡不算看過；過了那一季不補。
- 加一條線索現在要兩處：season-story-events.json 一列＋story-config.json 一筆同名劇本（測試會擋）。

## 限制
- 補出看的是「現在」的名冊：過季時缺武將、同季中途才招到，重開或回大廳會出一次；反之離隊就不出。
- 按掉後存檔完成前就被強制關閉，重開會再出一次。
- 總開關打開時，停在該季的舊存檔也會看到。

## 實走工具
playtest-online.js、playtest-flow.js、portrait-shots.js 加了點掉小卡；只做 node --check，沒實走。

## 驗證
tsc 0 錯；SeasonStoryEvents 16 過；相關套件（劇情、一週劇情、大廳、彈窗佇列、快進、playtest 等約 35 套）全過。全套未跑。
突變會紅：拿掉已看過濾、收掉也記、按了不記、不看季別、大廳不補出。未開 Cocos 實機。

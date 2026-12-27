# skip-daily-loop-lines-1229a

底 6fc3cddb01（origin/cloud/stack-1228-b），提交 687a693fb4。未 push。

## 略過的 4 句（loop-text-audit 第一節，無疑義；四語版本一起略過）
1. 客棧掌櫃（innkeeper，chatty/normal/idle）：街口賣豆腐的又在吆喝了，每天這個時辰準時，比更鼓還準。
2. 說書人（storyteller，shy/normal/idle）：那邊挑擔的大哥走過，每天都是這個時辰，準得很。
3. 城門守衛（gate_guard，laidback/normal/greet）：你好，城門每天這個時辰都是這樣，沒什麼特別的事。
4. 楊儀（yang-yi，大廳 idle）：窗外那隻鳥每天同一個時辰來，比好多人都準時。
   第 4 句字面是「同一個時辰」，不是「這個時辰」，依盤點第一節列入。第二節動物習慣 7 句未動。

## 做法
- core/systems/LoopLineSkip.ts（新）＋ resources/data/loop-skip-lines.json（新）。
- core/systems/AdultGate.ts：isLineBlockedFor、isNpcLineBlocked 開頭過濾，不分年份與存檔。
- shared／localserver／nurture、翻譯主檔、存檔、RuleVersion 未改；原句資料未動。
- 重寫後放回：改原句並從名單移除。

## 備註
- zh-TW 路人平常讀 npc-pool-1217，前 3 句只在缺該檔時出現；zh-CN／en／ja 讀 npc-pool。
- 四處都還有別句。
- 既有資料缺口（與本案無關，未改）：npc-pool 四語的 innkeeper cheerful/worried、gate_guard laidback/tired 沒有 idle；zh-TW 有 1217 檔不受影響。
- tests/LoopLineSkip.test.ts 4 項（第一年、第三年、舊存檔）；tsc 0 錯。

## 全套（I18N_BASE_REF=origin/cloud/stack-1228-b）
23701 過／5 紅／4 略過。紅的都是此 checkout 缺圖（底提交的 git 裡沒有這些圖檔或只有 .meta），本案未碰：
1. GeneralArt 清單過期（圖檔與清單不一致）。
2. hall-bleed/spring-top.jpg 不存在。
3. lobby_hall_spring_bg_lite.jpg 不存在。
4. avatars/npc_01_avatar.png 不存在。
5. 虎符 tally_frame_white 框圖缺檔。
日誌：/tmp/claude-0/s/630551815126/scratchpad/wk/skip-loop-full.log

# first-year-copy-final-1228b

基底：origin/cloud/stack-1228-b dbddd3cb4f。提交：afb6947cde（worktree：/tmp/claude-0/s/630551815126/scratchpad/wt-copy，未 push）。

## 內容
- 六句定稿寫進 i18n-requests（PROG-ten-after-turban-1228b、PROG-winter-raid-1228b），maxWidth 60；主翻譯檔未動。
- 祖茂三句有掛點（FIRST_YEAR_ZUMAO_CARD.lineKeys），另加內建中文 lineZh。
- 阿米 arrive/open/done 三鍵在程式沒有掛點，只有翻譯申請，遊戲裡目前看不到。
- 「待寫／待写」在 I18nSystem t/tr 擋下回空字串（「待寫回」除外，主翻譯檔有正常用語 ui.academy.lineageentry.factor.rolled）；季事件小卡沒文字就整張略過、不記看過。
- tr(key, '') 缺字改回空字串（原本回鍵名，阿米名帖提示 ui.ami_bag.ami_line 會露鍵名）。
- 直接讀原始字典的 UISpecLoader.loadI18n 沒有過濾；主翻譯檔由打包檢查把關。

## 打包檢查
- 跑法：npm run check:pending-text（可加 -- --root <目錄>）；release-web-build.js、build-web.js 自動跑。
- 目前會失敗，所以併入後試玩版建不出來，直到下列四鍵寫好（i18n-requests/season-story-events-1228a.json；季事件總開關目前關著）：
  ui.season_story.cl03.title、ui.season_story.cl03.body、ui.season_story.cl63.title、ui.season_story.cl63.body

## 驗證
- tsc -p tsconfig.test.json 0 錯。
- 全套 test:unit：23374 過、1 紅（tally_frame_white 缺檔，已知）、4 略過。
- 畫面未在 Cocos 實機或預覽看過（祖茂小卡現在是旁白加三句）。

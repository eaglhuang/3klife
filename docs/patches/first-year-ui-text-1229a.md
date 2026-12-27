# first-year-ui-text-1229a

底 6fc3cddb01（origin/cloud/stack-1228-b），單一提交 a4a1e9a8de，patch：first-year-ui-text-1229a.patch。

## 改動
- FirstYearOnboardingCard：「右下「出去逛逛」進大街…」改「點「出去逛逛」進大街…」，新鍵 `ui.onboarding.first_year.action_street`＋中文後備。
- i18n-requests/PROG-first-year-ui-text-1229a.json 與 .translations.json（英日沿用現有鈕名 Go Out、街へ出る）。
- tests/FirstYearSpringStreet：斷言引導卡不含方位字。
- 引導箭頭與「前往」以節點名 StreetEntryButton 找鈕，不受文字影響。

## 查過、不改
- 二倍速「右上」、大廳引導的上方資源列／下方出征、武將、教官編組「右側卡片」、拼詩「右上韻腳牌」、首戰分直橫的部署提示：與版面相符或無法確定有錯。
- 首戰撤退提示「點上方「退出」」：手機版退出在右上選單內，方位不算錯。
- `todayThree.hint.season`、`ui.season_digest.toast` 仍寫「右下」，但程式已改用新鍵，不再顯示。
- 舊鍵 `ui.onboarding.first_year.action` 留在主翻譯檔與 PROG-first-year-spring-1228b.json，已無人引用。

## 驗證
- tsc 0 錯；i18n-requests-check 0 錯（55 警告，本次檔案無）；FirstYearSpringStreet 7/7、FirstTenMinutesFix 5/5。
- 全套（first-year-ui-text-1229a.test.log）：23697 過、5 紅、4 略。5 紅在底版 6fc3cddb01 單跑同樣失敗：
  - GeneralArt：武將圖清單過期。
  - HallFullBleed：缺 hall-bleed/spring-top.jpg。
  - LayoutPlaceholderSize：缺 lobby_hall_spring_bg_lite.jpg。
  - StreetResidentHeadArt：缺 npc_01_avatar.png。
  - TallyPanelUi：缺 tally_frame_white 框圖。

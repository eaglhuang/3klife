# 第一年文字定稿 1229-a

- 底提交：2027c60adc31314aedd24ade5d4b1121000e16c4（origin/cloud/stack-1229-a）
- 補丁：first-year-final-text-1229a.patch（24 個小提交的合併 diff，頂端 a0f49f1632）
- worktree：/tmp/claude-0/s/630551815126/scratchpad/wt-final（detached，未推送）
- 路徑省略 assets/scripts/。新鍵靠中文後備；申請在 i18n-requests/PROG-first-year-final-text-1229a.json（含 .translations.json）

## 逐條

| 條 | 狀態 | 鍵 | 檔:行 |
|---|---|---|---|
| 2 開場信結尾、鈕 | 完成 | copy.letter.opening.ending_first_year、button_first_year | ui/scenes/LobbyScene.ts:4629 |
| 2 長卷 p2、p4、寫死的鈕 | 完成 | ui.opening.intro.p2_first_year、p4_first_year、p4_button(_first_year) | core/systems/NewPlayerOpening.ts:36、65 |
| 2 歲末典禮三句 | 完成 | ui.ceremony.roast.first_year、act3.hint.out_first_year、crowd.win.3_first_year | core/systems/FirstYearText.ts:38 |
| 2 大街標題、回話鈕（含春末合併頁） | 完成 | story.first_year_meet.title_v2、ok_v2、group_ok_v2 | ui/coreux/FirstYearMeetPage.ts:54 |
| 3 託孤卡 | 底上已解決 | 無 | ff5be5a7c4 起孩子看卡後入冊，卡照出；我先關卡、再收回 |
| 8 失憶旅人句 | 完成 | first-year-skip-lines.json（四語，130 句／語） | assets/resources/data |
| 9 年關夜襲 | 完成 | story.first_year.winter_raid.due.title_v2、body_v2、plate_v2 | ui/scenes/LobbyScene.ts:9579；打贏後本來就不再擋、不再彈，補測試 |
| 10 年禮 | 完成 | year1.first.winter_gift_v2、_short_v2 | ui/core/Year1GoalsController.ts:110 |
| 11 引導卡 | 完成 | ui.onboarding.first_year.action_guild | ui/core/FirstYearOnboardingCard.ts:17 |
| 12 做完打雜不提打工 | 完成 | year1.first.season_done_worked、_short | ui/core/Year1GoalsController.ts:103 |
| 13 熟人怎麼交 | 完成 | year1.first.friend.action_v2 | core/systems/FirstYearGoals.ts:56 |
| 14 熟人 | 完成 | ui.general.ux.friend_acquaint_first_year | core/systems/FirstYearText.ts:9 |
| 15 稱號 | 完成 | year1.moment.spring.body_v2、turban.body_v2 | ui/core/FirstYearMoments.ts:27 |
| 16 免費練習 | 完成 | errand_guild_v2、summer_guild_v2 | core/systems/FirstYearGoals.ts:47、53 |
| 17 公會 | 完成 | *_first_year（地點名、管事、台詞、作息、秋冬小面板） | core/systems/FirstYearText.ts:9、I18nSystem.ts |
| 18 找份活路 | 完成 | year1.first.learn.name_v2、toast_v2 | core/systems/FirstYearGoals.ts:47 |
| 19 台詞在前 | 完成 | 無新鍵 | ui/core/SeasonStoryCardModel.ts:23 |
| 20 阿米提示 | 完成 | ui.academy.flow.enroll.ami_hint_youth | core/managers/ServiceLoader.ts（setAmiArrivalQuery） |
| 21 歲末銀兩 | 完成 | year1.moment.year_end.body_v2 | ui/core/FirstYearMoments.ts:37 |
| 22 歲末典禮 | 完成（只改目標說明） | year1.first.year_end.action_v2 | core/systems/FirstYearGoals.ts:77 |
| 23 傅彤／傅肜 | 依指示未動 | | |
| 24 城郊、黃巾夜襲 | 完成 | defend.name_v2、sortie_v2、raid.name_v2、action_v2、turban.title_v2、autumn_gate.title_v2、fast_forward_v2 | core/systems/FirstYearGoals.ts:62、69 |
| 25 打工提示 | 完成 | year1.first.work.toast_v2 | core/systems/FirstYearGoals.ts:53 |

## 做法上的判斷（請確認）

- 評審句保留原來的「評審團擦了擦眼鏡：「…」」外框，引號內一字不改。
- 第一年開場信不再接趣味台詞（其中一句是「去選一個吧。」），信停在定稿末句。
- 長卷鈕第一年用「推開大門」（這顆鈕目前畫面沒有顯示）。
- 阿米提示只接新流程開出的存檔；舊存檔維持原狀。新流程存檔任何年份入學都顯示「少年」版。
- 春末合併相遇頁的回話鈕也改「走，一起逛逛」。

## 沒寫、需作者給句子

- 第 8 條：六少年略過後各剩一句，仍是初見口吻：
  - 趙雲「看你一身風塵，想必走了不少路，辛苦了。」
  - 黃月英「初次見面，若你手上有壞掉的器械，不妨拿來給妾身瞧瞧。」
  - 郭嘉「在下郭嘉，初次見面，還請多指教。」
  - 蔡琰「初次見面，要不要先喝口茶，慢慢說你的來歷？」
  - 魯肅「初次見面，我是魯肅，有什麼缺的東西，來找我準沒錯。」
  - 孫尚香「來吧，既然碰上了，就讓本姑娘瞧瞧你的身手！」
- 第 8 條：14 位武將初見句全略過，走通用的「初次見面，請多指教。」（清單見 tests/FirstYearLineSkip.test.ts）。
- 第 6 條附帶的「這杯酒一定要乾」（需結義，第一年很難遇到）未改。
- 第 14 條：大街雙人短劇結果句「從點頭之交更近一步」未改。

## 改到 core／shared／localserver／nurture

- core/managers：GameSession、ServiceLoader
- core/systems：FirstYearGoals、FirstYearText（新）、I18nSystem、NewPlayerOpening、OpeningLetter、YearEndCeremonyRuntime
- nurture 只呼叫 setAmiArrivalQuery，檔案未改。shared、localserver 未改。
- 存檔結構、RuleVersion 與指紋、價格、戰場規則、指定不可改的檔案都沒動。

## 驗證

- tsc 0 錯；i18n-requests-check 0 錯（有警告）。
- 全套跑一次（底 2027c60adc）：23767 過、14 紅、4 略。
  - 7 紅是舊測試還在比舊鍵與舊字（FirstYearAgeText、SeasonTask×2、SpringStreet×2、SummerWinter、Walk）。已改測試並單獨重跑全過；改完後沒有再跑全套。
  - 7 紅在底上就紅：GeneralArt（清單過期）、HallFullBleed、LayoutPlaceholderSize、StreetResidentHeadArt、TallyPanelUi（缺圖檔）；SeasonInterrupt×2 單獨跑全過，在底上多套同程序跑時同樣兩條紅（畫面假節點缺方法，測試之間互相干擾）。
- 規則指紋沒有紅，不需另外升版。

全套（最終版本 a0f49f1632，底 2027c60adc）：23776 過／5 紅，皆缺圖檔或武將圖清單過期。

# 第一年三組文字對照表（commit e490c2534f，只查不改）

字數上限：只有列在 `i18n-requests/*.json` 的鍵有 maxWidth（單位依 docs/i18n-requests.md:14：全形 1、ASCII 0.5、`{0}` 1）。其餘寫「沒查到」。檔名省略 `assets/resources/i18n/` 與 `assets/scripts/` 前綴。

## (1) 開場信與開場長卷（叫玩家啟動轉蛋）

| 鍵 | 檔:行 | 現在原句（照抄） | 佔位符 | 字數上限 | 出現時機（呼叫端） | 需另開第一年專用鍵？ |
|---|---|---|---|---|---|---|
| `ui.opening.intro.p4` | zh-TW.json:749（預設同 core/systems/NewPlayerOpening.ts:34） | 白點擴散成漩渦，舊日的靈魂被吸進命盤裂口，\n轉蛋盤自遠而近飛來。 | 無 | 沒查到 | 開場長卷第 4 頁，LobbyScene.ts:6047-6048 | 否（新玩家開場只一次，不分年） |
| `ui.opening.intro.p2` | zh-TW.json:747（未直接叫啟動，供參考） | 你是不是又在回味那段三國舊作？\n遺憾，是可以被改寫的。\n我們為你備好了夢境觀測位與全息頭盔，幾位脾氣很硬、卻願意跟隨你的宿命之將，正在等你。 | 無 | 沒查到 | 開場長卷第 2 頁，LobbyScene.ts:6047-6048 | 否 |
| 長卷第 4 頁的鈕（無 i18n 鍵） | core/systems/NewPlayerOpening.ts:34 寫死 `button: '開始宿命轉蛋'` | 開始宿命轉蛋 | 無 | 沒查到 | 同上 | 不適用。這顆鈕不走 i18n，要改字得改程式，改成鍵後再依本表定字數 |
| `ui.opening.showcase.btn` | zh-TW.json:751 | 前往宿命轉蛋 | 無 | 沒查到 | LobbyScene.ts:6256，只在 isFirstYearReworkOn 為假時用 | 否（第一年流程已有下一列） |
| `ui.opening.showcase.btn_first_year` | zh-TW.json:722 | 開始第一年 | 無 | 8（i18n-requests/first-year-popup-queue-1228b.json:7） | LobbyScene.ts:6256，第一年流程用 | 已是第一年專用鍵 |
| `copy.letter.opening.body` | zh-TW.json:1131 | 信末句：準備好了，就按下：啟動宿命轉蛋。（整封信見原檔） | 無 | 沒查到 | LobbyScene.ts:4617（openingLetterText）；core/systems/OpeningLetter.ts:7 | 否（信件無年份判斷）。注意信文「就按下：XXX」要與下一列同改 |
| `copy.letter.opening.button` | zh-TW.json:1186 | 啟動宿命轉蛋 | 無 | 沒查到 | ui/core/LobbyOpeningPanels.ts:202（註解要求與信文一致）；LobbyScene.ts:4617 | 否 |
| `ui.onboarding.start` | zh-TW.json:5504 | 啟動宿命轉蛋 | 無 | 沒查到 | assets/scripts 內無引用，疑似未用 | 不需改 |

## (2) 第一年大街相遇：六少年自我介紹與回話鈕

| 鍵 | 檔:行 | 現在原句（照抄） | 佔位符 | 字數上限 | 出現時機（呼叫端） | 需另開第一年專用鍵？ |
|---|---|---|---|---|---|---|
| 六少年自我介紹台詞（每位武將 id → 句陣列） | assets/resources/data/recruit-lines/zh-TW/first_meet_protagonist.json 全檔 1–942 行 | 例：ahui-nan 第一句「你就是主角？我本來也不太愛開口，不如直接動手。」 | 無 | 沒查到（檔內只有句子） | FirstYearMeetPage.ts:25（loadRecruitLine，情境 first_meet_protagonist） | 是。同一檔也給一般武將初見用（ui/life/cocos/LifeProtoScene.ts:6244、core/dialogue/FirstMeetLobby.ts:44），改檔會連一般初見一起變；只想改六少年要另建情境或檔 |
| `story.first_year_meet.ok` | zh-TW.json:15829 | 很高興認識你 | 無 | 10（i18n-requests/six-youths-meet-1228b.json:6） | FirstYearMeetPage.ts:37（playMeet 回話鈕） | 否（流程只由 firstYearFlowConfig().youthIds 驅動，core/systems/FirstYearMeet.ts:22-26） |
| `story.first_year_meet.title` | zh-TW.json:15828 | 大街相遇 | 無 | 8（six-youths-meet-1228b.json:4） | FirstYearMeetPage.ts:54 | 否 |
| `story.first_year_meet.note` | zh-TW.json:15830 | 交情 +{0} | {0}＝STREET_MEET_FRIENDSHIP | 8（six-youths-meet-1228b.json:7） | FirstYearMeetPage.ts:39（名牌旁小字） | 否 |
| `story.first_year_meet.fallback` | zh-TW.json:15831 | 初次見面，請多指教。 | 無 | 16（six-youths-meet-1228b.json:8） | FirstYearMeetPage.ts:36（台詞取不到時） | 否 |
| `story.first_year_meet.group_ok` | zh-TW.json:12568 | 很高興認識各位 | 無 | 10（first-year-popup-queue-1228b.json:5） | FirstYearMeetPage.ts:70（春末合併相遇頁收下鈕） | 否 |
| `story.first_year_meet.group_note` | zh-TW.json:12567 | 每人交情 +10 | 無 | 10（first-year-popup-queue-1228b.json:4） | FirstYearMeetPage.ts:69 | 否 |

## (3) 歲末典禮：叫當家多帶娃、培養子嗣、酒錢

| 鍵 | 檔:行 | 現在原句（照抄） | 佔位符 | 字數上限 | 出現時機（呼叫端） | 需另開第一年專用鍵？ |
|---|---|---|---|---|---|---|
| `ui.ceremony.roast.1`（多帶娃） | zh-TW.json:2358 | 評審團擦了擦眼鏡：「差一點點就上台領靈玉了，明年記得多帶幾個娃來撐場面！」 | 無 | 沒查到 | core/systems/YearEndCeremonyRuntime.ts:107，依 `(year-1)%3+1` 輪播 roast.1～3，第 1、4、7… 年都會出現同一句 | 是。若只想第一年說「多帶娃」，要另開鍵並在 :107 加 year===1 分支 |
| `ui.ceremony.act3.hint.out`（培養子嗣） | zh-TW.json:2374 | 第 {0} 年冠軍賞將提升到 {1} 銀兩＋{2} 靈玉，多培養子嗣、累積戰功，明年再來衝榜！ | {0}＝year+1；{1}＝銀兩；{2}＝靈玉 | 沒查到 | YearEndCeremonyRuntime.ts:114（名次 >3 時）；每年都用 | 是（同上，每年共用） |
| `ui.ceremony.crowd.win.3`（酒錢） | zh-TW.json:2499；清單在 assets/resources/data/master/ceremony-crowd-lines.json:23（winRelayKeys） | {0}先預約明年的慶功宴，酒錢誰請客？ | {0}＝觀眾自稱，由 SpeakerVoice 依性別代入（見 core/systems/YearEndCeremonyCrowd.ts 檔頭註解） | 沒查到 | YearEndCeremonyPanel.ts:611 播放；玩家得獎時觀眾接力起鬨 | 是（得獎年都會播，不分年；只想第一年要另開） |

## 總結論（給總PM）

- 第一年專屬、已有鍵：大街相遇與春末相遇整組（`story.first_year_meet.*`）、`ui.opening.showcase.btn_first_year`。這些只在第一年流程出現，改它們不影響第二年以後。
- 會影響第二年以後、要另開鍵才能只改第一年：歲末三句（roast.1、act3.hint.out、crowd.win.3）。
- 六少年自我介紹台詞檔與一般武將初見共用，要只改六少年須另建情境或檔。
- 開場長卷的啟動鈕「開始宿命轉蛋」寫死在程式，不走 i18n；開場信的按鈕與信文「啟動宿命轉蛋」要同時改。

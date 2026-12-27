# 第一年手機小字總檢查（2026-12-27）

- 底：cloud/stack-1228-b 26b1d3321。補丁：docs/patches/small-text-first-year-1228b.patch。
- 所有 px 都是讀程式與版面檔推算，**沒有實機、沒有截圖**。框太小時自動縮字（SHRINK）會讓實際字比表列更小。
- 排序是依嚴重度與常看程度的主觀判斷。
- px 順序：390×844／844×390／375×667。

## 前 20 項

| # | 檔案（行號可能隨疊版漂移） | 現在 px | 什麼字 | 最小改法 | 本次 |
|--|--|--|--|--|--|
|1|year-end-ceremony-main.json:46、63（字級在 year-end-ceremony-screen.skin.json:20）|4.5／7.9／4.3|歲末典禮旁白、台詞|橫拿字 34、框加高；直拿要另做直式版面|未改|
|2|同上（獎勵、提示、略過、關閉）|4.1–5.7／7.2–10.1／3.9–5.5|典禮其他字|同上|未改|
|3|lobby-hall-screen.json:759、768|—／6.9／—|大街人物對話泡泡|字 34，泡泡框加大（要目視）|未改|
|4|同檔:795 起|—／5.8／—|「交給你／再議」|字 34、框 160×48|未改|
|5|HallStageCrowd.ts:370、440|—／9.0／—|大廳人群名牌|橫拿套最小字級，列距要一起看|未改|
|6|year1-goals-main.portrait.json|9.4／—／9.0|目標卡第一行|字 35、框高 44|**已改**|
|7|LobbyHallScreenBinder.ts（直拿名牌）|8.7／—／8.3|官職行|字 35、行高 42|**已改**|
|8|MissionBoardScreen.ts|12.0／10.6／9.5|任務卡「擅長」「可得」|字 31、框高 40|**已改**|
|9|同檔|13.0／11.4／10.3|任務難度、剩餘時間|字 31，標籤框加寬|**已改**|
|10|同檔；MissionScreenBase.ts|13.5／11.9／10.7|任務短述、資源格標題、按鈕副標|字 31，句子要縮短|未改|
|11|shop-choose-main.portrait.json|10.1／—／9.7|商城格子價格（程式已抬字級，被框高壓回）|框高 40→48|**已改**|
|12|同檔|10.8–11.8／—／10.4–11.8|持有數、提示、購買價|字 35；購買價框高 48|**已改**（分頁字未改）|
|13|shop-main-main.json:195、220|—／5.8–10.1／—|商城分頁、列名、價格、寶石數|字 34，框加高（要目視）|未改|
|14|result-popup-default.json:276、result-popup-victory.json:333|—／≤9.4／—|勝利結算等級、經驗說明|字 34（要目視）|未改|
|15|result-popup-default.json:314、victory.json:865|—／≤10.8／—|掉落物名、武將名|字 34|未改|
|16|sortie-setup-main(.portrait).json|9.4／10.1／9.0|軍師與副將技能提示|字 34–35，句子縮到 8 字內|未改|
|17|LifeSkillPracticePanel.ts:337、385 起|10.1（次要字 7.2–8.7）|大街練手藝|字 35，結果頁行距重排|未改|
|18|LifeCookingShopPanel.ts:110 起|10.1–11.6|食肆打工說明、按鈕|字 35（要目視）|未改|
|19|lobby-hall-screen.layout.portrait.json:817 起|10.1–11.6／—／9.7–11.1|直拿對話泡泡與選項|字 35，框一起加大|未改|
|20|sortie-setup-main(.portrait).json|11.6／11.6／11.1|出征空狀態、推薦理由、天氣|字 35|未改|

未改的原因：要挪版面或改句子，沒看畫面不敢動。

## 學府（不可改，只列）

只讀版面 JSON 的最小值，沒套程式覆寫，也沒確認第一年走不走得到。在 58d17ad0e 上掃的，學府改版（規則版號 42）之後沒有重掃。

| 畫面（academy-*） | 最小 px（390／844／375） | 低於 12 的數量 |
|--|--|--|
|graduation-result|7.2／7.2／6.9|13|
|midterm-progress-bar、summer-camp-select|8.7／8.7／8.3|5、27|
|knowledge-shop|9.4／9.4／9.0|20|
|outing-menu|10.1／10.1／9.7|17|
|ceremony、event、factordraw、lineageentry、reportcard、session、support-deck、tactic-replace、talentawaken|10.8／10.8／10.4|3、16、13、3、5、172、87、12、2|
|mood-hint-bar|11.6／11.6／11.1|1|
|enroll|橫拿 6.5|25|
|midterm、progress-review|橫拿 10.8|13、16|
|support-formation|橫拿 8.7|35|

## 沒查到的

- TreasuryStatusWidget 第一年看不看得到。
- 名帖（AmiLetterBag）只粗看，沒逐字確認。

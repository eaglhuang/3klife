# CL-03／CL-63 查核（origin/cloud/stack-1228-b @58d17ad0e4）

**結論：玩家目前看不到。** 總開關關著（`assets/resources/data/season-story-events.json:4` `"enabled": false`）；文字鍵也沒進 `assets/resources/i18n`，只有含「待寫」的佔位字（含「待寫」一律回空字串，`core/systems/I18nSystem.ts:130,143`），整張卡不出、不記看過（`ui/core/SeasonStoryCardModel.ts:29`、`ui/scenes/lobby/LobbyEventModals.ts:92-93`）。正式程式未見覆寫開關（`setSeasonStoryEvents` 只有定義，`GameSession.ts:1347`）。

（以下 `core/`、`ui/` 路徑皆在 `assets/scripts/` 下）

## 觸發條件
| 項目 | CL-03 | CL-63 |
|---|---|---|
| 時間 | 第 6 年冬（season 4） | 第 8 年冬 |
| 武將 | `zhang-fei` 在名冊，且未離世／退隱／被擒 | 不需要（`generalIds: []`） |
| 前置旗標 | 未查到（只有總開關與上列條件） | 同左 |
| 次數 | 看過即不再出（`SEASON_STORY_story_cl03`） | 同（`…_cl63`） |

- 時機：過季進到該季時挑出（`GameSession.ts:9941`）；該季沒看完，進大廳再補（`:1352-1363`）；過了該季不補（`core/systems/SeasonStoryEvents.ts:4-5,85-91`）。快進遇到會停（`core/systems/SeasonFastForward.ts:42`）。
- 資料：`season-story-events.json:6-7`；看過紀錄 `assets/resources/data/story-config.json:228-249`；佔位字 `i18n-requests/season-story-events-1228a.json:4-31`。

## 本卡現有欄位與內文（原樣）
欄位：`id, clueId, year, season, generalIds, titleKey, bodyKey`（`ui.season_story.cl03|cl63.title|body`）。沒有 `optionAKey/optionBKey`、`standInName`、台詞欄。

| | 標題 zhTW | 內文 zhTW | 總表描述（註記，不是顯示文字） |
|---|---|---|---|
| CL-03 | （線索 CL-03 標題待寫） | （線索 CL-03 文字待寫） | 大喝震敵時，四周揚塵隱約裂出一道霜白虎額「王」字紋。 |
| CL-63 | （線索 CL-63 標題待寫） | （線索 CL-63 文字待寫） | 烤餅攤主不自覺每次都在太陽正偏一寸時喊出完全相同節奏的叫賣聲。 |

「線索總表」原檔、CL-02／04、CL-62／64：repo 內未查到。

## 相鄰卡
同一資料表只有這兩列（CL-03 之後就是 CL-63），兩張互為相鄰，內文如上。同框架另一張是程式內建的祖茂卡（`core/systems/FirstYearFlow.ts:91-108`；第一年冬夜襲打贏後，`GameSession.ts:1356`），與本兩卡無劇情前後關係的紀錄。其後備文字：
- 標題：祖茂
- 旁白：祖茂把一個七歲的孩子託付給你，留下紅頭巾，引開追兵，從此下落不明。
- 台詞：這孩子才七歲，跟著我活不成。求你，把孩子養大。／紅頭巾你收著。哪天孩子問起我，再拿出來。／追兵我引開。別回頭，也別等我……天亮了，就往前走。

## 選項與獎勵
無選項，只有一顆「知道了」（`ui.season_digest.btn_ack`）。無任何獎勵或數值效果；按下只記看過並存檔（`SeasonStoryCardModel.ts:24-30`、`LobbyEventModals.ts:105-125`）。

## 畫面呈現（開啟且有字時）
- 大廳彈窗 `SeasonStoryHost`，排事件佇列、半透明遮罩（`LobbyEventModals.ts:88-115`）。內容：立繪（CL-03 為張飛半身像，缺圖用頭像；CL-63 無圖）、紅字標題、置中內文、底部單鈕（`ui/components/EventModalView.ts:149-186`）。
- 字數：翻譯申請 `maxWidth` 標題 14、內文 60（單位檔內未註明；程式顯示時未見依此截字）。
- 字級：標題 20、內文 18；依估算寬度縮字，到下限才換行，超出框會裁掉（`EventModalView.ts:197-198,207-240`、`core/systems/EventModalQueue.ts:133-142`）。
- 版面寬：內文框直式 336、橫式 480（設計單位，`ui/core/EventModalLayout.ts:40-62`）。
- 句數：未查到限制。`_note` 寫明「文字由 Antigravity 寫」（`season-story-events.json:2`）。

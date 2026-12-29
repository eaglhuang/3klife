# 原始碼走查：第 2～5 年每季玩家能做什麼（v66-r64）

- 底：cloud/v66-r64，commit dba52370。只查不改，數值平衡不評。
- 季序：totalSeasonsElapsed 從 0 起算，2 年春＝4，…，5 年冬＝19。
- 方法：六個系統各派一位 lite-reader（或我自己查），每格分「每年都一樣」與「這一年才有」。reader 有 10–25 輪上限，部分未完，未確認處標明。
- **待 D2 對表**：無頭模擬的實際每季跳出事件尚未拿到。對不上的地方會在 D2 結果到後另列。

## 核對過的 5 條原碼

| # | 說法 | 結果 |
|---|---|---|
| 1 | 換季入口 `GameSession.ts:11539 advanceSeason` | 正確。reader 另寫的 `:11554 _advanceSeason` 錯，11554 是註解（PROG-2-9189）。 |
| 2 | `year2-letters.json` 的 `enabled` 為 false | 正確（第 4 行）。 |
| 3 | `SeasonShowCycle.ts:23 SEASON_RANDOM_EVENTS_SHOW = false` | 正確。 |
| 4 | 官職階位：階位 1 開局開放（關係圖鑑、開獎・培育、祠堂），支援卡在階位 2 | 正確（`officer-feature-unlocks.json`，PROG-2-9187、PROG-2-10070）。 |
| 5 | `JobChange.ts:11 JOB_CHANGE_MIN_AGE = 20` | 正確。 |

## ① 16 季表

格式：**每年都一樣**（同一季每年都有）／**這一年才有**（只在該年出現，或該年第一次出現）。

| 季 | 每年都一樣 | 這一年才有 |
|---|---|---|
| 2 年春 | 季結算；推進一季；天下事件 3～6 件；諸侯提親（機率）；宣戰開放（`world-stage-tuning.json:51` startSeason=4，之後每年可用）；天下沙盤開放（`SandtableEffects.ts:63-64`，之後每年可用） | 學府結業（實走，b0d53f67）；入學步驟（只第 2 年，`FirstYearGoals.ts:83`） |
| 2 年夏 | 同春季（天下事件、提親）；沙盤 | 學府夏訓（`AcademyTrainingEngine.ts:691-699`，第 19 回合起，4 回合，推測屬第 2 學年）；入學步驟 |
| 2 年秋 | 同春季；出巡任務板（每季不同 seed，`LobbyScene.ts:3179`） | 入學步驟 |
| 2 年冬 | 年末結算、年報、榜單、典禮（`GameSession.ts:11692-11696`、`LegacyService.ts:197`）；血統與成長事件（`GameSession.ts:11732-11734`）；外交拜帖錦囊（`GameSession.ts:11827`）；提親（需成年家戶，`GameSession.ts:11808`） | 年終守城 tier1（`year-end-defense.json`，`YearEndDefense.ts:30-33`）；入學步驟 |
| 3 年春 | 同 2 年春的每年項目 | 無 |
| 3 年夏 | 同上（天下事件、提親、沙盤） | 無 |
| 3 年秋 | 同上；美女大會（`WorldStageDirector.ts:446-461`，季份秋為推測） | 無 |
| 3 年冬 | 年末結算等（同 2 年冬） | 年終守城 tier2 第一次出現（`YearEndDefense.ts:30-33`，fromYear 3） |
| 4 年春 | 同 3 年春 | 無 |
| 4 年夏 | 同 3 年夏 | 無 |
| 4 年秋 | 同 3 年秋（含美女大會） | 無 |
| 4 年冬 | 年末結算等；守城 tier2（與 3 年相同檔）；提親 | 舊地新戰 StageRematch 第一次出現（`StageRematch.ts:102`，機率，不保證） |
| 5 年春 | 同 4 年春 | 無 |
| 5 年夏 | 同 4 年夏 | 無 |
| 5 年秋 | 同 4 年秋（含美女大會） | 無 |
| 5 年冬 | 年末結算等；舊地新戰（機率） | 年終守城 tier3 第一次出現（`YearEndDefense.ts:30-33`，fromYear 5） |

補充（同樣是 2～5 年每年都一樣的內容）：
- 一般書信（拜帖）：每年一封，季份窗每年相同（第一年窗不同，不在 2～5 年）。`RivalProposals.ts:70-72`，要使者送達（`RivalProposals.ts:61`，`GameSession.ts:11828`）。季份 0 或 1 起算為推測。
- 結緣媒人備援：`BondingSuccessService.ts:76-84`，只在指定年季觸發一次，這一年才有；年季值未確認。
- 婚育：`life-bonds.json` 的 `bondsEnabled` 為 **false**，結親（`GameSession.ts:3403`）與生子（`GameSession.ts:3448`）全部關閉，2–5 年都是零。
- 打工：大多店無季／年閘門（`LifeWorkButtonPlan.ts:12-16`）；唯一閘門是行會（見下）。未成年不能去酒館（`LifeWorkDesk.ts:83`）。
- 城市建設：未找到季／年解鎖閘門（`CityDevelopment.ts:219,239-252` 只限每季活動上限）。每年可用（推測）。
- 裝備與坐騎：基礎欄預設開；進階欄要付費或成就（`GeneralBackpack.ts:5,42-50`）。坐騎是機率掉落（`mounts.v1.json:24-34`，`MountStable.ts:166-182`），無季年閘門，每年相同。
- 出去逛逛：季門檻實際上不擋。`life-street-open.json` openSeasonMin=1，呼叫端 seasonIndex=totalSeasonsElapsed+1（`LifeStreetEntry.ts:77-81`），只看首戰與家臣教學（`StreetOpenGate.ts:25-30`）。2 年起每季都在。
- 監獄：首位俘虜後才出現（`LobbyScene.ts:9134`），與季節無關。

第一年專屬（不在 2–5 年，列出以免誤用）：行會雜差（`GuildErrand.ts:14-18`，只第一年春夏）；子嗣託付幼苗（`StarterSeedlingService.ts:52`）；Ami 信（`FirstYearAmiLetters.ts:20-22`）；春季目標與首年目標（`FirstYearMeet.ts:25,33`、`FirstYearPancake.ts:45`、`Year1GoalsController.ts:95`）。

## ② 空白季與重複季

定義（T 指定）：**空白季**＝該季沒有任何「這一年才有」的內容，且主動跳出的事和去年同季相同。**重複季**＝和前一季完全一樣。

- **空白季**（依定義）：3 年春、3 年夏、3 年秋、4 年春、4 年夏、4 年秋、5 年春、5 年夏、5 年秋。共 9 格。
- 不是空白季的（有這一年才有的內容）：2 年春至冬（各季有入學、夏訓、守城等）；3 年冬（守城 tier2 首次）；4 年冬（舊地新戰首次）；5 年冬（守城 tier3 首次）。
- **重複季**：4 年春夏秋、5 年春夏秋，與前一年同季結構完全一樣。3 年春夏秋與 2 年同季不同（2 年有入學、夏訓等），所以不算重複，只算空白。
- 注意：天下事件每季從同一池子抽 3～6 件，所以「主動跳出的事」的類型每季相同，但實際件數與內容是隨機的。按定義判為空白的是類型上的空白，不是實際事件的空白。這點要等 D2 的實際結果對表。

## ③ 玩家卡住或不知道要做什麼的地方

規格有、程式沒接（或被關掉）：
1. 第二年學府四封信（2 年春夏秋冬，turn 2/11/20/29）：`year2-letters.json` enabled=false。原因：`_note` 寫「句子核准並進翻譯表前維持 false」；`i18n-requests/PROG-story-lines-1229b.json` 寫總PM 已核准 25 句，但主翻譯檔未動。這是翻譯未併入，不是程式錯。屬學府組。
2. 季事件小卡（`season-story-events.json`）：enabled=false，只有 6 年冬、8 年冬的卡，2–5 年沒有卡。
3. 季末亂數（攻城、結盟、叛變、部族劫掠）：`SEASON_RANDOM_EVENTS_SHOW=false`，不播。
4. 官職規格 §3.1 要求同階功能依天數分批開放並配引導；程式整階一次開放。
5. 婚育全部關閉（`life-bonds.json` bondsEnabled=false），規格與程式的開關狀態需要確認。
6. 成人禮另有階位 3 的入口鎖（`officer-feature-unlocks.json`），規格只寫 20 歲。

玩家實際卡住的點（推測，未實機驗證）：
7. 2 年春到 3 年之間，沒有明確的「下一步」提示；3～5 年的大多數季只靠天下事件推進。
8. 監獄要抓到第一位俘虜才出現，前期沒有提示怎麼抓（實機也因此跳過）。
9. 行會雜差只第一年可做，之後「行會」在選單裡消失，沒有說明。
10. 年終守城若無人可守，直接判失敗、民心下降（`LobbyScene.ts:10334-10348`），玩家事前沒有提示（推測）。

## ④ 空白季的補法（只用已做好但沒接進來的內容）

| 空白季 | 現成內容 | 補法 | 類型 |
|---|---|---|---|
| 3–5 年 春夏秋（9 格） | 季末亂數（`SEASON_RANDOM_EVENTS_SHOW`，已寫好） | 打開顯示開關，讓季末演出每季出現 | 需裁（會改變季末演出） |
| 3–5 年 春夏秋 | 季事件小卡（`season-story-events.json`）只有 6、8 年冬兩張 | 沒有 3–5 年的現成卡，無法補 | 不能補（需新內容） |
| 3–5 年 春夏秋 | 子嗣旁聽卡（7–9 年）、年 2 學府信（2 年） | 年份不對，不能補 | 不能補 |

補充：
- 2 年的四季沒有空白季，不需要補。
- 學府四封信只能補 2 年，不能補 3–5 年。
- 「需裁」的意思是：會改變玩家看到的內容，要總PM 決定。

## 劇情線開關（只列，不開）

來源：`i18n-requests/PROG-story-lines-1229b.json`（note：「三個開關維持 false」）。

| 檔案 | enabled | 管什麼 | 內容量 | 落點（年季） |
|---|---|---|---|---|
| year2-letters.json | false | 第二年學府四封劇情信 | 4 封，25 句（請求檔 year2_letter 25 鍵） | 2 年春、夏、秋、冬（回合 2/11/20/29） |
| child-audit-story.json | false | 託付孩子旁聽回來的季劇情卡 | 6 張（12 鍵，season_story 組） | 7 年春、7 年秋、8 年春、8 年秋、9 年春、9 年秋 |
| child-look-story.json | false | 孩子換樣子小劇情（祖念、祖晴） | 2 事件，句數未算 | 不依季，依孩子年齡 11、15 歲 |
| season-story-events.json | false | 一次性季事件小卡 | 2 張 | 6 年冬、8 年冬 |

- 「三個開關」的對應未完全確定。請求檔的句子群只對到 year2-letters（25 句）與 child-audit（12 鍵）。我推測三個是 year2-letters、child-audit-story、child-look-story，未在檔內確認。season-story-events 不在這份請求檔裡。
- 第一年初見句（first_year_meet，26 鍵：六少年 12 句＋14 位第一年初見 14 句）沒有開關，用 `youthMeetLineText`（`FirstYearMeetLines.ts:62`）與 `FirstYearMeetPage.ts:37` 的 fallback。是否顯示 fallback：推測，未實機。

## 未確認與限制

- 固定可做事項（推進一季、派人、練習、打工等）的逐季細節，未逐季確認。
- 美女大會的季份（推測秋；`beauty-contest-schedule.json` holdSeasonOfYear=3，但執行期不讀此檔）。
- 天下沙盤的開放季已確認是 2 年春（`unlockYearIndex=2`，按年）；沙盤階段 S1/S2/S3 是按武將官階，不按季（`OfficerSnapshot.ts:51-57`）。
- 出巡：黃巾與投靠的事件條件，與 `hasMetAmi` 的觸發點未確認。
- 學府夏訓是否只在第 2 學年：推測。
- 城市建設的「每年都可用」是推測（只 grep，未讀 CityEconomy 全文）。
- 子嗣起始年齡：玩家不靠這條線，只有第一年託付子，未確認其他起始年齡。
- 規格文件（季度時間時鐘、學府夏訓、年終守城戰、史境榜與典禮）只 grep 到行號，未讀全文。
- **待 D2 無頭模擬對表**：實際每季跳出的事件，與本表對不上的地方，待 D2 結果到後另列。

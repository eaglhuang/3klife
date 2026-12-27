# 未成年酒類舊清單第 1、5～8 項覆查（1228-b）

底：origin/cloud/stack-1228-b（a7d55c6ccf）依序套 first-year-text-age → qifeng-reward → guide-age-note-b → minor-tea → cl-final，底 HEAD 61ed57a6b2。cl-final 的申請檔 i18n-requests/season-story-cl-final-1228b.json 已略過（與底上的 clues-1228c 重複，會讓 I18nRequests 紅）。
新修：8f230d5cec（patch：minor-tea2-1228b.patch）。worktree：/tmp/claude-0/s/630551815126/scratchpad/3klife/scratchpad/wt-tea2。
路徑省略 `assets/`。行號以新提交為準。

實跑（tea2-evidence.log）：真的開一局 GameSession，當家年齡分別設 17、不明、18。
下表「17／不明」指兩者結果相同。沒有畫面實跑。

| 項 | 判定 | 檔:行 | 17／不明 → 18 實跑 | 測試 |
|---|---|---|---|---|
| 1 店主、路人邀酒 | 路人句：五支已修 | scripts/core/systems/AdultGate.ts:104、scripts/core/dialogue/DialogueSystem.ts:197 | 改請茶；醉客不出聲 → 原句 | FirstYearAgeText、MinorTeaLines |
| 1 進店店主對武將說的句（shopkeeper-1217） | **漏，已補** | core/dialogue/ShopkeeperLines.ts:79、DialogueSystem.ts:202、ui/life/cocos/LifeProtoScene.ts:1419、data/minor-tea-lines.json:110（silent 加 13 句） | 酒館句出口 135 句、含酒 0 → 604 句 | MinorDrinkGaps 1、2 |
| 5 出巡飲酒卡 | 陣前飲酒、拚酒、桂花釀選項：五支已修 | data/outing-cards.json:161、1626、1789；scripts/ui/outing/OutingFlow.ts:289 | H05/H06/T10 不在池、S05 只剩 B、C → 都在 | FirstYearAgeText |
| 5 冀州「豐收宴上誤喝烈酒」 | **漏，已補** | scripts/core/outing/OutingRegionEvents.ts:100（RG-jz-e04；前段比試保留） | 不抽 → 抽得到 | MinorDrinkGaps 3 |
| 6 結緣任務 | 五支已修 | scripts/core/mission/MissionFitness.ts:103、core/managers/GameSession.ts:8467 | 名冊 8 人全擋 → 0 人擋 | FirstYearAgeText、MissionVolunteer |
| 6 外交「諸侯會盟」盟主親自斟酒 | **同類漏句，已補**（不在原舉例內） | scripts/core/mission/service/OfflineMissionService.ts:448、AdultGate.ts:111 | 那一句不出（其他照舊） | MinorDrinkGaps 4 |
| 7 學府釀酒事件 | 五支已修 | scripts/core/systems/nurture/AcademyTrainingEngine.ts:1458 | 300 個種子沒抽到 → 抽得到 | FirstYearAgeText、AcademyTrainingEngine |
| 8 季報慶功酒 | 五支已修 | scripts/core/systems/SeasonNews.ts:514 | zh-TW／zh-CN／en／ja 都改固定句 → 原句 | FirstYearAgeText |

## 做法
- 只擋或改為不出，沒有新寫台詞。店主對武將的句子沒有請茶版，擋掉後退回路人句（那邊已有請茶版）。
- 當家成年但聽話的武將未成年（或年齡不明），店主一樣不邀酒。
- 這次新修動到 core/systems/AdultGate.ts。沒有動 shared、localserver、systems/nurture、主翻譯檔、存檔、RuleVersion.ts、學府四類檔。五支底提交裡原本就有 nurture 改動。

## 沒處理
- 季報標題 ja 版 gz_h49 有「乾杯」（旁白，不是未成年者開口），沒改。
- 修正前已存下的待選釀酒事件或已結算的任務敘事不回頭清。

## 驗證
- tsc 0 錯；相關 Suite 過。
- 全套（I18N_BASE_REF=origin/cloud/stack-1228-b）：23628 過、6 紅。其中 I18nRequests 由上述申請檔造成，移掉後單跑 4/4 過（沒有重跑全套）。
- 其餘 5 紅：tally_frame_white、規則指紋（需整合者遞增 RULE_VER）、武將圖清單、hall-bleed 缺圖、陳伯／阿米頭像缺圖。

套用順序：接在 first-year-text-age → qifeng-reward → guide-age-note-b → minor-tea → cl-final 之後（頭 a7d55c6ccf）。全套 23629 過／5 紅：規則指紋（待升版）、tally_frame_white、另 3 個是頭上沒有的圖檔（npc_01_avatar、hall-bleed/spring-top、圖清單過期），本補丁未改圖。

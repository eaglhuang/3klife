# 年齡閘掃描（基底 e490c2534f，cloud/stack-1228-b）

判定一律走 core/systems/AdultGate：未滿 18 或年齡不明都擋。沒有新寫台詞；不改主翻譯檔、存檔版本、RuleVersion.ts。
改到 core/systems：SeasonChronicle.ts、OfflineInteractionEvents.ts（未改 shared、localserver、nurture）。
AdultGate 標記表 data/minor-line-marks.json 加兩條樣式：行令|划拳|劃拳|猜枚|酒令；情書|情书|love letter|ラブレター|恋文。
副作用：既有抓放台詞裡的「划拳」句，對未滿 18 也一併不播。

## 已修

| 檔:行（assets/ 下） | 原門檻 | 是否 18 | 處置 |
|---|---|---|---|
| scripts/core/systems/SeasonChronicle.ts:76 minAge | 15 | 否 | minAge 不動；被標記的軼事（猜拳行令、張飛酒肆豪飲、mi-furen 夫人句）要 18，否則改抽性格模板 |
| data/idle-proposals.json:4、:128 喝兩杯 | 16（年齡缺也放行） | 否 | IdleProposals.proposalLine：開口者與對象都滿 18 才出，否則同池下一句 |
| scripts/core/fun/FunStageLines.ts:23 FUN_ADULT_AGE | 16（年齡缺也放行） | 否 | 招募自介、滿月酒賀詞／禮名、勝仗搭話逐句過閘；具名句被擋改用同性格通用組 |
| scripts/ui/mission/MissionDetailModel.ts（情書句） | 無 | - | 未滿 18 改用 mission.line.domestic 同級同性格句 |
| scripts/ui/core/DomesticMainModel.ts（喝三杯、敬酒） | 無（指派 15 起） | - | 改用同任務同級的忠厚／智謀句 |
| scripts/core/mind/MindRequests.ts（求封「請你喝酒」） | 無 | - | 改用忠厚型同類請求 |
| scripts/core/systems/OfflineInteractionEvents.ts:29（把酒論天下） | 無 | - | 任一方未滿 18 就不挑該細節句 |

## 舊存檔的季報／卷軸

濾。只濾顯示（visibleSeasonChronicle → showableGossip），存檔原文與結構不動。
主角「目前」滿 18 才顯示被標記的句子；認不出主角（離隊、改名、舊文案）視為年齡不明，不顯示。
限制：存檔沒記當季年齡，所以當年未滿 18、現在已滿 18 的舊句子會顯示。
連帶修正：resolveCityEncounter 原本把顯示版寫回存檔，改用存檔原文。

## 本來就是 18 以上（未改）

| 檔:行 | 門檻 |
|---|---|
| scripts/shared/LifeSchedule.ts:22、:766 | 童年作息 16，飲酒另以 18 擋 |
| scripts/core/systems/SeasonPersonalityEvents.ts:73、:274、:302 | 15 起抽事件，酒事件要 18 |
| scripts/core/systems/OfflinePersonalityBehavior.ts:66、:108 | 15 起，飲酒行為要 18 |
| data/life-school-random-events.json（15～18）初戀選項 | adultOnly |
| scripts/core/systems/nurture/AcademyTrainingEngine.ts:391、:1458 | adultOnly 與酒事件要 18 |
| data/life-bonds.json:4、life-bond-stages.json:3 | 18 |
| scripts/core/life/MilestonePick.ts:67 | 18 |
| data/life-weeks/zf_zy.json:6、lotus-talent-fair.provisional.json:26、life-general-work.json:9 | 18 |
| data/life-throw-events.json:90 romanceMinAge；scripts/core/systems/BreedingSystem.ts:73；GeneratedSpouse.ts:19 | 20 |
| data/mind-marriage-rules.json:4、MindMarriage.ts:38 | 24 |
| scripts/ui/civilian/PasserbyZhOnly.ts:12；FamilySynergy.ts:19；ClanTier.ts:19 | 18 |

## 有疑義或不涉內容（只列）

| 檔:行 | 門檻 | 說明 |
|---|---|---|
| data/hero-requests.json:5 | 16 | 有酒館、好酒、「喝一杯」、賭釣魚句；目前沒有執行端讀這個檔，接線時要過閘 |
| data/life-throw-events.json:1505、:1890、:2580、:2813 飲酒事件 | 抓取 15（:78），飲酒無門檻 | LifeThrow 目前只有純邏輯、沒有畫面呼叫，接線時要過閘 |
| scripts/core/systems/DaughterComingOfAge.ts:14 | 14 | 及笄分流（武將／女官／教官）；「後宮女官」路線對未成年是否合適請裁決 |
| scripts/core/systems/nurture/AcademyTrainingEngine.ts:1377 賭一把事件 | 學府學生（未成年） | 賭不在硬規則三項內 |
| data/academy-campus-events.json、riding-tiers.json、life-weeks/opening_roommates_* | 14～18 | 沒有酒、戀、婚內容 |
| scripts/core/systems/DailyNewsEngine.ts:175 | 無 | 武將逛市場可能「帶回一壺好酒」（買，不是喝） |
| scripts/core/systems/SeasonChronicle.ts:133 kongrong 天下大勢 | 無 | 講成年君主「樽中不空」，不是未成年角色 |
| scripts/core/fun/FunCommon.ts:109、mind/SpeakerVoice.ts:21 | 16 | 只管自稱與語氣 |
| scripts/ui/scenes/LobbyScene.ts:9359 | 16 | 季報小報挑人；台詞在 SeasonNews 已過閘 |
| scripts/core/systems/SeasonChronicle.ts、BattleRoster.ts:147、academy-enroll-rules.json 等 15 | 15 | 出戰、入學門檻，非本類內容 |

本次只掃年齡門檻與順路碰到的酒／戀句；沒有逐一稽核全部台詞來源是否都接了閘。

## 驗證

- tsc -p tsconfig.test.json：0 錯。
- 行為測試 tests/MinorAgeGateText.test.ts（17 歲、年齡缺、18 歲）5/5。
- 全套 test:unit：23702 過、5 紅、4 略過。5 紅在乾淨的 e490c2534f 上同樣紅（缺美術檔或清單過期）：GeneralArt、HallFullBleed、LayoutPlaceholderSize、StreetResidentHeadArt、TallyPanelUi。
- 測試調整：FunStageLines 套 asAdults（假人物沒有年齡來源）；CoreUxChronicle 張飛補 age 30；SeasonChronicle 補 visibleSeasonChronicle 第三個參數。

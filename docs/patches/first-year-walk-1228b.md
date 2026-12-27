# 第一年首年目標對齊（1228-b，只影響新流程存檔）

| 季 | id | 完成條件（真路徑） | 銀兩 |
|---|---|---|---|
| 春 | y1_first_talk | 練一次手藝（「住處與工作」的替代版） | 50 |
| 春 | y1_meet_youths（新） | 六少年都初見過（markGeneralFirstMet） | 40 |
| 夏 | y1_first_affairs | 打一次工 | 100 |
| 夏 | y1_first_friend（新） | 任一少年友誼 >= 20（熟人） | 40 |
| 秋 | y1_first_battle | 打贏黃巾關 | 150 |
| 秋 | y1_first_recruit | 黃巾打贏後抽卡入冊（十連的替代版） | 100 |
| 冬 | y1_winter_raid（新） | first-year-winter-raid 打贏 | 40 |
| 冬 | y1_top3_sprint | 歲末典禮結算到（名次不論，不給稱號） | 100 |
| 次年春 | y1_enroll_academy（新） | 六少年之一入學府 | 30 |

合計 650。滿貫門檻 6。提親拿掉；親子早已不在表內。
另改：新流程第一年歲末不打守城（LobbyScene._isYearEndDefenseDue）；引導卡文字；spring 申請檔三句同步改字。

## 缺口（本支沒加存檔欄位）
| 步 | 缺什麼 | 建議欄位（存檔快照） | 舊檔預設 | 現用替代 |
|---|---|---|---|---|
| 住處與工作 | 沒有「住處」事件；春季首薪前打不了工 | firstYearStory.lodging: boolean | false | 練一次手藝 |
| 阿米名帖 | 十連未接（amiBagModeFor 恆 null） | 由十連那支決定；完成後回報 {type:'ami-letters'} | — | 黃巾後任一次抽卡入冊 |
| 夜襲 | 關卡另一支做 | 不需要（clearedStageIds） | — | 已接好 |
| 祖茂託付孩子 | 沒有事件、沒有孩子 | firstYearStory.entrustedChildId: string | 無 | 不列步驟 |

## 注意
- 夜襲關落地前，冬季那步做不到。若該關在 encounters.json 帶 firstYearStory，FirstYearSpringStreet 的「劇情關只有一個」斷言與 firstYearCurrentStages（取第一個劇情關）要一起看。
- 預覽版舊的新流程存檔若已領過提親 150，新步驟照發，合計會超過 650（不重複領同一 id）。

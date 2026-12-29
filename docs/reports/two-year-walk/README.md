# 兩年八季無畫面走查報告

基準：17e50a1d1b（wt-walk，detached）。驅動：two-year-walk.ts（本目錄）。

## (1) 一句總結

兩種走法、兩個種子共四組，八季（Y1S1 至 Y2S4，停在 Y3S1）全部推進成功，沒有卡關、沒有 errors。發獎鍵與程式規則相符。重觸發後沒有多發。Y2S4 的重觸發沒記。

## (2) 做法

- 兩走法：
  - A：照提示全做（內政、行會雜差、修習、招募、券抽、媒人結緣、任務派遣、季事件、出征、年終守城）。
  - B：能略過全略過。每季只做季事件、必要出征（黃巾、夜襲、城郊關）與年終守城。
- 兩種子：20261227、7。結果檔 result-A-20261227.json、result-A-7.json、result-B-20261227.json、result-B-7.json。
- 真正推進入口：換季一律走 `_onClickAdvanceSeason()`。守門全走正式分支：
  - 季關：`_askSeasonGate`（LobbyScene.ts:9957，按「前往」）。
  - 年終無人守城：`_askUndefendedYearEnd`（LobbyScene.ts:9960，按「照樣換季」，視同棄守）。
  - 第一年年終卡：`playFirstYearYearEndCard`。
- 每季重觸發：季末做 session.save，再 load，再 load 一次，然後重觸發 dailySubsidy、登入補發、首戰券、禮物、里程碑、阿米名帖、同 claimId 重送 recordBattle、既有鍵 reward.claim 重送、seeStories。
  - 重觸發在同一個 session 內做，沒有另開分支副本。
  - 比對依據是 rewardAuthority 的 grants、貨幣與道具。

## (3) 限制

- 無畫面：看不出「被別的視窗蓋住」。畫面由 B2 實機走。
- 捷徑（SHORTCUTS 逐條白話）：
  1. 已移除清空 `_seasonFlowPending`、`_autoPopups` 的捷徑。換季一律走正式流程。
  2. 走法 B 略過內政、雜差、修習、金幣招募、券抽、媒人、結緣、任務派遣、領地升級、學府送人、改子嗣、非守城的新關出征。
  3. 彈窗與畫面殼是替身：確認框自動按主要鈕、獎勵與劇情卡只記錄、UxPage 自動按第一顆鈕、學府畫面為空殼。
  4. 戰鬥由 AI 代打，不是真人操作。戰後照欄位自己組 recordBattle，未含戰法、俘虜、盟軍。
  5. 年終守城的「確認」由腳本直接叫 `_launchYearEndDefense`。
  6. 內政、雜差、修習、學府結業、結緣、招募、媒人，直接叫畫面背後的服務，沒經過按鈕。修習固定判成功。
  7. 每季每類只做一次。主動出征只打一場，不代表玩家上限。金幣滿 500 就抽掉。招募券每季抽一張。
  8. 任務、季事件、開獎、抓周、及冠、提親、領地升級，直接叫服務。年終典禮、結業演出、俘虜處置、頓悟小卡等彈窗沒走。
- 沒出現過的待辦（本次 8 季內沒出現，不能判斷該不該發）：開獎、抓周、及冠、提親、頓悟小卡、阿米十封（只有 Y1S3 拆名帖一次）、學府紀錄券、劇情卡收取、街訪首訪、Boss 首通與軍令狀。
- 分支副本：沒做。重觸發在同一 session。
- 領獎窗：沒做。「重新觸發本季領獎入口」只做到故事卡（seeStories），沒觸發領獎窗。
- 沒比對的獎勵來源（逐一列）：
  - 大街相遇（Y1S1）獎勵。
  - 學府結業（Y2S1 zhao-yun C）獎勵。
  - 結緣的獎勵。
  - 季事件的獎勵。
  - 任務：只做派遣，完成與領取沒走，沒有任務獎勵可比。
  - 登入類：每日玉、登入補發只跑到空呼叫，沒增量，未走正式每日玉領取。
  - 學府紀錄券、劇情卡收取。
  - 開獎、抓周、及冠、提親、街訪首訪。
  - 戰鬥 Boss 首通與軍令狀（bossFirstClear）。
  - 戰利品數量（ITEM_WOOD 等）。
  - 阿米十封的實際數量（只比對到鍵）。
  - 第一年年終銀 70 的實收金額（只比對到鍵）。
  - dailySubsidy 食糧 +400 是否合規。
  - 年終典禮、第一年目標獎勵（Year1GoalsReward）。

## (4) 每組一張表（每季一列）

欄位：季別｜待處理事項｜能否推進｜本季獎勵（鍵類、數量）｜與該發差異｜重觸發有無多發。
重觸發欄對應「該季做完後」的重觸發。Y2S4 之後沒有重觸發，故記「沒記」。

### A 20261227

| 季別 | 待處理事項 | 能否推進 | 本季獎勵 | 與該發差異 | 重觸發多發 |
|---|---|---|---|---|---|
| Y1S1 | 大街相遇、內政、雜差、修習、招募、券抽、任務M0001、出征敗 | 能 | 雜差銀 +15 | 雜差 15 符合；敗無季首勝 ✓ | 無（food +400 為首次領） |
| Y1S2 | 內政、雜差、修習、招募、券抽、季事件、任務M0002、出征勝 | 能 | 季首勝 1-2 道具×1；雜差銀 +20 | ✓ | 無 |
| Y1S3 | 內政、修習、券抽、季事件、任務M0003、黃巾城郊勝、拆阿米名帖 | 能 | 季首勝 1-3 道具×1；opening:ami-ten（pool） | ✓ ✓（阿米數量未逐筆核） | 無 |
| Y1S4 | 內政、修習、券抽、季事件、任務M0013、first-year-winter-raid 勝 | 能 | 季首勝 1-4 道具×1；firstYearMoment:yearEnd | 季首勝 ✓；年終銀 70 金額未核 | 無 |
| Y2S1 | 內政、修習、券抽、季事件、入學、結業C、任務M0014、出征敗 | 能 | 無 | 敗無季首勝 ✓；結業獎勵未比對 | 無 |
| Y2S2 | 內政、修習、券抽、季事件、結緣毛玠＋王夫人、任務M0015、出征勝 | 能 | 季首勝 2-2 道具×1 | ✓ | 無 |
| Y2S3 | 內政、修習、券抽、季事件、結緣趙雲＋呂玲綺、任務M0025、出征勝 | 能 | 季首勝 2-3 道具×1 | ✓ | 無 |
| Y2S4 | 內政、修習、招募、券抽、季事件、任務M0026、出征勝、年終守城勝 | 能 | 季首勝 2-4 道具×1；yearEndDefense:2 道具×2 | ✓ | 沒記 |

### A 7

| 季別 | 待處理事項 | 能否推進 | 本季獎勵 | 與該發差異 | 重觸發多發 |
|---|---|---|---|---|---|
| Y1S1 | 大街相遇、內政、雜差、修習、招募、券抽、任務M0001、出征敗 | 能 | 雜差銀 +15 | 同上 ✓ | 無 |
| Y1S2 | 內政、雜差、修習、招募、券抽、季事件 LEVEE_REPAIR、任務M0002、出征勝 | 能 | 季首勝 1-2 道具×1；雜差銀 +20 | ✓ | 無 |
| Y1S3 | 內政、修習、券抽、季事件 ORPHAN_RELIEF、任務M0003、黃巾城郊勝、拆阿米名帖 | 能 | 季首勝 1-3 道具×1；opening:ami-ten | ✓ ✓ | 無 |
| Y1S4 | 內政、修習、券抽、季事件 NEW_S03、任務M0013、first-year-winter-raid 勝 | 能 | 季首勝 1-4 道具×1；firstYearMoment:yearEnd | ✓ | 無 |
| Y2S1 | 內政、修習、券抽、季事件、入學、結業C、任務M0014、出征敗 | 能 | 無 | 敗無季首勝 ✓ | 無 |
| Y2S2 | 內政、修習、券抽、季事件、結緣毛玠＋董貴人、任務M0015、出征敗 | 能 | 無 | 敗無季首勝 ✓ | 無 |
| Y2S3 | 內政、修習、券抽、季事件、結緣毛玠＋蔡氏、任務M0025、出征敗 | 能 | 無 | 敗無季首勝 ✓ | 無 |
| Y2S4 | 內政、修習、券抽、季事件 NEW_S01、任務M0026、出征勝、年終守城勝 | 能 | 季首勝 2-4 道具×1；yearEndDefense:2 道具×2 | ✓ | 沒記 |

### B 20261227（略過走法）

| 季別 | 待處理事項 | 能否推進 | 本季獎勵 | 與該發差異 | 重觸發多發 |
|---|---|---|---|---|---|
| Y1S1 | 大街相遇 | 能 | 無 | 雜差未做（B 略過），無收入 | 無（food +400 為首次領） |
| Y1S2 | 季事件 LEVEE_REPAIR | 能 | 無 | 未出征，無季首勝 ✓ | 無 |
| Y1S3 | 季事件、黃巾城郊勝、拆阿米名帖 | 能 | 季首勝 1-3 道具×1；opening:ami-ten | ✓ ✓ | 無 |
| Y1S4 | 季事件 NEW_S03、first-year-winter-raid 勝 | 能 | 季首勝 1-4 道具×1；firstYearMoment:yearEnd | ✓ | 無 |
| Y2S1 | 季事件 FEAST_REQUEST | 能 | 無 | 無出征 ✓ | 無 |
| Y2S2 | 季事件 ORPHAN_RELIEF | 能 | 無 | 無出征 ✓ | 無 |
| Y2S3 | 季事件 NEW_S03 | 能 | 無 | 無出征 ✓ | 無 |
| Y2S4 | 季事件 NEW_S01、年終守城 defense-tier-1 勝 | 能 | 季首勝 2-4 道具×1；yearEndDefense:2 道具×2 | 季首勝含守城戰，見第 (5) 節核實，✓ | 沒記 |

### B 7（略過走法）

| 季別 | 待處理事項 | 能否推進 | 本季獎勵 | 與該發差異 | 重觸發多發 |
|---|---|---|---|---|---|
| Y1S1 | 大街相遇 | 能 | 無 | 同 B 20261227 | 無 |
| Y1S2 | 季事件 LEVEE_REPAIR | 能 | 無 | ✓ | 無 |
| Y1S3 | 季事件 LEVEE_REPAIR、黃巾城郊勝、拆阿米名帖 | 能 | 季首勝 1-3 道具×1；opening:ami-ten | ✓ ✓ | 無 |
| Y1S4 | 季事件 NEW_S12、first-year-winter-raid 勝 | 能 | 季首勝 1-4 道具×1；firstYearMoment:yearEnd | ✓ | 無 |
| Y2S1 | 季事件 ORPHAN_RELIEF | 能 | 無 | ✓ | 無 |
| Y2S2 | 季事件 FEAST_REQUEST | 能 | 無 | ✓ | 無 |
| Y2S3 | 季事件 NEW_S03 | 能 | 無 | ✓ | 無 |
| Y2S4 | 季事件 NEW_S10、年終守城 defense-tier-1 勝 | 能 | 季首勝 2-4 道具×1；yearEndDefense:2 道具×2 | 同 B 20261227 | 沒記 |

註：「道具×1」指軍令狀 ITEM_QUICK_RESOLVE_WRIT（季首勝 ×1、守城 ×2，見 reward-config.json）。

重觸發實際資料（result json 的 retrig、grantsNew）：新增鍵 0；貨幣變化只有 dailySubsidy 首次領食糧 +400（A 706→1106；B 507→907）；replay 既有鍵回 ok 不增量；同 claimId 重送無增量；第二次 load 四組皆 0 筆差異。

## (5) 發現

1. 行會雜差 no_job（核實結果：設計，不是驅動造成）。
   - 發薪表 GuildErrand.ts:14 只有春（1）15、夏（2）20。
   - GuildErrand.ts:18：非改造流程回 null。
   - LifeWorkDesk.ts:81：回 no_job。
   - GameSession.ts:6068 `isCivilianYear` 只在第一年改造存檔為真。所以 Y1 秋冬、以及 Y2 起都是 no_job。素材寫「Y2 起」不完整：Y1S3、Y1S4 也是 no_job。
   - 正式呼叫端 LifeProtoScene.ts:5981 也傳 `isCivilianYear()`，與驅動相同。notes.md 寫「驅動造成」是錯的，rewards.md 的判定正確。
   - 玩家看不看得到提示：未查。no_job 對應文字是「這家店現在不缺人手」（LifeWorkZh.ts:32）。雜差按鈕是否顯示這句，未查。
2. 讀檔時未選完的同名卡照預設升星（設計）。
   - GameSession.ts:10987-10999：`_settleStarUpStock`，註解寫「上次沒選完就關掉的同名卡，集滿的直接升星」。
   - GameSession.ts:15143：讀檔時呼叫。
   - 附帶現象（素材所述，程式面吻合）：Y2 起關掉三選一彈窗後，本次遊玩看到 n/n 未升星，重開才升。實機未驗。
   - 走查中的實例：A 20261227 與 A 7 在 Y2S1→Y2S2 那次讀檔，差異各 2 行（starUpCards 1→0；bloodlineUltimate 由 undefined 變 {stageCap:2,stageCurrent:1}）。第二次讀檔無差異。
3. dailySubsidy 只是腳本沒走大廳入口。
   - 大廳入口：LobbyScene.ts:2152-2158 `_claimDailySubsidy`，呼叫點 LobbyScene.ts:5670。
   - 驅動直接叫 `session.claimDailySubsidy`，沒傳金幣回呼。本次只有食糧變動。
4. 季首勝核實（問題：B 組 Y2S4 只打年終守城也發季首勝，規則是否含守城戰？）
   - 結論：含。規則對任何勝利都發，不排除守城。
   - QuickResolveWritSources.ts:61-63：只要 `result === 'player-win'` 就回 seasonFirstWin 的 claim。`isDefense` 只額外加年終守城那份（:65）。
   - 呼叫點 GameSession.ts:5289-5295：`isDefense` 只是參數，沒有排除。
   - 同一鍵冪等（quickResolveWrit:seasonFirstWin:year-season），每季一次。
   - 實際資料：B Y2S4 的 grantsNew 有 seasonFirstWin 2-4 與 yearEndDefense:2，與程式相符。

## (6) 有沒有需要修的 bug

- 遊戲程式：沒找到已證實的 bug。
- 驅動 bug（已確定，腳本寫法錯）：replay `opening:ami-ten` 回 E321 BUNDLE_NOT_FOUND。
  - 原因：two-year-walk.ts:610 對 pool 類鍵用 `reward.claim` 並把 `destiny-pool` 當 bundleId。
  - 正式寫法：池抽用 `reward.roll` 加 `poolId`（LobbyScene.ts:13270-13272）。
  - 影響：只影響驅動的重觸發比對，不影響遊戲。
- 未確定：zhao-yun 同季入學結業（Y2S1）速度異常快。驅動 playAcademy 固定判成功，且循環上限 600 步，疑似驅動造成。未查證，需人工確認。
- 未確定：starUp 讀檔結算是否應讓玩家看見。依註解是設計，列為產品確認項，不列 bug。

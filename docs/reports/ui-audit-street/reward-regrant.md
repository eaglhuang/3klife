# 一次性獎勵在 200 筆後能否重發（底 cloud/v66-r55，讀碼；未跑程式）

前提：存檔 rewardMeta.grants 上限 200、丟最舊，只有 opening:ami-ten 永不裁（shared/reward/RewardRules.ts:16-24）。
「會」＝該筆 grant 被擠掉後，有路徑能再入帳。除學期連線券外，均未由第二人逐行覆核。
判定 ①＝只有 grant 紀錄擋；②＝另有存檔旗標／進度條件。

## 靈玉／抽卡券

| 獎勵 | key | 位置 | 判定 | 重發 |
|---|---|---|---|---|
| 學期連線券（已覆核） | support-ticket:term:{child}:{turn} | GameSession.ts:3664；SupportTicketSources.ts:44-50 | ① | 會（在學期間每次寫學府紀錄） |
| 登入／連登靈玉 | daily-jade:login,streak:{day} | DailyJadeSources.ts:42-45；GameSession.ts:5348-5364 | ① | 會，限同一天內 |
| 出巡靈玉 | daily-jade:outing:{day} | DailyJadeSources.ts:54 | ① | 會，限同一天內 |
| 週簽到連線券 | support-ticket:login:{day} | SupportTicketSources.ts:55 | ① | 會，限同一天內 |
| 登入補發 | 沿用上列 | LoginMakeupSources.ts:9-62 | ① | 不確定（有 trustedAfter 截斷） |
| 結業連線券 | support-ticket:graduation:{child} | SupportTicketSources.ts:38；GameSession.ts:2425 | ① | 不確定 |
| 首戰連線券 | support-ticket:first-battle | GameSession.ts:5306-5315 | ② firstBattleTicketGranted | 不會 |
| 阿米十封 | opening:ami-ten | RewardRules.ts:18-24 | 永久保留 | 不會 |

## 其他

| 獎勵 | key | 位置 | 判定 | 重發 |
|---|---|---|---|---|
| Boss 首通軍令狀 | quickResolveWrit:bossFirstClear:{stage} | QuickResolveWritSources.ts:19-26 | ① | 會 |
| 季首勝／年終守城軍令狀 | quickResolveWrit:seasonFirstWin,yearEndDefense | QuickResolveWritSources.ts:28-44 | ① | 會（同季／同年內） |
| 第一年時刻 | firstYearMoment:{spring,turban} | FirstYearMoments.ts:51-85 | ① | 會 |
| 戰鬥功績 | featGrantKey | BattleFeats.ts:226-240；BattleFeatsDirector.ts:197 | ① | 會 |
| 街道首訪 50 銀 | streetFirstVisit:v1 | StreetEntry.ts:171-195 | ① | 不確定，偏會 |
| 年終賞賜 | yearEnd:{year}:{part} | YearEndCeremonyReward.ts:52-83 | ① | 不確定 |
| 出巡盲盒 | outingBoxGrantKey(seed) | GameSession.ts:5426-5435 | ① | 不確定 |
| 兌換（天命） | redeem:…:nth | SupportExchange.ts:150-175 | ② 保底計數 | 不確定（原註解自承） |
| 里程碑戰法筆記 | milestone:{gid}:{mid} | GameSession.ts:5269 | ② battleRecord.milestones | 不會 |
| 台詞首次成就 | insight:{gid}:{fp} | NpcDialogueCache.ts:61-75 | ② achieved | 不會 |
| 生活首找 | {source}:{recipeId} | LifeRecipes.ts:300-305 | ② found | 不會（世界首找不確定） |
| 收藏階梯 | col:{key}:{tier} | CollectionCommands.ts:108-117 | ② claimed | 不會（存檔欄位未驗） |
| 任務結算 | quest:{id}:settle | QuestCommands.ts:225-232 | ② instance.result | 不會 |
| 年度目標 | year1GoalGrantKey | Year1GoalsReward.ts:40-42 | ② claimed | 不會 |


## 補查四類（story、heroWish、拜帖、兌換碼）

| 獎勵 | key | 給什麼 | 位置 | 判定 | 重發 |
|---|---|---|---|---|---|
| 故事選項（不可重複的故事） | story:{inst}:{node}:{idx} | 套件（內容未查） | StoryCommands.ts:140,224-241 | ② seen（不裁） | 不會 |
| 故事選項（可重複的故事） | 同上 | 同上 | StoryRules.ts:122（done 只留 200） | ① 加 done 名單 | 不確定 |
| 英雄心願 | heroWish:{year}:{id} | 無套件定義 | HeroWishes.ts:227 | 正式流程沒有呼叫端 | 目前不會發出 |
| 傭兵離隊 | merc-parting:{uid}:{day} | 套件（內容未查，是否含靈玉不確定） | MercenaryParting.ts:23；GameSession.ts:2078,2195-2203 | ① | 大致不會（不確定） |
| 年終拜帖 | diploLetter:yearEnd:{year} | 邦交錦囊道具×1（非靈玉、非抽卡券） | RivalProposals.ts:56-78 | ① | 大致不會（一年一次） |
| 使節拜帖 | diploLetter:envoy:{year} | 同上 | RivalProposals.ts:67；GameSession.ts:11815-11824 | ① | 不確定（原註解自承只靠 200 筆紀錄） |
| 兌換碼 | — | — | 搜 assets、server* 無此功能 | — | 不適用 |

## 最小修法建議（未動手，待裁）

1. trimGrants 保留「一次性」前綴不裁：support-ticket:term:、support-ticket:graduation:、quickResolveWrit:bossFirstClear:、firstYearMoment:、streetFirstVisit:、yearEnd:。
2. 有日期／季度的 key（daily-jade、login、seasonFirstWin、yearEndDefense、feat）不宜永久保留；改成裁切時保留「當天／當季」的筆。
3. 已有旗標的類別（milestone、insight、col、quest）不必保留。
4. 存檔增量（估，未實測）：每筆約 300–600 位元組。第 1 點的類別筆數少（估數十筆，Boss 首通依關卡數），約數十 KB。

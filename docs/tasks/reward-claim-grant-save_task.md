---
task_id: PROG-2-10685
status: done
started_at: 2026-12-04T00:00:00+08:00
started_by_agent: ClaudeCode_claude-haiku-5-5
---
# 任務卡 PROG-2-10685：領獎後立即存檔（防重整重複領取）

摘要：reward.claim 的 grantKey 與入帳只存在記憶體（rewardMeta），領獎後沒有立即存檔，重整後存檔回到領獎前，同一份賞賜可再領一次。

已完成：
- 年終典禮「收下賞賜」：claimYearEndRewards 新增 persist 參數，領獎後 await 存檔；LobbyScene 傳入 session.save()。存檔失敗回 ok=false，允許重按。
- 測試（YearEndCeremonyData.test.ts）：領獎→存檔→重開→再領不入帳；對照組：領獎未存檔→重開→再領會再入帳。

已完成（第二批）：
- 殺敵榜：GameSession 不再寫死 enemyPower 0，改用敵將模板戰力（_enemyPowerOf，同 AiPowerMatch.evaluateAiPower）；KillsRankingProvider 單場分數不取整、累計後才四捨五入。計分係數未改。尚無專門測試，實值是否生效未在實跑中確認。
- 跨年：GameSession.settleAnnualRankingYear(year) 於典禮播完時把帳本換到下一年（守門看帳本年份，重複不清兩次，會存檔）；測試含存檔讀回。
- 切榜字樣：master 分支仍寫死 ui.ceremony.podium.hint；PR #3089 分支的 refreshDisplay 已改用 ceremonyHintKey（只回報，未重做）。

其他領獎點（只列清單）：
- StreetEntry.claimStreetFirstVisitReward（ui/life/StreetEntry.ts）：領獎後無存檔，重整可再領，未改（需呼叫端注入存檔）。
- Year1GoalsController：經 markYear1GoalClaimed 在自動存檔開啟時會存檔，已涵蓋。
- 其餘經 GameSession 的流程未逐一確認。

已知空榜：紅顏榜（charm）歌劇廳演藝未實作，無記帳來源。
AnnualRankingManager.evaluateYearEnd 與 previousYearRanks 在正式流程也未被呼叫，▲▼ 趨勢不會更新，未處理。

獎勵數值未變更。

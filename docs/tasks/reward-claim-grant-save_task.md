---
task_id: PROG-2-10685
status: in-progress
started_at: 2026-12-04T00:00:00+08:00
started_by_agent: ClaudeCode_claude-haiku-5-5
---
# 任務卡 PROG-2-10685：領獎後立即存檔（防重整重複領取）

摘要：reward.claim 的 grantKey 與入帳只存在記憶體（rewardMeta），領獎後沒有立即存檔，重整後存檔回到領獎前，同一份賞賜可再領一次。

已完成：
- 年終典禮「收下賞賜」：claimYearEndRewards 新增 persist 參數，領獎後 await 存檔；LobbyScene 傳入 session.save()。存檔失敗回 ok=false，允許重按。
- 測試（YearEndCeremonyData.test.ts）：領獎→存檔→重開→再領不入帳；對照組：領獎未存檔→重開→再領會再入帳。

未完成（下一步）：
- 其他領獎點檢查是否同樣缺存檔（Year1GoalsReward、MilestoneRewards、QuestCommands 等）。
- 殺敵榜 enemyPower 寫死 0（GameSession 約 7977 行）；需傳戰鬥實際敵方戰力、累計保留小數。
- AnnualRankingManager.resetForNewYear 從未被呼叫，需接跨年流程並加測試。
- 典禮單榜時「點擊切換下一榜」字樣檢查（若 PR #3089 已含則只回報）。

已知空榜：紅顏榜（charm）歌劇廳演藝系統未實作，無記帳來源，本卡不處理。

獎勵數值未變更。

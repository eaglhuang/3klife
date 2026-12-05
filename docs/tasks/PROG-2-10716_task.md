---
id: PROG-2-10716
title: 生活技能練習存檔失敗回滾與可重試
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-04T22:20:00+08:00
doc_id: pending
---

# PROG-2-10716 生活技能練習存檔失敗回滾與可重試

## 依據
- QA 在版本 56636d33c 隔離重跑發現：`GameSession.applyLifeSkillPractice` 以 `void this.save()` 寫存檔，存檔被拒時仍回報成功（經驗 +24）、記憶體扣掉本季次數，舊存檔仍是 EXP 0／已用 0 次，且產生未處理的 Promise 拒絕。

## 範圍
- `assets/scripts/core/managers/GameSession.ts`：`applyLifeSkillPractice` 改為 async，等待存檔；存檔失敗時回滾經驗與本季次數並回傳 `saveFailed`。
- `assets/scripts/core/life/LifeSkillPracticeSave.ts`：`ApplyPracticeRefusal` 增加 `saveFailed`。
- `assets/scripts/ui/life/cocos/LifeSkillPracticePanel.ts`：等待結果；存檔失敗時結算頁顯示可重試鈕，重試只再呼叫一次寫回。
- `assets/resources/i18n/*.json`：新增 `life.practice.result.retry` 四語系。
- `tests/LifeSkillPracticeHotspots.test.ts`：新增正常、拒寫、恢復後重試只入帳一次的單元測試。
- `assets/scripts/core/api/localserver/AcademyHostCommands.ts`：學府 save.write 的暫套改由寫入序列內執行（AcademyHost.persist 帶 stage）。
- `tests/AcademyHostCommands.test.ts`、`tests/AcademyApiRig.ts`：學府暫套被拒後重載不得殘留紀錄與占用的整合測例；rig 配合新 persist 簽章。

## 驗收
- 正常寫入：經驗與本季次數同時寫入，存檔成功才回報 ok 並發出 Saved。
- 拒寫：回傳 `saveFailed`，經驗與次數回滾，不發 Saved，無未處理拒絕。
- 恢復後重試：只入帳一次。
- tsc 測試型別錯誤 0；compute-gate standard 通過。

## notes
2026-12-04 | in-progress | 開卡上鎖（reserve→lock，files 範圍已登錄）
2026-12-04 | done | 修正：applyLifeSkillPractice 改 async 並 await 存檔；拒寫時回滾經驗與本季次數、回傳 saveFailed；結算頁加重試鈕（life.practice.result.retry 四語系）；單元測試 LifeSkillPracticeHotspots 7 項全過（含正常、拒寫、恢復後重試只入帳一次）；tsc test 0 錯；compute-gate standard 通過（僅既有 warn） | 未驗：真機面板重試畫面（Cocos 編輯器未開）；tests/run-cli.ts 未改，新測試併入既有 suite 以免改動禁區
2026-12-05 | done | 交錯寫入修正：練習寫回改排隊，寫檔確認後才套用記憶體；寫入中的進度不隨其他存檔帶走；新增 4 項交錯測例（A 慢失敗B成功、A 慢成功B失敗、兩者都失敗、失敗後重試）
2026-12-05 | done | QA 複驗：一般存檔與練習寫回共用寫入序列（快照輪到時才取）；新增三組交錯測例（練習暫停中一般存檔、反向完成、一般存檔先失敗）
2026-12-05 | done | 學府與實戰訓練死結修正：ApiSaveGateway 直接執行 save.full（LocalApiAdapter.invokeAsCommand 仍記 rev 並發事件），寫入序列不再等本機 API 佇列；新增重疊與一般存檔重疊測例（逾時判定）
2026-12-05 | in-progress | QA 複驗修正（PR #3115 草稿）：學府寫入先暫套後排隊，練習先落盤會把未確認的學府紀錄帶進存檔。修正：暫套移到寫入序列內（GameSession.saveStaged），快照只含已確認狀態；落盤失敗才撤回。新增整合測例（真 GameSession＋ApiSaveGateway＋閘門後端）先紅後綠

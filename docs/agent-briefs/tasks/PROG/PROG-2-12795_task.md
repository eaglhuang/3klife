---
doc_id: doc_task_8150
id: PROG-2-12795
task_id: PROG-2-12795
title: "戰鬥接續安全：無存檔服務不發獎、接續寫入量測、BattleResume 測試回跑"
priority: P1
phase: M0
created: 2026-12-29
created_by_agent: ClaudeCode_sonnet-5.6
owner: ClaudeCode_sonnet-5.6
status: done
started_at: 2026-12-29T12:00:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
type: bug
depends: []
notes: "2026-12-29 | 狀態: done | 驗證: BattleResumeNoSave 1/1；BattleResume* 10 支 73/73；量測未超標 | 變更: 無存檔或寫檔失敗不接續；新增單支測試；量測 | 阻塞: none"
---
# [PROG-2-12795] 戰鬥接續安全：無存檔服務不發獎、接續寫入量測、BattleResume 測試回跑

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12795 |
| 優先級 | P1 |
| 開單時間 | 2026-12-29 |
| 負責 Agent | ClaudeCode_sonnet-5.6 |
| 狀態 | done |
| 完成度 | 100% |
| 完成時間 | 2026-12-29 |
| 關聯卡號 | — |

## 開單原因
盤點（戰鬥接續現況-1229）發現：無存檔服務或寫入失敗時，savedBattleClaimId 退回記憶體值，重開後可能重領獎勵。另需量測接續存檔大小與寫入耗時，並回跑 BattleResume 測試。

## 範圍
- A：無存檔服務或寫入失敗時，不顯示「接續」，照一般流程結算，不存接續檔。不新增存檔欄位，不改獎勵數值與戰鬥規則。附單支測試。
- B：量測接續存檔 JSON 大小與序列化＋寫入毫秒（小／中／大型戰，假 storage）。超過 50KB 或 8ms 則提案，不改寫入頻率。
- C：單執行緒逐支跑 tests/BattleResume*。

## 非範圍
- 不新增正式存檔欄位。
- 不改獎勵數值、戰鬥規則、寫入頻率。
- 不跑 tsc、建置、整套、瀏覽器、Cocos。

## 如何驗證
1. A 的單支測試通過。
2. B 量測結果寫入本機筆記（不入庫）。
3. C 各支測試結果逐支列出，不放寬斷言。

## 備註
- 2026-12-29 | 狀態: done | 驗證: 新增 BattleResumeNoSave 1/1 通過；BattleResume* 10 支逐支單跑 73/73 通過（見下）；量測小中大 JSON 0.9–6.4KB、寫入<0.04ms，未超 50KB／8ms，不提案 | 變更: GameSession.battleResumeSaveable（無存檔服務或寫檔失敗即不接續）；BattleResumeSession 三處判斷；新測試 tests/BattleResumeNoSave.test.ts | 阻塞: 無；未跑 tsc／建置／整套／瀏覽器／Cocos

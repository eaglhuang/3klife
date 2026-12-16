---
doc_id: doc_task_5032
id: "PROG-2-11679"
task_id: "PROG-2-11679"
title: "Q-SRV-04 結論回寫與雲端伺服器抗轟炸防護規格（SRV-10）"
owner: "claude-code-opus-5-5"
priority: "P1"
status: "done"
started_at: "2026-12-11T18:00:00+08:00"
started_by_agent: "claude-code-opus-5-5"
completed_at: "2026-12-11T18:30:00+08:00"
type: "docs"
phase: "M0"
created: "2026-12-11"
created_by_agent: "claude-code-opus-5-5"
related_cards:
  - PROG-2-11639
  - PROG-2-11660
depends: []
notes: "2026-12-11 | 狀態: done | 驗證: 編碼檢查、doc_id 衝突檢查、compute-gate quick 通過 | 變更: Q-SRV-04 回寫五份規格；新增 SRV-10 doc_spec_1618；更新 SRV-00、SRV-02、SRV-04、SRV-05、SRV-06 與索引 | 阻塞: 無"
---

# PROG-2-11679 Q-SRV-04 結論回寫與雲端伺服器抗轟炸防護規格（SRV-10）

## 摘要
- 依使用者 2026-12-11「照建議收斂」把 SRV-05 Q-SRV-04 四項結論回寫各規格；並依「要防連續請求攻擊」「有金流或LLM請求的要具備抗轟炸的網路回應機制」新增 SRV-10 抗轟炸與連續請求防護規格。

## 驗證條件
- Q-SRV-04 四項回寫完成且 SRV-00、SRV-05 標為已裁決
- SRV-10 登記 doc_id 並進 cross-ref-specs 與 keep.summary 第 17 節
- 編碼檢查與 doc_id 衝突檢查通過

## 交付物
- docs/遊戲規格文件/系統規格書/雲端伺服器抗轟炸與連續請求防護規格書.md
- docs/遊戲規格文件/系統規格書/同步API規格書.md
- docs/遊戲規格文件/系統規格書/抽卡伺服端同步記錄與離線防回撥校驗規格書.md
- docs/遊戲規格文件/系統規格書/名將挑戰賽系統.md
- docs/遊戲規格文件/系統規格書/名將挑戰賽非同步對戰配對與假人回退演算法規格書.md
- docs/遊戲規格文件/系統規格書/治理模式他國AI系統.md
- docs/遊戲規格文件/系統規格書/雲端伺服器架構總綱規格書.md
- docs/遊戲規格文件/系統規格書/雲端伺服器待決題建議方案.md
- docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書.md
- docs/遊戲規格文件/系統規格書/伺服器權威防作弊與收據驗證規格書.md
- docs/遊戲規格文件/系統規格書/NPC台詞中台全球快取鍵與配額規格書.md
- docs/cross-ref/cross-ref-specs.md
- docs/keep.summary.md

## 相關聯任務卡
- [PROG-2-11639](PROG-2-11639.md)
- [PROG-2-11660](PROG-2-11660.md)

## 備註
- 2026-12-11 | 狀態: in-progress | 驗證: pending | 變更: task-card-opener 產生骨架 | 阻塞: 無
- 2026-12-11 | 狀態: done | 驗證: 編碼檢查、doc_id 衝突檢查、compute-gate quick 通過 | 變更: 依使用者「照建議收斂」回寫 Q-SRV-04（doc_tech_0010 雜湊不符改 E011、doc_spec_0469 限本機抽、doc_spec_0007／0512 三階段路線、doc_spec_0020 門檻 0.75 暫定與 14 國）；依使用者「要防連續請求攻擊」「有金流或LLM請求的要具備抗轟炸的網路回應機制」及指定的冷卻回應方式新增 SRV-10 doc_spec_1618 | 阻塞: 無

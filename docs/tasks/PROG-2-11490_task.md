---
id: "PROG-2-11490"
task_id: "PROG-2-11490"
title: "TigerTally 卡面單位名與委任吐司武將名走 i18n（接續 PROG-2-11330）"
owner: "ClaudeCode_claude-opus-5-5"
priority: "P2"
status: "in-progress"
type: "implementation"
phase: "M0"
created: "2026-12-10"
created_by_agent: "ClaudeCode_claude-opus-5-5"
doc_id: doc_task_11490
started_at: "2026-12-10T12:00:00+08:00"
started_by_agent: ClaudeCode_claude-opus-5-5
related_cards: ["PROG-2-11330"]
depends: []
notes: "2026-12-10 | 狀態: in-progress | 驗證: 待 tsc／test:unit／compute-gate | 變更: 虎符卡面單位名與快覽改走 battleUnitLabel；委任吐司武將名改走 battleGeneralDisplayName（life.find.name.<id>，補 lubu 四語）| 阻塞: 無"
---

# PROG-2-11490 TigerTally 卡面單位名與委任吐司武將名走 i18n

## 摘要
- 實跑證據（integ-1209j）：en／ja 下 TigerTallyPanel 卡面的虎豹騎、陷陣營、大戟士、連弩手仍為中文；委任吐司的武將名（呂布）仍為中文。
- 卡面單位名改走既有 battleUnitLabel（虎符部隊名表 battle.tally_unit.*，兵種名走 battle.troop.*）。
- 委任吐司武將名改走既有武將名多語資料 life.find.name.<id 去連字號>；本次補 life.find.name.lubu（en Lu Bu、ja 呂布、zh-TW 呂布、zh-CN 吕布）。來源：專案內既有 life.find.name.* 八位武將的 en／ja 譯名（Zhang Fei、Guan Yu、関羽 等），呂布為新增。

## 驗證條件
- TigerTallyComposite 卡面與快覽的單位名經 battleUnitLabel 取譯文。
- BattleUIBridge 委任吐司武將名經 battleGeneralDisplayName 取譯文；鍵缺時退回原名。
- 四語系 life.find.name.lubu 存在且非空；en 譯文不含中文。
- tsc -p tsconfig.test.json 0 錯；npm run test:unit 通過；compute-gate standard 通過。
- 未收錄武將（life.find.name.* 無鍵者）仍顯示中文原名，列為後續缺口。

## 範圍外
- 卡面持有者名（ownerName）與其他未收錄武將的英日譯名不在本卡。
- 戰場核心規則不變。

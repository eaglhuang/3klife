---
doc_id: doc_task_4146
id: PROG-2-11169
title: i18n 英文溢出高風險鍵縮短（前 50 名，戰場鍵除外）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T07:32:00+08:00
---

# PROG-2-11169 i18n 英文溢出高風險鍵縮短

## 依據
- 溢出盤點 audit-1208/i18n-overflow-top.md（origin/master f1941ff 之前版本）：英文寬度比中文寬約 1.5 至 3 倍的前 50 高風險鍵。

## 範圍
- `assets/resources/i18n/en.json`、`assets/resources/i18n/parts/T11.en.json`：僅改 en 值，不改鍵、不改 zh-TW／zh-CN、不改 ja。
- 戰場鍵（`battle.hud.*`、`battle.deploy`、`ui.battle.skill.*`）跳過，留給戰場專家。

## 驗收
- JSON 可解析、無 BOM 變動。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- run-cli（含 i18n 一致性測試）全過。
- `compute-gate.js --profile quick` 過。

## notes
- 2026-12-08 | in-progress | 改 38 筆英文值（前 50 名扣除戰場 11 筆與 ui.lobby.formation 原值已短）。
- 2026-12-08 | 狀態: done | 驗證: PR #3453 已合併（master） | 變更: 結案，closeout 補 frontmatter status done（卡未匯入 ATM ledger，直接改） | 阻塞: none

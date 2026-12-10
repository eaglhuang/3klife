---
doc_id: doc_task_4737
id: PROG-2-11556
title: 台詞用語修正（linefix）：兵器太血腥、媽的 改白話
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-10T15:51:55+08:00
---

# PROG-2-11556 台詞用語修正（linefix）

## 範圍
- gift/tag_weapon：「兵器太血腥了」改為「刀槍這種東西我拿著心慌」一類白話（zh-TW、zh-CN、en、ja 同步）。
- life-skill-lines/woodcutting：「媽的」改為「哎喲」（zh-TW、zh-CN），en、ja 對應句同步改為語氣詞。
- tools_node/lint-dialogue-lines.js：生活禁字表子字串比對排除「婆婆媽媽／婆婆妈妈」（慣用語，非粗口），避免誤報。

## 驗證
- lint-dialogue-lines：禁字 0、血腥字 0、生活禁字表 0。
- tests/LintDialogueLines.test.ts 通過。

## notes
- 狀態: 完成待 CI。

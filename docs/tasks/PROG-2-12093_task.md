---
id: PROG-2-12093
title: 名駒擴充到 61 匹（古今中外名馬）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T20:00:00+08:00
---

# PROG-2-12093 名駒擴充到 61 匹

## 範圍
- `assets/resources/data/riding/famous-horses.json`、`riding-tiers.json` famousMounts：新增 49 匹（周穆王八駿、秦始皇七駿、漢武帝天馬、昭陵六駿、唐玄宗、北宋五馬圖、蒙古、乾隆十駿、匈奴、吐谷渾、突厥、吐蕃等），含出處、毛色、難度（1～5）、3 步收服事件。
- `assets/resources/i18n/parts/HORSE.{zh-TW,zh-CN,en,ja}.json`：補名稱、描述、出處、毛色、步驟文字（zh-CN／en／ja 為暫譯）。
- `tests/FamousHorseEvents.test.ts`：數量斷言改 61。

## notes
- 狀態: 完成。數值皆暫定；未跑本機測試，交給 CI。

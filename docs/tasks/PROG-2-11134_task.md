---
doc_id: doc_task_4041
id: PROG-2-11134
title: 撤退敗給整備建議並直達出陣編成、時限敗明寫攻方未取勝
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T18:00:00+08:00
---

# PROG-2-11134 戰敗結算：撤退建議與時限敗文案

## 依據
- 總 PM 裁決 (A)(B)；疊在草稿 PR #3408（PROG-2-11121）之上。

## 範圍
1. 撤退敗依戰力／兵種相剋／派兵數給一句建議；有戰報重點時加「建議」列，不藏在收合明細。
2. 「回去整備」回大廳後直接打開出陣編成（撤退與實力差距兩種都適用）。
3. 時限敗說明改「時限到，攻方未取勝」；同分不寫「判敵方勝」；敗因列不說「被突破」。橫幅標題與勝負規則不改。
4. 結算鈕 812x375 實際 CSS 觸控高不在本卡（草稿 PR #3373 處理）。

## 驗收
- tsc 0 錯、run-cli 全過、compute-gate standard、812x375 與 1920x1080 實跑撤退敗與時限敗。

## notes
- 2026-12-08 | in-progress | 開工
- 2026-12-08 | done | tsc 0 錯；run-cli ALL PASS 11962；compute-gate standard 14/14 | 撤退建議、直達出陣編成、時限敗文案四語 | 實跑截圖見共用筆記夾 defeat-1208

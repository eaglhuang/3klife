---
doc_id: doc_task_3910
id: PROG-2-11011
title: 戰場設定面板新增「減少動態」開關
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-07T11:45:00+08:00
---

# PROG-2-11011 戰場設定面板新增「減少動態」開關

## 依據
- PROG-2-10889 待裁定：減少動態只讀偏好，設定面板沒有玩家可點的按鈕。

## 範圍
- `assets/scripts/core/systems/BattleSettingsView.ts`：toggle／儲存／監聽純函式，並讓打擊感偏好存檔保留 reduceMotion 欄位。
- `assets/scripts/ui/components/BattleSettingsComposite.ts`、`assets/resources/ui-spec/layouts/battle-settings-main.json`：新增 BtnReduceMotion（高 52，≥48）。
- i18n 四語系 `battle.settings.reducemotion.on/off`。
- `tests/BattleSettingsView.test.ts`：純函式測試。

## 驗收
- tsc 0 錯、run-cli 全過、compute-gate quick 通過。

## notes
- 2026-12-07 | done | tsc 0 錯；run-cli 全過（新增 3 組）；compute-gate quick 4/4 | 新增 BtnReduceMotion（高 52），存在 juicePrefs 同一把 key 並保留打擊感欄位，saveJuicePrefs 改為合併寫入避免洗掉 reduceMotion；onReduceMotionChanged 即時通知 | 實機待確認面板六鍵版面

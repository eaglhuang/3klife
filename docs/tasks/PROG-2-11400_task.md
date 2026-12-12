---
id: PROG-2-11400
title: 學府女神祈禱純邏輯（年度過渡爆發素質）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-09T17:00:00+08:00
doc_id: pending
---

# PROG-2-11400 學府女神祈禱純邏輯

## 依據
- 規則建議：女神祈禱規則建議（flowC，12/09）。使用者要求第一年到第二年之間的爆發素質演出一定要做。

## 範圍
- `assets/scripts/core/systems/nurture/AcademyGoddessPrayer.ts`：主祈願、各維爆發量、單維上限 500 壓縮、溢出轉學識點、小成就（純邏輯，不依賴 cc）。
- `assets/resources/data/academy-goddess-prayer.json`：所有係數（建議值，待 PM 校準）。
- `assets/scripts/core/systems/nurture/AcademyTypes.ts`：末端新增選填欄位 `goddessPrayer`。
- `tests/AcademyGoddessPrayer.test.ts`：單元測試與 64 組 sim36 式分布驗證。

## 不做
- 不改 AcademyFlowView／AcademyFlowController／LobbyScene／GameSession；不做畫面。

## notes
- 狀態: 純邏輯完成；tsc 0 錯誤、AcademyGoddessPrayer 與 sim36 測試全過、compute-gate quick 5/5。
- 待接線: 控制器於第 36 回合結束呼叫 computeGoddessPrayer（需提供本年各維訓練／彩圈次數）→ applyGoddessPrayerToSnapshot；畫面只讀 goddessPrayer.results。

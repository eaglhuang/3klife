---
id: PROG-2-11300
title: 戰場天氣／地形效果說明：點天氣名稱與空地格顯示一行程式實際生效的效果（四語）＋單元測試
status: done
completed_at: 2026-12-09T08:30:00+08:00
completed_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T07:30:00+08:00
started_by_agent: ClaudeCode_claude-opus-5-5
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
---

# PROG-2-11300 戰場天氣／地形效果說明

## 依據
- 調查稿：side-session-notes night-1208/weather-terrain-hints.md（逐項對照程式與規格）。
- 問題：戰場內天氣只有名稱，地形效果幾乎沒有文字說明，玩家只能從數字反推。

## 範圍
- 新增 `assets/scripts/core/systems/WeatherTerrainHint.ts`：純邏輯，只組出「程式真的有做的效果」的 i18n key 與數字（數值來自既有規則函式，不另寫死）。
- `BattleHUDComposite.ts`：天氣小標新增 `onEnvChipTap` 回呼（不改版面）。
- `BattleUIBridge.ts`：點天氣小標 → toast 一行說明；點空地格（無 buff）→ toast 一行地形說明。沿用既有 `deployRuntime.showToast`，不新建節點。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：各補 24 條 `battle.hint.*`。
- `tests/WeatherTerrainHint.test.ts`：天氣數字、地形效果、四語 key 齊全。

## 不做
- 不改任何戰鬥數值與規則。
- 規格有寫但程式沒做的項目不列（雷暴機械損毀／士氣、雨天機械故障、大霧視野 -3、大霧免疫 100% 命中、夜戰暴擊 +20%、士氣 -10）。
- 不改 doc_spec 規格文件；不一致的 8 項記在 side-session-notes decisions-draft.md 供裁決。
- 不建置（不跑 web 建置）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `npm run test:unit`（含新測試）。
- compute-gate standard。

## notes
- 2026-12-09：實作完成。點天氣小標 → toast 一行說明；點空地格 → toast 一行地形說明；只列程式實際生效的效果。
- 2026-12-09：單元測試 ALL PASS 12471（新增 WeatherTerrainHint 12 項）；tsc 錯誤 0；compute-gate standard 15/15。
- 2026-12-09：鎖卡時程序有誤：先改檔後才上鎖（已於鎖定後補齊，鎖定 scope 另補 IBattleUIComponents.ts）。
- 2026-12-09：規格與程式不一致 8 項已追加到 side-session-notes decisions-draft.md，未改規格文件。

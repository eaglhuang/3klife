<!-- doc_id: doc_task_3507 -->
# 任務卡：academy-school-events-engine（PROG-2-10535）

## frontmatter
```yaml
id: PROG-2-10535
status: done
priority: P2
area: life / academy / random-event
started_at: "2026-12-02T00:00:00+08:00"
started_by_agent: "ClaudeCode_claude-haiku-5-5"
related: "PROG-2-10500（Antigravity 包4 Draft PR #2968，事件表資料）"
```

## 目標
- 實作學府隨機事件的純邏輯：依季節／年齡／血統／前置事件／好感下限／屬性下限篩選可觸發事件，加權抽選（可注入亂數種子），並結算選項對好感與屬性的影響。
- 事件表資料沿用 Antigravity 包4（`life-school-random-events.json`，12 則），本分支複製進來，不動 PR #2968 分支。

## 實作範圍
- `assets/scripts/core/systems/nurture/AcademySchoolEventEngine.ts`（＋ `.meta`）
- `assets/resources/data/life-school-random-events.json`（＋ `.meta`）
- `tests/AcademySchoolEventEngine.test.ts`
- `tests/run-cli.ts`（註冊新套件）
- `docs/tasks/academy-school-events-engine_task.md`（本卡）

## 設計約定
- `childOrigin` 與血統列舉 `biological / orphan / reborn` 對齊（同 `LineageCompatAndArtModel`）；未知值防呆：只能匹配 `any` 事件，事件表內未知值判為格式錯誤並略過。
- 同一事件在同一修業期只觸發一次（已完成清單內者不再候選）。
- 好感與屬性變化只做加減，不在引擎內夾限。
- 純函式，不依賴 cc，不碰 UI。

## 驗證紀錄
- [x] `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0
- [x] `tests/run-cli.ts` 新增 11 項全數通過（資料解析、篩選、血統、前置、一次性、好感／屬性下限、抽選、加權、結算、未知選項、防呆）
- [x] `node tools_node/compute-gate.js --profile standard --agent-feedback`（通過；atm-governance 的 doc_id 撞號已改為 doc_task_3506）

## notes
- 狀態：完成；Draft PR #2982。
- 同次 run-cli 另有一項既有失敗（Spine 預載相關，與本卡無關）。

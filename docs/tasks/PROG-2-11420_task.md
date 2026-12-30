---
doc_id: doc_task_4395
id: PROG-2-11420
title: 戰前部署左側虎符欄卡槽資料驅動（第一步：不再限 4 格；捲動與手勢仲裁為第二步）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T13:00:00+08:00
---

# PROG-2-11420 虎符欄卡槽資料驅動（第一步）

## 背景
- 戰前部署左側虎符欄（`TigerTallyComposite.ts`，版面 `tiger-tally-main.json`）原本固定 TallyCard1～4，只能顯示 4 格。
- 使用者需求：兵種／虎符欄要能上下捲動與拖拉，之後盟軍虎符卡也放在這欄。

## 範圍（第一步）
- `TigerTallyComposite.ts`：卡槽數改由卡牌資料長度決定；模板 4 槽之外，以第 4 張為原型複製（只增不減，隱藏而不銷毀）；子節點查找統一走 `_slotNode`／`_slotSprite`（含複製節點）。
- 新增 `core/systems/TallyCardSlots.ts`（純邏輯：補槽張數、節點改名）。
- 觸控下限 48px 保留；812x375 與 1920 版面不變；卡數 ≤4 時行為與現狀一致。
- `tests/TallyCardSlots.test.ts`：超過 4 張、改名、第 5 張以後的按壓／拖曳事件。

## 不做（第二步）
- ScrollView 與手勢仲裁（垂直位移超過門檻才捲動；拖出仍走 TallyCardPress）尚未做。
- 盟軍虎符卡接入此欄尚未做。
- 戰場核心規則（五路對撞、單挑、勝負、核心數值、敵方行為）不改。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `npm run test:unit` 全過。
- `compute-gate --profile standard` 全過。
- 實機（812x375 與 1920）卡數 4 時畫面與現狀一致；超過 4 張的顯示範圍於第二步（捲動）處理。

---
id: PROG-2-12781
title: 季末演出地圖標記固定大小、一次一件、清單時收掉
status: done
type: bug
priority: P0
owner: ClaudeCode_claude-opus-5-6
started_at: 2026-12-23T23:47:00+08:00
started_by_agent: ClaudeCode_claude-opus-5-6
---

## 目標

「這一季發生的事」跳出時，城名牌與事件圓章放大數倍、模糊、堆疊蓋住地圖。

## 驗收

- 名牌高 ≤ 畫面高 5%、圓章 ≤ 7%，各鏡頭倍率與直橫皆同，不重疊、不糊。
- 一次只標一件，演完淡出；清單出現時地圖不留標記；重看亦同。

## notes

狀態: 完成。
驗證: 新增 tests/SeasonParadeMarks.test.ts 與既有 SeasonParadeControls 共 10 項通過；無實機畫面驗證。
阻塞: 未重現使用者畫面，舊尺寸為何沒被重建修回屬推測。

---
id: PROG-2-12640
title: 第一次進生活圈三步引導（抓起、放到店家、點武將）
status: done
owner: ClaudeCode_claude-sonnet-5
created_by_agent: ClaudeCode_claude-sonnet-5
started_by_agent: ClaudeCode_claude-sonnet-5
started_at: 2026-12-22T10:00:00+08:00
---

# PROG-2-12640 第一次進生活圈三步引導

## 規則
- 三步：長按抓起武將 -> 拖到店家門口放下 -> 點武將看需求；玩家真的做到才進下一步，可隨時略過，完成或略過後不再出現。
- 找不到武將或店家時該步自動略過；引導不擋操作目標，不與第一次提示、街景首訪、說明卡、街頭小事同時出現。
- 純邏輯在 ui/life/LifeFirstGuide.ts，畫面在 cocos/LifeFirstGuideView.ts，LifeProtoScene 只留接線。

## notes
- 狀態: 完成（PR 待合併）。驗證: tests/LifeFirstGuide.test.ts 7 則通過；未跑 tsc 與全量。畫面未驗收（未開編輯器）。
- 新 key（待翻譯管理員補四語）: life.first_guide.step_1／step_2／step_3／skip。
- 接線: beginGrab（抓起）、venue_enter／venue_meet（放到店家）、onStreetTap 點武將；#5220、#5246 未合入時第 3 步只偵測點開武將。

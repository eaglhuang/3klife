---
doc_id: doc_task_8201
id: PROG-2-12797
title: 結算戰果頁按鈕（戰報、再來一場、返回首頁）文字換行整理
status: done
type: bug
priority: P2
owner: ClaudeCode_sonnet-5.6
started_at: 2026-12-29T12:00:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
---

## 目標

rc6 驗收（問題表「橫式戰果戰報鈕換行」）：橫式戰果頁「戰報（首功、勝因）」鈕，右括號單獨掉到第二行。

## 修法

- `VictoryResultPresenter.ts` 新增 `fitResultButtonText`：一行放得下就一行；放不下平均分兩行（切在兩行最寬最小處）；最多兩行；兩行仍超寬才縮字級，下限為最小可讀字級。
- 「▸」不單獨成行、不掛行尾；行首不接收尾標點，行尾不接開頭括號；拉丁字不切斷。
- `VictoryResultComposite.ts` 對 `btnReportToggle`、`btnAgain`、`btnHome`、`lootMore` 記原文，依鈕寬（減每邊 8px）重排；於 `_onAfterBuildReady` 與 `fitSafeArea` 呼叫。

## 驗收

- `tests/ResultButtonWrap.test.ts` 單支 4 項全過（三語最長戰報鈕字與「返回首頁」）。
- 寬鈕不動；窄鈕最多兩行、每行不超寬、無一兩字短行；「▸」不單獨成行。
- 未跑 tsc、建置、整套測試、瀏覽器與 Cocos 實機。

## notes

2026-12-29 | 狀態: done | 驗證: `tests/ResultButtonWrap.test.ts` 單支 4 項通過；encoding touched 檢查通過 | 變更: `assets/scripts/ui/components/VictoryResultPresenter.ts`、`assets/scripts/ui/components/VictoryResultComposite.ts`、`tests/ResultButtonWrap.test.ts`、本卡 | 阻塞: none。四語主檔與戰鬥規則未動；實機鈕寬未確認。

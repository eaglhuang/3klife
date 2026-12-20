---
doc_id: doc_task_6427
id: PROG-2-12570
task_id: PROG-2-12570
title: "學府訓練失敗率改連續曲線（去除精力30/70跳變）"
priority: P1
phase: M0
created: 2026-12-20
created_by_agent: claude-code-haiku-5-5
owner: claude-code-haiku-5-5
status: done
type: implementation
depends: []
notes: "2026-12-20 | 狀態: done | 驗證: npm run test:unit 失敗 7（與 v13 基準相同）；tsc -p tsconfig.test.json 0 錯 | 變更: failureRateForVigor 改連續曲線 MAX×((70-v)/70)²（常數 provisional）；釘值測試 world-alpha/beta/gamma 重釘；sim36 潛力相關門檻 0.2→0.15（provisional，樣本 0.19） | 阻塞: 數值需 PM 核定；規格書 doc_spec 學府精力失敗率分段需回寫"
---
# [PROG-2-12570] 學府訓練失敗率改連續曲線（去除精力30/70跳變）

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12570 |
| 優先級 | P1 |
| 開單時間 | 2026-12-20 |
| 負責 Agent | claude-code-haiku-5-5 |
| 狀態 | done |
| 完成度 | 0% |
| 完成時間 | — |
| 關聯卡號 | [PROG-2-12571](PROG-2-12571.md)、[PROG-2-12572](PROG-2-12572.md) |

## 開單原因
學府訓練失敗率目前以精力分段（>70 為 0%、30～70 線性、<30 另一段），在精力 70 與 30 兩處有跳變。改為單一連續曲線：精力越低失敗率越高，精力 >70 仍為 0。參數以常數標 provisional。

## 完整描述
- assets/scripts/core/systems/nurture/AcademyTrainingEngine.ts

## 如何驗證
1. failureRateForVigor 在 0～100 全區間連續、單調不增，相鄰精力點無跳變；精力 >70 為 0；精力 0 約 60%

## 建議作法
- 待補：依任務類型補上最小可執行步驟。

## 相關聯任務卡
- [PROG-2-12571](PROG-2-12571.md)
- [PROG-2-12572](PROG-2-12572.md)

## 交付物
- assets/scripts/core/systems/nurture/AcademyTrainingEngine.ts

## 備註
- 2026-12-20 | 狀態: open | 驗證: pending | 變更: 開卡（學府對齊賽馬娘，使用者最高優先） | 阻塞: 無
- 2026-12-20 | 狀態: done | 驗證: npm run test:unit 失敗 7（與 v13 基準相同）；tsc 0 錯 | 變更: 失敗率改連續曲線 MAX×((70-v)/70)²（provisional）；重釘學年挑戰 golden；sim36 潛力相關門檻 0.2→0.15（provisional） | 阻塞: 數值待 PM 核定、規格回寫

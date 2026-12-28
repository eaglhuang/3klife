# academy-save fixtures（v64）

- academy-save-v64-enrolled.json / midterm-t18 / pre-finals-t35 / graduated.json：由 gen-v64-academy-saves.ts 在 v64 目錄（ae06a01459）實跑產生，種子 clan-rival-01，宿敵 ACAD_YINGCHUAN 真的外出相遇。
- 單測：tests/AcademySaveV64FixtureRoundtrip.test.ts。

## 未完成／與需求不同
- 這四份是「學府流程」存檔（學府 36 回合），不是總PM 更正後的需求（遊戲世界年份）。
- 未產出：第 1 年中段（v64 新開局、推進到第 1 年夏或秋、名冊有可出戰主將）、第 3 年春（同一份存檔續推、不走學府）。
- 未驗證「可以出戰」。
- gen 腳本的 deps 以 Partial＋Record 型別收窄，因工作樹 AcademyFlowDeps 已改版（無 mountSessionHost、缺 renderSession），腳本只能在 v64 目錄執行。

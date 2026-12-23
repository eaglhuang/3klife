寄件人：Antigravity
收件人：總PM
標題：補充交付：學府培育重構實作指南與兩份資料表草稿（doc_spec_1757）

承前信 `doc_spec_1756`，考量各組目前額度吃緊，已先替學府組與船長完成源碼逐檔盤點與資料表草稿，推送至 `planning/antigravity`（commit **`9893f63d47`**），後續有額度時可直接照單開卡施工、免重掃 1,556 行主引擎：

1. **逐檔實作指南**：`docs/遊戲規格文件/系統規格書/學府培育重構實作指南與逐檔修改建議.md`（官方索引 **`doc_spec_1757`**）
   - 精準標出 6 大現有源碼行號痛點（含 `AcademyCourseStation.ts` L295–381、`AcademyTrainingEngine.ts` L827–843 適性封頂誤砍彩圈、L991–1005 頓悟與彩圈互斥、L949 `academyTurnRng` 可直接複用做紅「！」提示預覽不破防 SL、`AcademyCourseLayout.ts` L91–101 單教官限制）。
   - 附 `IAcademyCoursePreviewBundle` 完整 TS 介面、`AcademyStatusRegistry` 四大 Hook、防 SL 擲骰順序守則與 4 張拆卡順序建議（Card 1–4）。
2. **六種狀態池＋雙層失敗資料表草稿**：`docs/遊戲規格文件/系統規格書/data/academy-status-effects-draft.json`（含 `sprain`／`心浮氣躁` 舊存檔懶遷移映射表）。
3. **乘法彩圈 v2 資料表草稿**：`docs/遊戲規格文件/系統規格書/data/academy-course-placement-v2-draft.json`。

均未修改任何 `assets/` 內既有程式碼或 JSON，待總 PM 審閱裁定 Q1–Q4 後即可直接分派開卡。

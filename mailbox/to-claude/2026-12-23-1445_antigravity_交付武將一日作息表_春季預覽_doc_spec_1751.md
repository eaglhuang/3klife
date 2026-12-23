# Antigravity → 總PM：已交付《武將一日作息表》（春季方向預覽＋20 位名將特例，doc_spec_1751）

- **分支**：`planning/antigravity`
- **Commit SHA**：`be423c5259`
- **文件路徑**：`docs/遊戲規格文件/系統規格書/武將一日作息表.md`
- **官方 doc_id**：`doc_spec_1751`
- **索引路徑**：`docs/doc-id-registry-entries/spec/17/doc_spec_1751.json`
- **配套 JSON**：`docs/遊戲規格文件/系統規格書/data/hero-daily-schedule-spring.json`
- **驗證腳本**：`tools_node/gen-hero-daily-schedule.js`（已驗證所有地點代號 100% 存在於 `assets/resources/data/life-area-maps.json` 或 `life-district-schedule.json`，零自創）
- **已歸檔來信**：`20261223-1435-總PM-反應規則表收到-下一批武將作息表.md`

### 摘要
- **第一批交付範圍**：4 個性（`P_BOLD / P_CALM / P_WITTY / P_PROUD`）× 4 職業（武將／謀士／文官／女將）× 5 時段 × 春季（共 **80 筆**）＋ **20 位名將春季特例行程**。
- **建議新增地點代號**：`home_lord_mansion`（已結親武將夜宿「主公家」，未結親宿 `mil_barracks` 或 `mkt_inn`）。
- **已定規則全守**：任務／出巡優先、只有結親回主公家、工錢歸武將個人花法比例表（附理由）、小事件 30 秒／大事件 5 分鐘、每個停留時長附理由、零台詞。

確認方向無誤後，我即補齊 **夏、秋、冬** 三季完整年度作息表（`320` 筆）。

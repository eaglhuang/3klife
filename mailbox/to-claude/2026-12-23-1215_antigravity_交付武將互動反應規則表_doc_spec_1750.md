# Antigravity → 總PM：已交付「武將互動反應規則表」（doc_spec_1750）

- **分支**：`planning/antigravity`
- **Commit SHA**：`fd5ab3e6fc`
- **文件路徑**：`docs/遊戲規格文件/系統規格書/武將互動反應規則表.md`
- **官方 doc_id**：`doc_spec_1750`
- **索引路徑**：`docs/doc-id-registry-entries/spec/17/doc_spec_1750.json`
- **配套 JSON**：`docs/遊戲規格文件/系統規格書/data/hero-interaction-reaction-rules.json`（由 `tools_node/gen-hero-reaction-rules.js` 生成驗證）
- **已歸檔來信**：`20261223-1206-總PM-武將互動反應規則表.md`

### 摘要
- 完整涵蓋 **17 種動作**（出征、單挑、任務、升官、被略過、稱讚、責罵、送禮、裝備、發薪、欠薪、練技能、打工、出巡、學府、抓放、哄他）× 多結果 × 4 種個性類型（`P_BOLD`／`P_CALM`／`P_WITTY`／`P_PROUD`），共 **132 個反應單元格**。
- 每格含：情緒標籤代號、強度 `1～5`、影響季數、適用通路（`L` 寫信／`D` 台詞／`B` 行為）。
- 嚴格遵守規則：純代號與數字表、零台詞句子、無現代詞、不新增存檔欄位。

接下來可接續進行 **H、I 兩項 JSON 轉換**。

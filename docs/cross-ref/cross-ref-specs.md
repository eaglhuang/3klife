<!-- doc_id: doc_index_0002 -->
# Cross-Reference: 規格書索引（文件 → 相關文件）

> 這是 doc_index_1126 的 A 節分片。完整索引見 `docs/cross-reference-index.md (doc_index_1126)` (doc_index_1126)。
> 最後更新請參考母檔 Header。
>
> **doc_id 查詢**：用 `node tools_node/resolve-doc-id.js <搜尋詞>` 查文件代號，或瀏覽 `docs/doc-id-registry.md (doc_other_4198)` (doc_other_4198)。
> ⚠️ **壓縮版（doc_id 索引）**：中文名稱已移除，查詢名稱請用 resolve-doc-id.js。人類可讀進度 → `docs/cross-ref/cross-ref-進度.md (doc_index_0017)` (doc_index_0017)

## A. 規格書索引（文件 → 相關文件）

> 只列出明確的依賴 / 引用關係，不列模糊的主題重疊。
>
> **2026-04-26 兵源鏈補充**：`doc_spec_0037`（領地治理）、`doc_spec_0032`（經濟）、`doc_spec_0014`（官職）、`doc_spec_0040`（戰場部署）、`doc_spec_0012`（虎符）、`doc_ui_0001`（主戰場 UI）、`doc_ui_0012`（武將人物介面）、`doc_tech_0014`（Data Schema）共同採用 `人口 -> 城市兵源 -> 出征軍勢 -> 場上分隊`。

### 核心基礎系統

| 規格書 |被依賴（下游系統）|依賴（上游系統）|
|---|---|---|
| doc_data_0001 |doc_spec_0012、doc_spec_0016、doc_data_0002、doc_spec_0041、doc_spec_0040、doc_spec_0043|—|
| doc_spec_0016 |doc_spec_0043、doc_spec_0029、doc_spec_0018、doc_spec_0017、doc_spec_0021、doc_ui_0012、doc_spec_0038、doc_spec_0030、doc_spec_0174|doc_data_0001、doc_spec_0034、doc_spec_0008、doc_spec_0038、doc_spec_0030、doc_spec_0174|
| doc_spec_0008 |全系統（UID/Bloodline_ID/Gene/Status/ATM Atomic ID 統一定義）|—|

### 血統 + 因子系統族群

| 規格書 |被依賴|依賴|
|---|---|---|
| doc_spec_0011 |doc_spec_0010、doc_spec_0026、doc_spec_0028、doc_spec_0005、doc_spec_0024、doc_spec_0012、doc_spec_0022、doc_ui_0012、doc_spec_0031、doc_ui_0027、doc_spec_0181、doc_spec_0184|—|
| doc_spec_0181 |doc_spec_0182、doc_spec_0184、doc_spec_0185、doc_spec_0183|doc_spec_0011、doc_spec_0009、doc_spec_0028|
| doc_spec_0182 |doc_spec_0184|doc_spec_0181、doc_spec_0026、doc_spec_0042|
| doc_spec_0184 |doc_spec_0185|doc_spec_0181、doc_spec_0182、doc_spec_0011、doc_spec_0027|
| doc_spec_0185 |doc_spec_0183|doc_spec_0181、doc_spec_0184、doc_spec_0028、doc_spec_0018|
| doc_spec_0183 |—|doc_spec_0181、doc_spec_0185、doc_spec_0022、doc_spec_0006|
| doc_spec_0186 |doc_spec_0187、doc_spec_0188、doc_spec_0189、doc_spec_0190、doc_spec_0191、doc_spec_0192、doc_spec_0193、doc_spec_0198、doc_spec_0240|doc_spec_0181、doc_spec_0196、doc_spec_0197|
| doc_spec_0187 |doc_spec_0201、doc_spec_0202、doc_spec_0203、doc_spec_0204、doc_spec_0205|doc_spec_0186|
| doc_spec_0188 |doc_spec_0206、doc_spec_0207、doc_spec_0208、doc_spec_0209、doc_spec_0210|doc_spec_0186、doc_spec_0187|
| doc_spec_0189 |doc_spec_0216、doc_spec_0217、doc_spec_0218、doc_spec_0219、doc_spec_0220、doc_spec_0221、doc_spec_0222、doc_spec_0223|doc_spec_0186、doc_spec_0187|
| doc_spec_0190 |doc_spec_0237、doc_spec_0238|doc_spec_0186|
| doc_spec_0191 |doc_spec_0211、doc_spec_0212、doc_spec_0213|doc_spec_0186|
| doc_spec_0192 |doc_spec_0229、doc_spec_0230、doc_spec_0231、doc_spec_0232、doc_spec_0233、doc_spec_0234、doc_spec_0235、doc_spec_0236|doc_spec_0186|
| doc_spec_0193 |doc_spec_0227、doc_spec_0228|doc_spec_0186|
| doc_spec_0194 |doc_spec_0186、doc_spec_0198、doc_spec_0199、doc_spec_0244|doc_spec_0186|
| doc_spec_0195 |doc_spec_0242、doc_spec_0243|doc_spec_0186|
| doc_spec_0196 |doc_spec_0186|doc_spec_0011|
| doc_spec_0197 |doc_spec_0186|doc_spec_0011|
| doc_spec_0198 |doc_spec_0199、doc_spec_0244|doc_spec_0186、doc_spec_0194|
| doc_spec_0199 |doc_spec_0244|doc_spec_0198|
| doc_spec_0244 |—|doc_spec_0199、doc_spec_0198|
| doc_spec_0010 |doc_spec_0038、doc_spec_0041、doc_spec_0009、doc_spec_0035、doc_spec_0024|doc_spec_0011|
| doc_spec_0009 |doc_spec_0006|doc_spec_0010、doc_spec_0026|
| doc_spec_0005 |doc_spec_0012|doc_spec_0011、doc_spec_0042|
| doc_spec_0024 |—|doc_spec_0011、doc_spec_0010|
| doc_spec_0022 |doc_spec_0012、doc_spec_0027、doc_ui_0012|doc_spec_0011、doc_spec_0018、doc_spec_0042|
| doc_spec_0035 |—|doc_spec_0010|

### 養成流水線

| 規格書 |被依賴|依賴|
|---|---|---|
| doc_spec_0028 |doc_spec_0003、doc_spec_0027|doc_spec_0011、doc_spec_0010、doc_spec_0006、doc_spec_0033、doc_spec_0018|
| doc_spec_0026 |doc_spec_0038、doc_spec_0027、doc_spec_0044|doc_spec_0010、doc_spec_0009、doc_spec_0033|
| doc_spec_0027 |—|doc_spec_0026、doc_spec_0042、doc_spec_0018、doc_spec_0022、doc_spec_0029、doc_spec_0028|
| doc_spec_0018 |doc_spec_0028、doc_spec_0027、doc_spec_0022、doc_spec_0012|doc_spec_0034、doc_spec_0033|
| doc_spec_0042 |doc_spec_0005、doc_spec_0027、doc_spec_0029、doc_spec_0028|doc_spec_0016、doc_spec_0026|
| doc_spec_0043 |doc_spec_0012|doc_data_0001、doc_spec_0010、doc_spec_0026|
| doc_spec_0030 |doc_ui_0012、doc_ui_0001、doc_spec_0040|doc_spec_0042、doc_spec_0016|

### 戰場系統族群

| 規格書 |被依賴|依賴|
|---|---|---|
| doc_spec_0040 |doc_spec_0007、doc_spec_0044、doc_ui_0001|doc_spec_0032、doc_spec_0012、doc_data_0001、doc_spec_0019、doc_spec_0039|
| doc_spec_0012 |doc_spec_0040、doc_spec_0007、doc_ui_0012、doc_ui_0001、doc_spec_0174|doc_spec_0043、doc_spec_0038、doc_spec_0011、doc_spec_0022、doc_spec_0005、doc_spec_0174|
| doc_spec_0041 |—|doc_spec_0010、doc_spec_0038、doc_data_0001|
| doc_spec_0038 |doc_spec_0041、doc_spec_0039（格子戰法定義）、doc_spec_0016、doc_ui_0012、doc_ui_0001、doc_spec_0040|doc_spec_0010、doc_spec_0026、doc_spec_0027、doc_spec_0016|
| doc_spec_0019 |doc_spec_0040|doc_spec_0042|
| doc_spec_1236（年終守城戰） |—|doc_spec_0049、doc_spec_0376、doc_spec_0525、doc_spec_1182、doc_spec_1184、doc_spec_1186|
| doc_data_0002 |—|doc_data_0001、doc_spec_0040|
| doc_spec_0007 |doc_spec_0002、doc_ui_0027|doc_spec_0040、doc_spec_0044、doc_spec_0012、doc_spec_0041、doc_spec_0032|
| doc_spec_1333 |doc_spec_0457|doc_spec_0014、doc_spec_0002|
| doc_spec_1334 |doc_spec_1333|doc_spec_0457、doc_spec_0007|
| doc_spec_1335 |doc_spec_1334|doc_spec_0457|
| doc_spec_1336 |doc_spec_0007|doc_spec_0007|
| doc_spec_1337 |doc_spec_1336|doc_spec_0007、doc_spec_1334|
| doc_spec_0020 |doc_spec_0002、doc_spec_0039|doc_spec_0032、doc_spec_0037、doc_spec_0014、doc_spec_0022、doc_spec_0018|
| doc_spec_0039** |—|doc_spec_0038、doc_spec_0041、doc_spec_0030、doc_spec_0044、doc_spec_0040、doc_ui_0001、doc_spec_0020（E-4/E-5 場景戰法觸發）|
| doc_spec_0044 |doc_spec_0007、doc_ui_0001|doc_spec_0040、doc_spec_0039、doc_spec_0026、doc_spec_0032|
| doc_spec_0002 |doc_spec_0039、doc_ui_0012、doc_spec_0015、doc_other_0011、doc_spec_0178|doc_spec_0037、doc_spec_0014、doc_spec_0032、doc_spec_0034、doc_spec_0020、doc_tech_0014|

### 經濟 & 資源系統

| 規格書 |被依賴|依賴|
|---|---|---|
| doc_spec_0032 |doc_spec_0040、道具系統、doc_spec_0007、doc_spec_0002、doc_spec_0174|doc_spec_0033、doc_spec_0037、doc_spec_0174|
| doc_spec_0174 |doc_spec_0036、doc_spec_0017、doc_spec_0012、doc_spec_0016、doc_spec_0032、doc_tech_0014、doc_ui_0012|doc_spec_0036、doc_spec_0017、doc_spec_0012、doc_spec_0016、doc_spec_0032、doc_spec_0001、doc_data_0001、doc_ui_0012、doc_tech_0014、doc_spec_0155、doc_spec_0119、doc_spec_0061、doc_spec_0104、doc_spec_0107、doc_spec_0117、doc_spec_0118、doc_spec_0111、doc_spec_0115、doc_spec_0106、doc_spec_0063|
| doc_spec_0037 |doc_spec_0032|doc_spec_0034|
| doc_spec_0014 |doc_spec_0002、doc_spec_0020|doc_spec_0037、doc_spec_0034|
| doc_spec_0033 |doc_spec_0028、doc_spec_0026、doc_spec_0032|doc_spec_0018|
| doc_spec_0036 |doc_spec_0174|doc_spec_0032、結緣系統、傭兵系統、doc_spec_0026、doc_spec_0037、doc_spec_0174|
| doc_spec_0034 |doc_spec_0018、doc_spec_0037、doc_spec_0026|—|

### 社交 & 留存

| 規格書 |被依賴|依賴|
|---|---|---|
| doc_spec_0029 |doc_spec_0027、doc_spec_0003|doc_spec_0042|
| doc_spec_0025 |—|doc_spec_0029、doc_spec_0027|
| doc_spec_0015 |doc_tech_0014、doc_ui_0027、doc_spec_0176、doc_spec_0177|doc_spec_0002、doc_spec_0025、doc_spec_0040|
| doc_spec_0176 |doc_spec_0177、doc_tech_0014|doc_spec_0015、doc_spec_0016、doc_spec_0026、doc_tech_0014、doc_spec_0177|
| doc_spec_0177 |doc_spec_0176、doc_tech_0014、doc_ui_0012、doc_tech_0080|doc_spec_0176、doc_spec_0015、doc_tech_0012、doc_tech_0014、doc_spec_0170、doc_spec_0171、doc_spec_0172、doc_tech_0080、doc_other_4228|
| doc_spec_0006 |doc_spec_0028|doc_spec_0009|
| doc_spec_0003 |—|doc_spec_0028、doc_spec_0029、doc_spec_0021、doc_spec_0026|
| doc_spec_0021 |doc_spec_0003|doc_spec_0032、doc_spec_0016|
| doc_spec_0017 |doc_spec_0174|doc_spec_0043、doc_spec_0029、doc_spec_0174|

### 樞紐 & 規劃文件

| 規格書 |被依賴|依賴|
|---|---|---|
| doc_spec_0045 |—|doc_spec_0016、doc_spec_0028、doc_spec_0026、doc_spec_0011、doc_spec_0010、doc_spec_0040|
| doc_spec_0178 |—|doc_spec_0002、doc_spec_0017、doc_tech_0012、doc_tech_0014|
| doc_tech_0014 |doc_spec_0174、doc_spec_0176、doc_spec_0177|全系統（匯總所有 I 區 Schema）、doc_spec_0002、doc_spec_0020、doc_spec_0014、doc_spec_0015、doc_spec_0007、doc_spec_0032、doc_spec_0039、doc_spec_0026、doc_spec_0022、doc_ui_0012、doc_spec_0174、doc_spec_0176、doc_spec_0177|
| doc_spec_0031 |doc_spec_0004、doc_ui_0027|doc_spec_0042、doc_spec_0011、doc_spec_0009、doc_spec_0036|
| doc_spec_0004 |—|doc_spec_0031、doc_ui_0027|
| doc_ui_0005 |doc_ui_0027|doc_spec_0011、doc_ui_0012|

### Docs 層級文件

| 文件 |被依賴|依賴|
|---|---|---|
| doc_index_0011 |全專案（最高執行準則）|—|
| doc_ai_0025 |doc_index_0011、doc_ai_0018、doc_ai_0015、doc_ai_0013|doc_index_0011|
| doc_spec_0161 |doc_tech_0007、doc_ui_0001|doc_spec_0040、doc_spec_0012、doc_data_0001|
| doc_tech_0015 |—|doc_data_0001、doc_spec_0038、doc_spec_0033、doc_spec_0039|
| doc_tech_0007 |—|doc_spec_0161|
| doc_spec_0159 |doc_index_0011|doc_index_1126|
| doc_spec_0001 |doc_index_0011|doc_spec_0159、doc_index_1126|
| doc_tech_0008 |—|doc_spec_0031、doc_spec_0011、doc_spec_0042|
| doc_tech_0009 |doc_tech_0015、doc_tech_0014、doc_spec_0008、doc_spec_0010、doc_spec_0011| — |
| doc_ui_0027 |doc_spec_0004、doc_ui_0049、doc_ui_0012、doc_ui_0009|doc_spec_0031、doc_tech_0008、doc_spec_0011、doc_spec_0012、doc_spec_0015、doc_spec_0007、doc_spec_0032|
| doc_ui_0012 |doc_ui_0049、doc_spec_0016、doc_spec_0011、doc_spec_0038、doc_spec_0041、doc_spec_0012、doc_spec_0026、doc_spec_0022、doc_tech_0014、doc_spec_0174|doc_spec_0030、doc_spec_0174|
| doc_ui_0011 |doc_ui_0012、doc_ui_0049|—|
| doc_ui_0001 |doc_ui_0049|doc_spec_0161、doc_spec_0040、doc_spec_0012、doc_spec_0038、doc_spec_0030、doc_spec_0039（§ 6 場景視覺主題）、doc_art_0002|
| doc_art_0003 |doc_ui_0049、doc_tech_0015|doc_index_0011|
| doc_ui_0051 |doc_ui_0049、doc_ui_0027、doc_art_0003、doc_ui_0035、doc_art_0002、doc_agentskill_0004|doc_index_0011 § 4.1|
| doc_art_0002 |doc_ui_0049、doc_ui_0027、doc_art_0003、doc_ui_0012、doc_ui_0001|doc_ui_0051、doc_ui_0050|
| doc_ui_0032 |doc_ui_0036、doc_ui_0045|doc_index_0012、doc_ui_0049、doc_ui_0050、doc_art_0002|
| doc_ui_0045 |doc_ui_0032、doc_agentskill_0023、doc_agentskill_0030|doc_index_0012、doc_ui_0049、doc_ui_0050、doc_art_0003|
| doc_ui_0037 |doc_ui_0045、doc_ui_0032|doc_index_0012、doc_ui_0049、doc_ui_0050、doc_art_0003、doc_ui_0036|
| doc_ui_0033 |doc_ui_0032|doc_index_0012、doc_ui_0049、doc_ui_0050、doc_art_0002、doc_ui_0034|
| doc_ui_0034 |doc_ui_0032、doc_ui_0033|doc_index_0012、doc_ui_0033、doc_ui_0050|
| doc_ui_0036 |doc_ui_0032|doc_index_0012、doc_ui_0049、doc_ui_0050、doc_art_0002、doc_ui_0001|
| doc_ui_0035 |—|doc_ui_0051 § 8、doc_index_0011、doc_art_0003|
| doc_ui_0049 |doc_agentskill_0022、doc_agentskill_0029、doc_agentskill_0027、doc_agentskill_0004|doc_index_0011、doc_ui_0027、doc_ui_0001、doc_art_0003、doc_ui_0012、doc_ui_0011|
| doc_tech_0012 |doc_spec_0177|doc_tech_0014|
| doc_tech_0080 |doc_spec_0177|doc_other_4228、doc_other_4229、doc_other_4230、doc_other_4231|
| doc_other_0011 |—|doc_spec_0002、doc_tech_0014、doc_ui_0012|

---

### 血統與家系 R5 補全包與遊戲性強化規格增補

| Doc ID | 標題 | 相對路徑 | 摘要說明 |
|---|---|---|---|
| doc_spec_0245 | 01_權威與衝突帳.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/specs/01_權威與衝突帳.md | 權威層級、歷史記錄保留與版本分帳 |
| doc_spec_0246 | 02_全玩法接口矩陣.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/specs/02_全玩法接口矩陣.md | 12組玩法、53具體入口與身份數值契約 |
| doc_spec_0247 | 03_38功能與待決補件追蹤.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/specs/03_38功能與待決補件追蹤.md | 38功能既有契約與缺件追蹤 |
| doc_spec_0248 | 04_共同資料事件時鐘契約.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/specs/04_共同資料事件時鐘契約.md | 共同資料事件、時鐘契約與生命週期 |
| doc_spec_0249 | 05_跨玩法驗收案例.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/specs/05_跨玩法驗收案例.md | 跨玩法Given/When/Then驗收案例 |
| doc_spec_0250 | 內容審核記錄.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/validation/內容審核記錄.md | 工作包內容審核記錄 |
| doc_spec_0251 | 版本漂移記錄.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/validation/版本漂移記錄.md | 固定起點與版本漂移比對記錄 |
| doc_index_1033 | README.md (completion_package) | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/README.md | 血統遺傳與全玩法文件補全工作包總索引 |
| doc_index_1034 | README.md (validation) | docs/遊戲規格文件/系統規格書/血統與家系-R5/completion_package/validation/README.md | 工作包驗證說明索引 |
| doc_spec_0288 | C2_R5_遊戲性決策拍板與體驗強化增補規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/C2_R5_遊戲性決策拍板與體驗強化增補規格書.md | DEC決策編號校正、已核基線與候選設計分帳、體驗強化提案 |
| doc_spec_0289 | C2_R5_待補數據表與Catalog定案總表.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/C2_R5_待補數據表與Catalog定案總表.md | 17項缺口真實狀態分帳、childLUK/peakType/近親與查券候選表 |
| doc_spec_0290 | C2_R5_本地AI回覆更正與證據分帳報告.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/C2_R5_本地AI回覆更正與證據分帳報告.md | 血統公式驗證器、Q00-Q12、關聯玩法與全玩法盤點之更正與證據分帳報告 |
| doc_index_1035 | README.md (all_gameplay_inventory_v1) | docs/遊戲規格文件/系統規格書/血統與家系-R5/all_gameplay_inventory_v1/README.md | 3KLife全玩法盤點第一階段索引（42玩法域+4共同關卡） |
| doc_spec_0291 | 全玩法覆蓋清單.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/all_gameplay_inventory_v1/全玩法覆蓋清單.md | 42個玩法域（G01-G42）與4個共同關卡（X01-X04）分母與未驗缺口清單 |
| doc_spec_0292 | 跨系統待驗邊界.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/all_gameplay_inventory_v1/跨系統待驗邊界.md | 14條優先跨系統驗收邊界（抽卡/出生/時鐘/退役競爭等）待跑案例 |
| doc_spec_0293 | 總覽與驗收界線.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/總覽與驗收界線.md | 全玩法研究第二批（招募/名冊/治理/精力167案）總覽與驗收界線 |
| doc_index_1036 | README.md (recruitment-prophecy) | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/recruitment-prophecy/README.md | G10/G11名士預言與傭兵有界驗證包索引 |
| doc_spec_0294 | 名士與傭兵驗證報告.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/recruitment-prophecy/名士與傭兵驗證報告.md | G10名士預言與G11傭兵試用永久招募38案有界驗證報告 |
| doc_index_1037 | README.md (rival-governance) | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/rival-governance/README.md | G23他國治理外交與盛衰有界驗證包索引 |
| doc_spec_0295 | 他國治理外交與盛衰報告.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/rival-governance/他國治理外交與盛衰報告.md | G23他國治理外交與盛衰45案有界驗證報告（含雙向盟友折扣套利分析） |
| doc_index_1038 | README.md (roster-identity) | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/roster-identity/README.md | G02/G14武將名冊與重複轉生有界驗證包索引 |
| doc_spec_0296 | 名冊與重複流轉報告.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/roster-identity/名冊與重複流轉報告.md | G02/G14武將名冊與重複流轉44案有界驗證報告 |
| doc_index_1039 | README.md (vitality) | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/vitality/README.md | G07精力疲勞恢復與加速卡有界驗證包索引 |
| doc_spec_0297 | REPORT.md (vitality) | docs/遊戲規格文件/系統規格書/血統與家系-R5/gameplay_reviewed_batch2_v1/packages/vitality/REPORT.md | G07精力疲勞恢復與加速卡40案有界驗證報告 |
| doc_index_1040 | README.md (nation_fall_save_v1) | docs/遊戲規格文件/系統規格書/血統與家系-R5/nation_fall_save_v1/README.md | 原生出征→零領地→滅亡→保存讀回與出生20季覆蓋驗證包索引 |
| doc_spec_0298 | REPORT.md (nation_fall_save_v1) | docs/遊戲規格文件/系統規格書/血統與家系-R5/nation_fall_save_v1/REPORT.md | 原生出征→零領地→滅亡→保存讀回（NF01/NF02）有界驗證報告 |
| doc_spec_0299 | INDEPENDENT_REVIEW.md (nation_fall_save_v1) | docs/遊戲規格文件/系統規格書/血統與家系-R5/nation_fall_save_v1/INDEPENDENT_REVIEW.md | 出征滅亡保存鏈獨立複核與6組負向控制驗證報告 |
| doc_spec_0300 | REPORT.md (prior-birth-coverage) | docs/遊戲規格文件/系統規格書/血統與家系-R5/nation_fall_save_v1/provenance/prior-birth-coverage/REPORT.md | 原出生→20季增齡→5歲開獎宿命→育成入場（BN01-BN04）有界驗證報告 |
| doc_index_1052 | README.md (handoff_2983a19f_v1) | docs/遊戲規格文件/系統規格書/血統與家系-R5/handoff_2983a19f_v1/README.md | 最新版血統與出生驗證交接包索引（Commit 2983a19f） |
| doc_spec_0301 | REPORT.md (handoff_2983a19f_v1) | docs/遊戲規格文件/系統規格書/血統與家系-R5/handoff_2983a19f_v1/REPORT.md | 3KLife 最新版血統與出生驗證報告（含純化改星違規反例） |
| doc_spec_0302 | ACAD_CORE_學府培育總控與防SL確定性引擎規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/ACAD_CORE_學府培育總控與防SL確定性引擎規格書.md | 學府培育總控與防 SL 確定性引擎功能規格書（36回合、三態代管、PRNG種子鏈、WAL原子落盤） |
| doc_spec_0303 | ACAD_01_潁川書院_名士清談與策論牌組規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/ACAD_01_潁川書院_名士清談與策論牌組規格書.md | 潁川書院：名士清談與策論牌組功能規格書（天地人三才牌型、清談大會大彩圈） |
| doc_spec_0304 | ACAD_02_幽州演武_沙盤巡哨與煞氣突破規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/ACAD_02_幽州演武_沙盤巡哨與煞氣突破規格書.md | 幽州演武：沙盤巡哨與煞氣突破功能規格書（邊塞巡哨、煞氣突破Surge、負傷代價） |
| doc_spec_0305 | ACAD_03_江東督府_水文天時與陣型火攻規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/ACAD_03_江東督府_水文天時與陣型火攻規格書.md | 江東督府：水文天時與陣型火攻功能規格書（水文氣候預報、陣型天候匹配、風火連鎖） |
| doc_spec_0306 | ACAD_04_洛陽太學_五經注疏與九品官聲規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/ACAD_04_洛陽太學_五經注疏與九品官聲規格書.md | 洛陽太學：五經注疏與九品官聲功能規格書（五經注疏、拜謁公卿、九品官聲、世家遺物） |
| doc_spec_0307 | ACAD_05_隆中草廬_奇門生剋與機巧工造規格書.md | docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/ACAD_05_隆中草廬_奇門生剋與機巧工造規格書.md | 隆中草廬：奇門生剋與機巧工造功能規格書（八門羅盤生剋、木牛流馬連弩組裝、神工天成） |
| doc_spec_0308 | MVP核心循環貫通與遊玩動線功能規格書.md | docs/遊戲規格文件/系統規格書/MVP核心循環貫通與遊玩動線功能規格書.md | MVP 核心循環貫通與遊玩動線功能規格書（5階段狀態機、潁川賽馬娘培育、斬將即時晉升、老將教官傳承） |
| doc_spec_0309 | 戰場策略相剋與即時將階晉升功能規格書.md | docs/遊戲規格文件/系統規格書/戰場策略相剋與即時將階晉升功能規格書.md | 戰場策略相剋與即時將階晉升功能規格書（兵種動態相剋、Ghost Preview、斬將即時升階特寫、全軍士氣拉滿） |
| doc_spec_0310 | 世代功業傳承與退役教官轉化功能規格書.md | docs/遊戲規格文件/系統規格書/世代功業傳承與退役教官轉化功能規格書.md | 世代功業傳承與退役教官轉化功能規格書（老將60歲退役轉教官卡、門閥家族祠堂聲望、雙柱血脈跨代雙奧義共鳴） |

### 共用 base 框架（PROG-2-9200，總綱 ↔ 系統規格書 ↔ 既有規格 ↔ 伺服器文件）

> 總綱 doc_spec_1182；六份系統規格書 doc_spec_1183～1188。「既有規格」＝將降為該框架「包裝差異設定」的規格；「上游」＝該框架要引用的既有規格與伺服器文件。

#### 總綱 ↔ 系統規格書（雙向）

| 規格書 | 被依賴（下游） | 依賴（上游） |
|---|---|---|
| doc_spec_1182（共用框架總綱） | doc_spec_1183、doc_spec_1184、doc_spec_1185、doc_spec_1186、doc_spec_1187、doc_spec_1188、doc_spec_1247、doc_spec_1248、doc_spec_1608 | doc_spec_1181、doc_spec_1180、doc_spec_1179、doc_spec_0655、doc_tech_0010、doc_tech_0013、doc_spec_0334、doc_spec_0469、doc_spec_0656、doc_spec_0683、doc_spec_0662 |
| doc_spec_1183（買賣商店） | doc_spec_1186 | doc_spec_1182、doc_spec_1184、doc_spec_1186 |
| doc_spec_1184（物品庫存） | doc_spec_1183、doc_spec_1185、doc_spec_1186、doc_spec_1187、doc_spec_1188 | doc_spec_1182 |
| doc_spec_1185（任務） / doc_spec_1254（分片索引） | doc_spec_1186、doc_spec_1188 | doc_spec_1182、doc_spec_1184、doc_spec_1186、doc_spec_1188 |
| doc_spec_1186（獎勵） | doc_spec_1183、doc_spec_1185、doc_spec_1187、doc_spec_1188 | doc_spec_1182、doc_spec_1184、doc_spec_1188 |
| doc_spec_1187（技能） | doc_spec_1186、doc_spec_1188 | doc_spec_1182、doc_spec_1184、doc_spec_1186 |
| doc_spec_1188（劇情演出） | doc_spec_1185、doc_spec_1186、doc_spec_1187 | doc_spec_1182、doc_spec_1185、doc_spec_1186 |
| doc_spec_1248（人員占用，第 7 個共用框架） | doc_spec_1181、doc_spec_1180、doc_spec_1179、doc_spec_1182 | doc_spec_1182 |
| doc_spec_1247（貨幣與資源總規格） | doc_spec_1181、doc_spec_1184、doc_spec_1183、doc_spec_1186、doc_spec_0404、doc_spec_0033 | doc_spec_1182、doc_spec_1184 |

#### 各框架 ↔ 依賴它的既有規格（框架 → 既有規格）

| 框架 | 既有規格（將降為包裝差異設定，細節見各框架書「現有程式盤點與遷移」章） |
|---|---|
| doc_spec_1183（商店） | doc_spec_0420（百寶閣）、doc_spec_0628（玉璧定價）、doc_spec_0407（精元定價）、doc_spec_0410（加速卡定價）、doc_spec_0463／0466（天命商店）、doc_spec_0635（太守府商業化）、doc_spec_0634（官職俸祿）、doc_spec_0629（背包擴容）、doc_spec_0644（天命重置卷）、doc_spec_0042（轉蛋扣款）、doc_spec_1181（家業商店） |
| doc_spec_1184（庫存） | doc_spec_0421（InventoryService）、doc_spec_0438（DisplayBucket）、doc_spec_0412（ItemDef）、doc_spec_0413（五大分類）、doc_spec_0414（使用效果引擎）、doc_spec_0417（限時過期）、doc_spec_0431（主城倉庫）、doc_spec_0017（武將背包）、doc_spec_0423（六槽裝備）、doc_spec_0427（退役回庫）、doc_spec_0432（鎖定分解）、doc_spec_0433（寶物圖鑑）、doc_spec_0036（道具系統）、doc_spec_0631（英靈卡虎符庫存）、doc_spec_0439（伺服端裝備記錄表）、doc_spec_1181（家業庫房／公庫）、doc_spec_1180（歷練寶物道具） |
| doc_spec_1185（任務） | doc_spec_1178（大廳任務完整循環）、doc_spec_0453（雙牆任務板）、doc_spec_0454（情報度與 AI 委任）、doc_spec_0668（任務適合度）、doc_spec_0500（領地治理任務）、doc_spec_0415（極限任務）、doc_spec_0627（季度通行證）、doc_spec_0582（戰鬥里程碑成就）、doc_spec_0478（世代成就）、doc_spec_1179（學府）、doc_spec_1180（歷練格子事件）、doc_spec_1181（家業） |
| doc_spec_1186（獎勵） | doc_spec_0042（轉蛋系統）、doc_spec_0462（抽取引擎）、doc_spec_0463（雙重保底）、doc_spec_0467（同名轉換）、doc_spec_0645（紅顏天香池）、doc_spec_0471（開場宿命轉蛋）、doc_spec_0603（戰場戰利品）、doc_spec_0429（俘虜搜繳）、doc_spec_0415（極限任務掉落）、doc_spec_0478（傳承獎）、doc_spec_0481（日報獎勵結算）、doc_spec_1180（寶路、擲骰）、doc_spec_1181（家業季產出） |
| doc_spec_1187（技能） | doc_spec_0038（戰法系統）、doc_spec_0614（四類技能原型）、doc_spec_0368（場景戰法）、doc_spec_0365（虎符戰法）、doc_spec_0318（教官被動）、doc_spec_0558（戰法學習 TP）、doc_spec_0344（戰法 TP 消耗）、doc_spec_0360（天賦自動施放）、doc_spec_0367（AI 選技）、doc_spec_0569（好友教官借用）、doc_spec_1179（學府戰法習得）、doc_spec_1180（職業屬性專長）、doc_spec_1181（家業專長家風） |
| doc_spec_1188（劇情演出） | doc_spec_0031（新手開場）、doc_spec_0470（開場引導流程）、doc_spec_0471（開場宿命轉蛋）、doc_spec_0618（開場資料契約）、doc_spec_0176（NPC 人性化）、doc_spec_0480／0481（日報）、doc_spec_1171（季報市井奇遇）、doc_spec_0584（傭兵羈絆）、doc_spec_0678（五格命運故事帶）、doc_spec_1179（學府打斷彈窗）、doc_spec_1180（生日事件、抓周）、doc_other_2703（大招分鏡規範） |

#### 共通網路協定層 ↔ 既有伺服器規格（總綱第 5 章；各系統規格書第 11 章）

| 既有伺服器文件 | doc_id | 對應的新規格 |
|---|---|---|
| 同步 API 規格書（/sync/delta、/sync/full） | doc_tech_0010 | doc_spec_1182 5.7；各書第 11 章 |
| 同步 API 契約型別與錯誤碼 E001～E099 | doc_spec_0655 | doc_spec_1182 5.3（E1xx～E7xx 分段，需回寫該文件） |
| Data Schema（本機與 Server） | doc_tech_0013 | 各框架 schema 草案（第 3 章） |
| 伺服端存檔快照與靜態配置同步 | doc_spec_0334 | `save.load`；doc_spec_1182 5.7 |
| 伺服端裝備記錄表與客端同步協議 | doc_spec_0439 | doc_spec_1184 第 11 章 |
| 伺服端數值配表熱更新下發 | doc_spec_0662 | 獎池、貨架、任務定義以配表下發（doc_spec_1182 5.12） |
| 抽卡伺服端同步記錄與離線防回撥 | doc_spec_0469 | doc_spec_1186 第 11 章；doc_spec_1182 5.11 |
| 轉蛋卡池依付款方式拆分（GCH-15，PROG-2-12529） | doc_spec_1658（分片索引，正文 doc_spec_1659～1661） | doc_spec_1186 第 12 章；doc_spec_0462；doc_spec_0469；doc_spec_1654（伺服器重演）；PR #5051 已實作 |
| 同步限流 429／5MB 413 | doc_spec_0656 | doc_spec_1182 5.3、5.11 |
| HTTPS 強制與 PII 遮蔽 | doc_spec_0683 | doc_spec_1182 5.11 |
| 官職權限快照 API | doc_spec_0591 | 權限檢查範例 |
| SYNC-06 補丁白名單（server/schema/sync06-patch-whitelist.ts） | 見 PROG-2-1396 | doc_spec_1182 5.7（clientOwned／critical 拆分） |

### 雲端伺服器架構（SRV，PROG-2-11639、PROG-2-11660、PROG-2-11679、PROG-2-12010）

> 總綱 doc_spec_1608（Cloudflare Workers ＋ 每位玩家一個 Durable Object ＋ D1）；分規格 doc_spec_1609～1621（SRV-01～SRV-13）。母規格為 doc_spec_1182 第 5 章，本組規格是第 5 章「網路 adapter」那一端的落地。錯誤碼 E700～E799 已於 2026-12-12 定案，登記在 doc_spec_1182 5.3 表與 doc_spec_0655（PROG-2-11694）。

| doc_id | 規格書 | 說明 |
|---|---|---|
| doc_spec_1608 | 雲端伺服器架構總綱規格書.md | SRV-00：元件與部署、A／B／C 資料分級（掛在 5.7 clientOwned／critical）、擴充 5.8 的 hybrid、JWT 帳號、原生本機存檔、成本路線、實作順序、M1／M2／M3 三個里程碑、重演 CPU 與免費額度降級、退出路線、待決題 Q-SRV-01～04、諸侯策略包方向 |
| doc_spec_1609 | 命令上傳與伺服器重演同步協定規格書.md | SRV-01：持久化 outbox 與遙測佇列分離、CommandRecord（seedRef、configVer、contentVer）、批次裁決、baseRev 衝突、種子批次、伺服器時間夾制、內容下行、/sync 端點遷移、ruleVer、三種裁決深度（記錄／上限／抽樣重演）、先記錄後強制、部分拒絕不連鎖、A 級獨立 aRev、種子依序消耗、E700～E719 |
| doc_spec_1610 | 伺服器權威防作弊與收據驗證規格書.md | SRV-02：現有原型三個缺口修法、A 級權威、每小時上限與異常紀錄、Google／Apple／綠界收據與退款、購買帳本、跨庫兩段式發貨與補發、電子發票與退款、付費前綁定、額度用完降級、E720～E749 |
| doc_spec_1611 | 戰鬥決定性重演與雙排行榜規格書.md | SRV-03：三處 Math.random 退路、戰鬥純函式化、重演雜湊契約測試、單機諸侯武將風雲與全球排行榜、對手快照池、整數與定點數、禁用函式自動檢查、穩定排序、V8／JSC 雙引擎一致、全球榜先合理性檢查＋抽樣重演、E750～E769 |
| doc_spec_1612 | NPC台詞中台全球快取鍵與配額規格書.md | SRV-04：快取鍵＝所有變因、情境宣告變因、封閉記憶標籤、插槽、Worker 配額與全域預算、審核入庫、線上生成預設關閉與開啟條件、每情境鍵數上限、Render 休眠逾時、E770～E789；npc-brain 端另開卡 |
| doc_spec_1613 | 雲端伺服器待決題建議方案.md | SRV-05：Q-SRV-01 Web 離線優先兩步走、Q-SRV-03 E7xx 加 E790～E799、Q-SRV-04 四項衝突收斂、Q-SRV-20 綠界遊戲點數詢問清單；Q-SRV-04 已於 12/11、Q-SRV-01 與 03 已於 12/12 確認並回寫；Q-SRV-20 由使用者書面詢問綠界 |
| doc_spec_1614 | 伺服器API端點與命令封包規格書.md | SRV-06：共用規則與 HTTP 狀態對照、端點清單、命令 A／B／C 分級、shared/api/ServerProtocol.ts 型別、DO 內部 RPC、E790～E799、契約測試 |
| doc_spec_1615 | 伺服器資料表結構規格書.md | SRV-07：PlayerAuthority SQLite 表、D1 表、KV 鍵、R2 路徑、客戶端欄位對照 |
| doc_spec_1616 | 伺服器部署環境與免費額度成本路線規格書.md | SRV-08：三個環境、wrangler.toml 大綱、祕密清單、GitHub Actions、監控、成本階段（含 Render 現況）、首次設定由使用者本人做的步驟、免費額度一覽、重演 CPU 實測（PROG-2-11930） |
| doc_spec_1617 | 伺服器程式模組拆分與開發任務規格書.md | SRV-09：server-cf 與 core/api/remote 目錄、引用守門 check-server-imports、流程、開發卡 PROG-2-11661～11677 與依賴、里程碑欄、共用程式耦合控制、Express 原型下線 |
| doc_spec_1618 | 雲端伺服器抗轟炸與連續請求防護規格書.md | SRV-10：WAF／Rate Limiting binding／PlayerAuthority 三層防線、請求等級與建議初值、伺服器指定冷卻（notBefore 冷卻鎖、指數加長、伺服器亂數錯開）、金流冪等與一人一筆、回呼驗簽先行、LLM 同鍵只生成一次與全域併發、斷路器、沿用 E008 不新增碼 |
| doc_spec_1619 | 伺服器災難復原與營運監控規格書.md | SRV-11：由帳本重建餘額、D1 Time Travel 與 DO 書籤回溯、R2 冷備份、還原演練、告警、DO 延遲遷移、灰度與回退、事故手冊、退出路線 |
| doc_spec_1620 | 伺服器隱私與帳號刪除規格書.md | SRV-12：個人資料清單、保存期限、App 內刪除帳號（7 天冷靜期、Apple token 撤銷）、資料匯出、存取控制、E796／E797 |
| doc_spec_1621 | 伺服器測試規格書.md | SRV-13：測試層級與環境、TC-SRV 各區案例、每張開發卡必過測試、測試替身 |
| doc_spec_1654 | 伺服器B級存檔與重演規格書.md | SRV-14（PROG-2-12344；分片索引，正文在 `-shards/` 的 doc_spec_1655～1657）：伺服器持有 B 級分片（DO b_state 表、owned／mirror 擁有權）、搬家與檢查點同步、下行 delta、有狀態重演器、B 級命令總表、必定重演清單、決定性條件、CPU 預算與分段、E711～E716 提案、TC-SRV-BSAVE |

| 規格書 | 被依賴（下游） | 依賴（上游） |
|---|---|---|
| doc_spec_1608 | doc_spec_1609～doc_spec_1621 | doc_spec_1182、doc_tech_0010、doc_spec_1247、doc_spec_1287 |
| doc_spec_1609 | doc_spec_1610、doc_spec_1611、doc_spec_1612 | doc_spec_1608、doc_spec_1182、doc_tech_0010、doc_spec_0662、doc_spec_0469 |
| doc_spec_1610 | doc_spec_1611 | doc_spec_1608、doc_spec_1609、doc_spec_1182、doc_spec_0469、doc_spec_0683 |
| doc_spec_1611 | — | doc_spec_1608、doc_spec_1609、doc_spec_1610、doc_spec_1287、doc_spec_0512 |
| doc_spec_1612 | — | doc_spec_1608、doc_spec_1609 |
| doc_spec_1613 | — | doc_spec_1608、doc_spec_1609、doc_spec_1610、doc_spec_0655、doc_spec_0469、doc_spec_0512、doc_spec_0491 |
| doc_spec_1614 | doc_spec_1615、doc_spec_1617 | doc_spec_1608、doc_spec_1609、doc_spec_1610、doc_spec_1611、doc_spec_1612、doc_spec_1613 |
| doc_spec_1615 | doc_spec_1617 | doc_spec_1608、doc_spec_1609、doc_spec_1610、doc_spec_1611、doc_spec_1612、doc_spec_1614 |
| doc_spec_1616 | doc_spec_1617 | doc_spec_1608、doc_spec_1614、doc_spec_1615 |
| doc_spec_1617 | — | doc_spec_1608～doc_spec_1616 |
| doc_spec_1618 | doc_spec_1617 | doc_spec_1608、doc_spec_1610、doc_spec_1612、doc_spec_1614、doc_spec_0656、doc_spec_1182 |
| doc_spec_1619 | doc_spec_1620、doc_spec_1621 | doc_spec_1608、doc_spec_1615、doc_spec_1616 |
| doc_spec_1620 | doc_spec_1621 | doc_spec_1608、doc_spec_1615、doc_spec_0683 |
| doc_spec_1621 | — | doc_spec_1608～doc_spec_1620 |
| doc_spec_1654 | — | doc_spec_1608、doc_spec_1609、doc_spec_1610、doc_spec_1615、doc_spec_1616、doc_spec_1621 |

> 已回寫（Q-SRV-04，12/11，PROG-2-11679）：doc_tech_0010 雜湊不符改 E011（E005 維持 SCHEMA_TOO_OLD）、doc_spec_0469 GCH-14 限本機抽、doc_spec_0007／doc_spec_0512 名將挑戰賽三階段路線、doc_spec_0020 出兵門檻 0.75（暫定）與 14 國。

### 首子與開場流程（PROG-2-9212）

| doc_id | 規格書 | 說明 |
|---|---|---|
| doc_spec_1233 | 首子誕生與少年名將開場流程規格書.md | 開場總順序、少年名將三選一、首子與貂蟬結緣關係、取名、出生禮、周歲抓周、存檔與 API（上游：doc_spec_1180、1172、0470、0031、0618、1182；已回寫註記：0031、0470、0618、0003、1180 shard-b） |

> 「依 11/20 裁決修訂」清掃（PROG-2-9212）：doc_spec_1168、0308、1130、1172、0182、0580、0033、0260、1181（shard-e／i）。

### 家族、子嗣、配偶、教官與學府（PROG-2-9224，依 11/21 裁決）

| doc_id | 規格書 | 說明 |
|---|---|---|
| doc_spec_1241 | 家族子嗣與血統總規格書.md | 總綱：配偶三來源與上場、待產哺乳 OCC、子嗣、繼承與家門奇才、主角不死、分家外嫁、義子、家臣子嗣、共用框架對應、JSON、實作卡切分（上游：doc_spec_1233、1180、1179、1181、1182；分規格：0268、0530、0531、0580、0011、0181~0185、0446、0532） |
| doc_spec_1338 | 家族子嗣與血統總規格書-shards/shard-d.md（第 16 章） | 11/26 修訂：姻緣單一流程（相親 → 提親 → 成婚 → 結緣）：單一狀態機與守門矩陣、結緣母方須為配偶、提親成功率公式、媒人加權、第 1 年第 3 季紅娘 80% 保底、吃醋事件、存檔遷移、courtship-config.json、姻緣面板錨點、i18n 鍵、驗收 TC-MAR-01～14（上游：doc_spec_1241、0268、0530、0531；實作卡 PROG-2-10099） |
| doc_spec_1495 | 家族傳承雙層規格書.md（書名：家族傳承規格書） | 11/29 整合修訂：廢除親生遺傳、只留傳承；尚未傳承、傳承儀式一生一次、兩位傳承師、因子模型與祖代、師門（拜師門不改姓、門風命名）、夫妻加成與家傳奧義、孤兒事件與領養、命紋靈獸三段覺醒與共鳴神階、學府爆發方針可切換、傳承關係圖、第一年算例、lineage-config.json、傳承深度（金杯銀杯、流派、同源強化、相性表、隔代覺醒）、舊檔遷移、i18n、TC-LIN-01～34（上游：doc_spec_1241、1338、0446、1248、1280、0640；併讀：doc_spec_1509） |
| doc_spec_1179（第 13、14 章） | 學府修業畫面與接線設計.md | 學府新版規則（人源只收自家子嗣、入學加分、修業變化、失敗與結業影響）、教官就是武將（教官卡退場）；shard-h、shard-i |

### 學府支援卡與教官池（PROG-2-9230，11/21 下午裁決，恢復並改寫教官卡）

| doc_id | 規格書 | 說明 |
|---|---|---|
| doc_spec_1264 | 學府支援卡與教官池規格書.md | 連線卡（支援卡）：三類同池、等級＋傳承、效果欄、到場與促膝論道、57 段連續事件、點撥、師門牌組與師承組合、風格加權、四池轉蛋與 `POOL_SUPPORT`、共用框架對應、實作卡 SUP-1～15；shard-a～h（doc_spec_1265～1272，e～g 為 25 張卡附錄） |
| doc_spec_1595 | 學府培育機制拆解_賽馬娘對照.md | 賽馬娘機制拆解與三國化提案、PM 12/06 裁定；§7 為 12/09 逐 PR 實作狀態表（已合併／草稿待截圖／未做）。12/09 規格同步各規格書的「12/09 更新」小節以此表為進度基準 |
| doc_spec_1570 | 學府培育心情季事件與期中達標規格書.md | §7 12/09 更新：期中門檻 600（第 18 回合，12/12 取代 500）、季事件池 42 筆（12/12 取代 12 件）、彩圈提早（現身率 75%、好感增量 40、冷卻 6 回合）、出遊與療養 |
| doc_spec_1150 | 學府培育畢業評級模型與三份成績單定型規格書.md | 12/09 更新：學府結業評級改用 RatingScore（S≥430／A≥400／B≥250）、結業藍紅綠因子、天賦覺醒寫回 |
| doc_spec_1599 | 學府培育12-09裁定彙整.md | 12/09 下午使用者 8 條裁定彙整與回寫位置（結業因子進傳承池、女神祈禱、彩圈五維、期中不補考、學制、外出相遇、師恩、台詞庫） |
| doc_spec_1133 | 學府精力消耗失敗率分段模型與教官同格協同規格書.md | 12/09 更新：出遊（不算休息）與療養（先算休息）的疲勞判定 |
| doc_spec_1495（§4A.5） | 家族傳承雙層規格書.md | 12/09 更新：家學奧義紀錄與存放（低階、一孩子一筆）、開蒙生效與出生接線純邏輯 |
| doc_spec_1273 | 世界觀與故事總綱規格書.md | （11/27 晚已改寫）新世界觀：正史照常＋異事＋失憶主角＋記憶線＋番外篇，舊「AI 武將覺醒／頭盔／天命之人」作廢；原：「AI 武將覺醒」世界觀：一頁版故事大綱、史境公司與頭盔、不死不老與時間流速說法、三條主線鉤子（公司祕密、AI 越來越像人、天命之人）、各系統說法、14 位核心人設、時事梗規範、10 則文案；與開場信原稿並列待決；shard-a、b（doc_spec_1274～1275） |
| doc_spec_1280 | 武將私塾補習班系統規格書.md | 在世武將下班開私塾（補習班）：開班與學生資格、學費 escrow 與推薦卡、一期 6 堂與教室、專長／戰法／家傳奧義課與幼幼班；友誼分數（−100～100、7 級）＝即時推算 prior＋稀疏偏移量（只存與我方接觸者，AI–AI 不存）；OCC 新增 tutorTeach／tutorLearn 與 yield 讓位規則；與學府、支援卡區隔；JSON 草案、TC、待決 Q-T1～10、實作卡 PS-1～10；shard-a～c（doc_spec_1281～1283） |
| doc_spec_1328 | 騎術系統與馬廄規格書.md（分片索引，正文在 -shards/shard-a、shard-b） | 騎術三級（騎術／精騎／神駒，ridingTier 0~3）、個人與騎兵整隊加成、突騎／回馬槍、將階授馬與學府私塾修習、名駒只走事件任務、馬廄（餵養升級、突破換甲、配種重用血統繼承）、共用框架對應；資料 assets/resources/data/riding-tiers.json（PROG-2-9845） |
| doc_spec_1287 | 史境天下風雲榜與年終頒獎典禮系統規格書.md | 世界級年度五大排行榜（殺敵、治理、紅顏魅力、教官樹人、最佳新人）＋四層可插拔獨立擴充架構（含私塾人氣名師擴充範例）＋純年度歸零重算＋心智與血統白因子連動＋AI 全真實沙盤前置＋每年年末頒獎典禮（雙主持動態傳承、君王 3D 全息投影、大合照快照 DTO 變背景、歷年風雲史冊永久查詢）＋W1a～W3 拆卡；shard-a～c（doc_spec_1284～1286） |
| doc_spec_1288 | 結緣事件文案範例.md | 配合 F3 配偶三來源（結緣好感 7 則、外交聯姻 6 則、媒人說親 7 則）撰寫 20 則輕鬆詼諧口語文案範例（對齊 doc_spec_1273）；供遊戲內 UI 入口使用 |
| doc_spec_1291 | 第一年體驗走查.md | 新玩家第一年「不卡關」體驗走查與修正清單：四季節奏對帳、四大核心痛點（學府前十幾年閒置、銀兩隱形零收入、戰鬥挫折診斷、功能解鎖指引）深度剖析與派工拆卡建議；shard-a～c（doc_spec_1292～1294） |
| doc_spec_1179（14.11） | 學府修業畫面與接線設計.md | 支援卡接線點 |
| doc_spec_1186（12.8） | 獎勵系統Base框架規格書.md | 第四池教官池 |
| doc_spec_1332（14） | 獎勵系統Base框架規格書-shards/shard-d.md | 獲得面板 RewardPresenter：任何人物／物品／貨幣／稱號獲得的統一 UI 出口（acquire-grant、排隊合併、短演出、既有彈窗改接清單；PROG-2-10101） |

> 「依 11/21 裁決修訂」註記（PROG-2-9224）：doc_spec_1179（shard-d／e／f／g）、1233（shard-a／b）、1181（shard-g）、1180（shard-k／n）、0310、0482、0318、0562、0563、0569 及教官卡相關規格（教官系統（支援卡）、教官支援卡四大原型／詞條 Schema、教官訓練格爆發、教官精力欄位、教官靈感戰法六招、名將身後傳承）。

> 「11/26 修訂」註記（PROG-2-10094）：doc_spec_1333～1335 為世界沙盤（doc_spec_0457）領地第 2 年解鎖／教學／放置效果預覽附則；doc_spec_1336～1337 為名將挑戰賽系統（doc_spec_0007）賽季卡培育期準備指引附則；實作卡 PROG-2-10095、10096。
### 虎符族（PROG-2-10091 索引健檢補列，2026-11-26）

| Doc ID | 標題 | 相對路徑 | 摘要說明 |
|---|---|---|---|
| doc_spec_0377 | 戰場部隊部署合法性檢核與三態阻絕提示規格書.md | docs/遊戲規格文件/系統規格書/戰場部隊部署合法性檢核與三態阻絕提示規格書.md | 戰場出陣部署合法性檢核（DEP-03）、阻絕原因列舉與三態阻絕提示 |
| doc_spec_0378 | 戰場糧草即時扣除模型與虎符糧耗矩陣規格書.md | docs/遊戲規格文件/系統規格書/戰場糧草即時扣除模型與虎符糧耗矩陣規格書.md | 戰場部署糧草即時扣除演算法（DEP-04）與虎符品質星級糧耗矩陣 |
| doc_spec_1341 | 戰場軍勢糧草常駐顯示與出牌不足提示規格書.md | docs/遊戲規格文件/系統規格書/戰場軍勢糧草常駐顯示與出牌不足提示規格書.md | 戰場常駐軍勢／糧草資源列、卡片兵糧費用章、不足缺額 Toast 與說明面板（PROG-2-10105；實作 PROG-2-10104） |
| doc_spec_1342 | 內政任務詳情單屏重排與固定底部行動列規格書.md | docs/遊戲規格文件/系統規格書/內政任務詳情單屏重排與固定底部行動列規格書.md | 大廳任務詳情 1920x1080 三欄單屏、固定底部四按鈕、直式單欄保留（PROG-2-10105；實作 PROG-2-10108） |
| doc_spec_1343 | 彈窗武將頭像與台詞規格書.md | docs/遊戲規格文件/系統規格書/彈窗武將頭像與台詞規格書.md | 少年投靠、名士占卜、家族血統樹三彈窗掛武將大頭像與一句 SpeakerVoice 台詞（POP-AVT-01，依賴 doc_spec_0647 祖輩顯靈台詞與台詞性別化） |
| doc_spec_1345 | 每季小報規格書.md | docs/遊戲規格文件/系統規格書/每季小報規格書.md | 換季後彈《本季大事記》搞笑小報：3 行大事（資料檔挑選）＋一位武將 SpeakerVoice 吐槽，只用既有數據（NEWS-01，PROG-2-10150；依賴 doc_spec_1343） |
| doc_spec_0379 | 精銳部隊部署上限與攻城器械保留槽計算規格書.md | docs/遊戲規格文件/系統規格書/精銳部隊部署上限與攻城器械保留槽計算規格書.md | 精銳在場上限（基礎 4 隊、攻城場景 +1）與攻城器械保留槽（DEP-06） |
| doc_spec_0389 | 戰場AI部隊部署節奏與相剋車道挑選決策規格書.md | docs/遊戲規格文件/系統規格書/戰場AI部隊部署節奏與相剋車道挑選決策規格書.md | 敵方與委任 AI 部署數量、節奏與相剋車道挑選決策管線（AIS-05） |
| doc_spec_0441 | 英靈卡唯一性原則與輪迴覆蓋演算法規格書.md | docs/遊戲規格文件/系統規格書/英靈卡唯一性原則與輪迴覆蓋演算法規格書.md | 英靈卡單一實體原則（D-2）與輪迴再死亡屬性覆蓋合併演算法（SPI-02） |
| doc_spec_0443 | 武將命鏡與虎符雙卡同裝共存契約規格書.md | docs/遊戲規格文件/系統規格書/武將命鏡與虎符雙卡同裝共存契約規格書.md | 武將同時裝配英靈卡（命頁）與虎符卡（兵頁）的雙卡槽位獨立與正交加成契約 |
| doc_spec_0444 | 英靈卡三階光效共鳴模型與家族封頂數值規格書.md | docs/遊戲規格文件/系統規格書/英靈卡三階光效共鳴模型與家族封頂數值規格書.md | 英靈卡三階共鳴（SELF／FAMILY／ECHO）判定、屬性增幅與世家等級封頂（SPI-05） |
| doc_spec_0450 | 英靈卡祖靈傳道受業與專屬奧義繼承權限規格書.md | docs/遊戲規格文件/系統規格書/英靈卡祖靈傳道受業與專屬奧義繼承權限規格書.md | 祖靈傳道儀軌解鎖、受業資質檢核與專屬戰法奧義繼承流程 |
| doc_spec_0570 | 名將身後傳承英靈虎符雙卡結算與退役轉教官規格書.md | docs/遊戲規格文件/系統規格書/名將身後傳承英靈虎符雙卡結算與退役轉教官規格書.md | 武將身故的英靈與虎符雙卡結算、年滿 65 歲退役轉教官（依 11/21 裁決修訂） |
| doc_spec_0596 | 兵種虎符資料模型與戰績傳承品質評分映射規格書.md | docs/遊戲規格文件/系統規格書/兵種虎符資料模型與戰績傳承品質評分映射規格書.md | 兵種虎符資料模型（ITigerTally）、持有集合與戰績傳承品質評分映射（TRP-05／06） |
| doc_spec_0707 | 戰場動態氣候雨雪風霧效果狀態機與兵種攻防修正規格書.md | docs/遊戲規格文件/系統規格書/戰場動態氣候雨雪風霧效果狀態機與兵種攻防修正規格書.md | 戰場動態氣候狀態機、州郡氣候機率與兵種環境攻防修正（BATTLE-WEATHER-01） |
| doc_spec_0717 | 傳奇特種兵種虎豹騎陷陣營白馬義從專屬戰陣被動與招募條件規格書.md | docs/遊戲規格文件/系統規格書/傳奇特種兵種虎豹騎陷陣營白馬義從專屬戰陣被動與招募條件規格書.md | 三國傳奇特種兵種資料結構、專屬戰陣被動光環與戰略解鎖門檻（BATTLE-ELITE-UNIT01） |
| doc_ui_0090 | 英靈虎符與特種軍隊視覺契約補遺 2026-04-04 | docs/遊戲規格文件/系統規格書/英靈虎符與特種軍隊視覺契約補遺_2026-04-04.md | 英靈虎符與特種軍隊視覺契約補遺（對應 UI-2-0064） |
| doc_spec_1344 | 武將介紹古文白話吐槽規格書.md | docs/遊戲規格文件/系統規格書/武將介紹古文白話吐槽規格書.md | 人物小傳古文後接一句白話吐槽（GEN-QUIP-01）：historicalQuip 欄位、ui.general.quip.<id> 鍵、古文下方小字異色顯示 |
| doc_spec_1347 | 新手第一年樂趣四功能規格書.md | docs/遊戲規格文件/系統規格書/新手第一年樂趣四功能規格書.md | 幼兒親子互動、滿月酒小劇場、勝仗搭話、首次招募自我介紹小劇場（FUN-01～04，PROG-2-10172；古今口吻 ToneLock、共用台詞／獎勵／劇情演出框架） |
| doc_spec_1348 | 武將說溜嘴破綻語與言論圖鑑系統規格書.md | docs/遊戲規格文件/系統規格書/武將說溜嘴破綻語與言論圖鑑系統規格書.md | 說溜嘴（約每200句1句現代話）、史境回報複製貼上／長按收藏、言論圖鑑與靈魂階段0~5、回話時機與試探、史境客服修補、傳染羈絆破綻、冬夜夢話、防作弊與一年收集節奏（SLIP-01，PROG-2-10179；取代 doc_spec_1347 第1.2節古今口吻） |
| doc_spec_1350 | 神秘圖鑑總規格書.md | docs/遊戲規格文件/系統規格書/神秘圖鑑總規格書.md | 每位武將神秘圖鑑（言論、勘誤、夢簿、怪籤、戰場殘影、童言）、主角記憶碎片60片6章、近現代道具（誤用、配對、耐用、黃月英修理仿製、成組合成碎片、高級零件與智者交換）、現代科技風UI碎片（接大廳主題機制）、拼高級道具／UI 解謎題庫、集體覺醒與五副舞台（MYS-01，PROG-2-10184） |
| doc_spec_1351 | 開局出身選擇規格書.md | docs/遊戲規格文件/系統規格書/開局出身選擇規格書.md | 士族子弟／遊俠／商人／醫者起始資源、偽裝難度係數、第一年專屬事件各2個、預留2個（ORG-01，PROG-2-10184） |
| doc_spec_1352 | 失憶開場流程規格書.md | docs/遊戲規格文件/系統規格書/失憶開場流程規格書.md | 主線開場改失憶醒來：老驛卒、第一句古語、內心OS心聲框、開場信包裝、六名將與轉蛋與首戰包裝（AMN-01，PROG-2-10184） |
| doc_spec_1353 | 番外篇真相版開場規格書.md | docs/遊戲規格文件/系統規格書/番外篇真相版開場規格書.md | 方案B（PR #2721）搬到番外篇：記憶章4解鎖條件、重用彈幕層與信文、不合併#2721的取檔指引（EXT-01，PROG-2-10184） |
| doc_spec_1354 | Q版動作系統與動畫管理器規格書.md | docs/遊戲規格文件/系統規格書/Q版動作系統與動畫管理器規格書.md | 動畫管理器（共用底層）、走路／跳／待機片段、Q 頭單挑碰撞、武器掛點、跳字血條、手機預算與 LOD 降級（QACT-01，PROG-2-10188） |
| doc_spec_1355 | Q版表情系統規格書.md | docs/遊戲規格文件/系統規格書/Q版表情系統規格書.md | 眼 8 種嘴 6 種紅暈、共用部件圖集＋武將臉部錨點 JSON、心情變色、三方案比較（空臉疊加／shader／全套）與成本（QFACE-01，PROG-2-10188） |
| doc_spec_1356 | Q版生活系統規格書.md | docs/遊戲規格文件/系統規格書/Q版生活系統規格書.md | 喜好模型與 8 因素、7 時段作息、72 場景目錄＋框架對應、50 種動態符號、搭話送禮邀約單挑搶物品偷聽、稀有舉止、抓起放下（QLIFE-01，PROG-2-10188；6.8 為 PROG-2-10278）、抓起放下延伸玩法 6.9（宿敵大吵／拼酒／摸頭／媒人／對練／放進私塾／抓小偷，PROG-2-10278，接私塾 doc_spec_1280、獎勵 RWD、姻緣流程） |
| doc_spec_1357 | Q版社會總規格書.md | docs/遊戲規格文件/系統規格書/Q版社會總規格書.md | Q 版社會四層結構、人事情報 Lv0～5、場景切換 UI、市井大街一版範圍與驗收、首訪任務（家臣帶路＋找 3 位家臣＋解鎖送禮，9.5.1，PROG-2-10229）、給 Codex 美術需求、框架評估、裁決紀錄（QSOC-01，PROG-2-10188） |
| doc_spec_1358 | 羈絆戰場效果整併方案規格書.md | docs/遊戲規格文件/系統規格書/羈絆戰場效果整併方案規格書.md | 結義光環／相鄰合攻／生死相隨整併：四種關係等級、四種效果、同名取大不累加、七題開放問題；上游 doc_spec_0323、doc_spec_0576、名酒結義規格 |
| doc_spec_1362 | Q版街上偶遇他國武將聊天切磋招攬規格書.md | docs/遊戲規格文件/系統規格書/Q版街上偶遇他國武將聊天切磋招攬規格書.md | 市井大街他國武將遊歷出現機率與每季上限、名單（AI 間友誼與大勢）、聊天切磋招攬、招攬條件與成功率、情報 Lv 與每季 6 次額度、Q 頭泡泡演出、性別參數台詞、JSON schema 與 i18n（QENC-01，PROG-2-10264）|
| doc_spec_1363 | Q版武將作息表與喜好查看規格書.md | docs/遊戲規格文件/系統規格書/Q版武將作息表與喜好查看規格書.md | 作息卡：7 時段時間軸、慣例與預測、喜好與已知喜好、情報 Lv0～5 可見矩陣、家臣永遠可見、橫直式 UI 草圖、JSON schema 與 i18n（QSCHED-01，PROG-2-10264）|
| doc_spec_1498 | 命紋靈獸與生命共鳴神階規格書.md | 命紋靈獸三段覺醒＋生命共鳴率（跨輪迴 0～100%）、共鳴率來源白名單（抽卡類終極覺醒 +20%、招降類 +10%、每世一次判定）、靈獸輪換、靈獸圖鑑（COL）→神階神獸與絕招分支（純粹／萬象／均衡，趙雲與孫尚香算例）、里程碑 20/40/60/80、神階暫定數值（待戰場專家確認）、前世記憶碎片（趙雲 5 段）、資料 JSON、存檔欄位、命・傳承頁 UI、幻影戰場本體（激發條件與爆發效果）、學府三年傳承爆發與重擲（併入 1495）、TC-SPR、待決表（上游：doc_spec_1495、0670、0042、1186、1352；PROG-2-10307） |
| doc_spec_1514 | Q版閒置武將季初提案規格書.md | docs/遊戲規格文件/系統規格書/Q版閒置武將季初提案規格書.md | 閒置武將每季舉手提案（練技能、約同好、拜訪、休養）：挑人加權與種子、大廳泡泡「准了／下次吧」、人員占用 idleProposal、季末結算、TC-IDLE-01～07（PROG-2-10347） |
| doc_spec_1499 | Q版生活技能與生活白因子同好相性規格書.md | docs/遊戲規格文件/系統規格書/Q版生活技能與生活白因子同好相性規格書.md | 六項生活技能（鍛造、釀酒烹飪、垂釣、弈棋書畫、岐黃採藥、音律茶道）對應 2.5D 場景、練習經驗與升等、20 位名將起始喜好、生活白因子（Lv4 進池、Lv5 ×1.25、每師最多 1）、同好相性 +0.06（不疊加、受 compatCap）、同道中人泡泡、UI、第一年算例、台詞、TC-LIFE（QLIFE-03，PROG-2-10319；上游：doc_spec_1495、1496、1356、0640）|
| doc_spec_1519 | Q版生活技能深化與配方作品風雲榜規格書.md | docs/遊戲規格文件/系統規格書/Q版生活技能深化與配方作品風雲榜規格書.md | 技能資料架構（8 分類、10 標籤、第二批 14 項候選）、配方發現（剪影＋提示、試錯、首發記名）、作品隨機詞條與命名刻名、傳家寶接點、技能塑造個性與怪癖、`lifeSkills` 台詞 payload、半成品接力、市井風雲榜與年末說書場、TC-LW（QLIFE-05，PROG-2-10353；分片 1520～1522；上游：doc_spec_1499、1496、1356、1495）|
| doc_spec_1535 | 武將街頭讚嘆台詞規格書.md | docs/遊戲規格文件/系統規格書/武將街頭讚嘆台詞規格書.md | 街頭讚嘆台詞：作品詞條或 Lv3+ 技能觸發、全域 10 分鐘／同武將 30 分鐘冷卻、不連講、每季 3 次、5 技能×4 個性×2 性別台詞（PROG-2-10373；上游：doc_spec_1499、1519、doc_spec_0640）|
| doc_spec_1542 | 異聞拼圖規格書.md | docs/遊戲規格文件/系統規格書/異聞拼圖規格書.md | 撿異聞→3 選 1 猜謎（15 秒、零資源損失）、五類異聞、異聞線索與三類紅利、累計猜對里程碑 5／15／30；資料草案 資料草案/anecdote-puzzle-config.draft.json（上游：doc_spec_1356、1184、1186、1509、1519）|
| doc_spec_1543 | 師門切磋與拜帖規格書.md | docs/遊戲規格文件/系統規格書/師門切磋與拜帖規格書.md | 師門聚會、切磋帖／雅集帖、師門信物彩頭（押金全退、贏+2 輸+1）、每季次數與同對冷卻、信物換師門積分；依賴 Antigravity 師門模型 PROG-2-10370；資料草案 資料草案/lineage-spar-config.draft.json（上游：doc_spec_1495、1509、1184、1186、1248）|
| doc_spec_1498 | 命紋靈獸與生命共鳴神階規格書.md | **已併入 doc_spec_1495**（第 13、13A、6A 章），本檔只留一行指向（PROG-2-10313） |
| doc_spec_1500 | 學府怪答案與童言圖鑑規格書.md | 世界觀 #14 童言圖鑑 × 學府三年傳承爆發：考核節點（第 6／12／18／24／30 回合，沿用 1127／1495 的回合制）擲骰出怪考卷、學府考卷二選一、童言圖鑑（COL collection.childWhimsy，15 題）、靈光乍現與爆發加成總上限、畢業白因子「異想」、家族密談、academy-whimsy-config.json、TC-WHM-01～06（上游：doc_spec_1495 6A、1127、1182；PROG-2-10325） |
| doc_spec_1496 | Q版生活精力與抓起放下反應規格書.md | docs/遊戲規格文件/系統規格書/Q版生活精力與抓起放下反應規格書.md | 生活精力每時段消耗恢復、疲勞影響挑場景、抓起放下建築反應判定（QLIFE-02，PROG-2-10301；補 QLIFE-01 6.8.2）、一季一輪缺口盤點、待問題目|
| doc_spec_1506 | 待產期家庭小事件規格書.md | docs/遊戲規格文件/系統規格書/待產期家庭小事件規格書.md | 待產 2 季每季 1 次家庭小劇場、題庫 8 則二選一無失敗、夫妻好感／小名權重／孤兒友誼三種小回報、走成長事件彈窗與獎勵框架（FUN-05，PROG-2-10327） |
| doc_spec_1509 | 育嬰到傳承加分小彩頭規格書.md | docs/遊戲規格文件/系統規格書/育嬰到傳承加分小彩頭規格書.md | 滿月抓周親友見面禮＋同夢彩蛋、酒館拚酒小彩頭、師門名牌顯示、竹簡逐條點亮演出、說書場接點（PROG-2-10354） |
| doc_spec_1508 | 阿米敗戰小教學規格書.md | docs/遊戲規格文件/系統規格書/阿米敗戰小教學規格書.md | 首敗時新手引導官阿米指出一個主要輸因（兵種相剋／等級差／五路布陣）並附一次免費重打：觸發（只限首敗）、判定優先序與門檻、台詞資料表（含性別參數預留）、免費重打規則、結算窗 UI、存檔欄位 amiTutor、i18n ui.guide.name（PROG-2-10322）|
| doc_spec_1510 | Q版生活作息與情報找人規格書.md | docs/遊戲規格文件/系統規格書/Q版生活作息與情報找人規格書-shards/shard-a.md | 武將晨午晚夜作息表（8 種作息型＋名將覆寫＋季節節慶疊層＋占用優先）、茶館酒館打聽線索（慣例／實況、準確度公式、口碑、熟客額度）、找到後互動（不扣 6 次的打聽、送禮置頂標星、結緣私塾）、只存接觸過的武將、兩條並行線接點、TC-01～08（QLIFE-04，PROG-2-10348）|
| doc_spec_1534 | Q版武將主動求助事件規格書.md | docs/遊戲規格文件/系統規格書/Q版武將主動求助事件規格書.md | 武將主動求助事件（HELP-01）：首年前兩季保底每季 1～2 件、十一種白話煩惱、解法連生活技能／拜訪／轉蛋／戰鬥／銀兩、失敗不懲罰、台詞性別參數、任務＋劇情＋獎勵共用框架、台詞系統 helpRequest 擴充欄位、一年不卡關算例、TC-HELP-01～06（PROG-2-10368） |
| doc_spec_1607 | 學府女神祈禱年度過渡爆發規格書.md | 女神祈禱：每年都演含結業年、先祈禱再評級、壓縮 450 以上 ×0.8／400 以上 ×0.9（12/09 裁定，#3716）、整年累計 yearTrainByStat／yearRingByStat；九格演出與存檔接線未做 |

### 生活技能專屬玩法（PROG-2-12013，2026-12-12）

| Doc ID | 標題 | 相對路徑 | 摘要說明 |
|---|---|---|---|
| doc_spec_1634 | 生活技能專屬玩法企劃表.md | docs/遊戲規格文件/系統規格書/生活技能專屬玩法企劃表.md | 52 項技能各一套專屬玩法：框架、6 組企劃表（玩法名稱、核心操作、專屬變化、成功條件、需要的圖案） |
| doc_spec_1635 | 生活技能專屬玩法缺圖清單.md | docs/遊戲規格文件/系統規格書/生活技能專屬玩法缺圖清單.md | 專屬玩法缺的正式圖案清單，派美術用 |

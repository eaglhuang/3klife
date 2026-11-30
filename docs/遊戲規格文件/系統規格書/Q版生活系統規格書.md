# Q版生活系統規格書（分片索引）

> **⚠️ 已拆分為 5 個分片，本檔為索引入口。**
> Token 節流目的：避免整份讀入超過 6000 tokens。請**按需**讀對應分片。

## 分片索引

| 分片 | 路徑 | 大小 |
|------|------|------|
| 0–3 結論、名詞、喜好、作息 | `docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards/shard-a.md` | 262 行 / ~11 KB |
| 4 場景目錄 | `docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards/shard-b.md` | 127 行 / ~7 KB |
| 5 生活動態符號 | `docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards/shard-c.md` | 173 行 / ~8 KB |
| 6 主角互動 | `docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards/shard-e.md` | 547 行 / ~31 KB |
| 7–10 框架、資料檔、驗收、待辦 | `docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards/shard-d.md` | 57 行 / ~3 KB |

## 使用說明

- 先讀 `docs/keep.summary.md`（必讀，33 行）
- 依工作內容選對應分片讀取
- 搜尋特定內容：`grep_search` 搜尋 `docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards/` 目錄
- 修改分片後重建索引：
  ```
  node tools_node/shard-manager.js rebuild-index docs/遊戲規格文件/系統規格書/Q版生活系統規格書-shards
  ```
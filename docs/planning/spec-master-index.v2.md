# 3KLife 規格文件總索引 v2（輕量分片入口｜規格總編）

- **主編**：Antigravity（規格總編）｜**日期**：2027-01-01
- **管理規範**：沿用 `docs/遊戲規格文件/` 6 大分類（`系統規格書/`、`美術/`、`文案/`、`企劃走查/`、`資料草案/`、`設計參考/`）與 `doc-shard-manager` 單檔 **≤ 6 KB** 分片原則；併入主線時再統一由 `tools_node/assign-doc-id.js` 配發 `doc_id`。
- **涵蓋統計**：`origin/planning/antigravity` 全量 **110／110** 檔（**0 遺漏**），其中 **30** 檔明確標記 **(已過時)** 並指向最新版；另收錄主線／側邊已過時舊版對照。

## 按主題快速查找（每個分片皆 < 6 KB）

| 分片 | 主題 | 檔數 | 已過時 | 大小 |
|---|---|---:|---:|---:|
| [shard-01-battle-and-tactics.md](spec-master-index-shards/shard-01-battle-and-tactics.md) | 戰場、大招、虎符、猛獸與征戰任務 | 18 | 7 | 2.4 KB |
| [shard-02-patrol-and-world.md](spec-master-index-shards/shard-02-patrol-and-world.md) | 出巡 20 城、路上事件、日記與紅信尋寶 | 15 | 7 | 2.2 KB |
| [shard-03-academy-and-legacy.md](spec-master-index-shards/shard-03-academy-and-legacy.md) | 學府六同學、五行、道場、子嗣教育與姓名產生器 | 32 | 7 | 3.8 KB |
| [shard-04-general-growth-and-bio.md](spec-master-index-shards/shard-04-general-growth-and-bio.md) | 五段覺醒、女將生平、史書出處、勁敵與轉蛋現身 | 25 | 4 | 3.1 KB |
| [shard-05-leisure-horse-and-economy.md](spec-master-index-shards/shard-05-leisure-horse-and-economy.md) | 名馬賽馬、休閒天地、歷史戰役與道具循環 | 12 | 3 | 1.6 KB |
| [shard-06-governance-and-core.md](spec-master-index-shards/shard-06-governance-and-core.md) | 太守報告、核心心法稽核、結親、存檔與總索引 | 8 | 2 | 1.2 KB |
| [shard-07-legacy-and-size-audit.md](spec-master-index-shards/shard-07-legacy-and-size-audit.md) | 主線／側邊已過時舊版與 >6KB 體檢 | — | 7 | 2.4 KB |

## 長期維護規定
1. 每份新規格交件時，必同步在對應分片補上一行索引。
2. 凡被新版取代之舊檔，保留原檔並於索引標記 **(已過時)** 指向新版，絕不無聲刪檔。
3. 本索引與各分片嚴禁放入本機絕對路徑、私有網址或個人資料。

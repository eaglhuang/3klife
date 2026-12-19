# 伺服器 API 端點與命令封包規格書（SRV-06，分片索引）

> **⚠️ 已拆分為 3 個分片，本檔為索引入口。**
> Token 節流目的：避免整份讀入超過 6000 tokens。請**按需**讀對應分片。

## 分片索引

| 分片 | 路徑 | 大小 |
|------|------|------|
| 1–4 定位／共通規則／端點總表／命令分級 | `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書-shards/shard-a.md` | 111 行 / ~6 KB |
| 5 資料結構 | `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書-shards/shard-b.md` | 193 行 / ~8 KB |
| 6–10 內部介面／錯誤碼／RemoteApiAdapter／契約測試／待決題 | `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書-shards/shard-c.md` | 62 行 / ~3 KB |

## 使用說明

- 先讀 `docs/keep.summary.md`（必讀，33 行）
- 依工作內容選對應分片讀取
- 搜尋特定內容：`grep_search` 搜尋 `docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書-shards/` 目錄
- 修改分片後重建索引：
  ```
  node tools_node/shard-manager.js rebuild-index docs/遊戲規格文件/系統規格書/伺服器API端點與命令封包規格書-shards
  ```
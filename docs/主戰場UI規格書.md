# 主戰場 UI 規格書

> **⚠️ 已拆分為 5 個分片，本檔為索引入口。**
> Token 節流目的：避免整份讀入超過 6000 tokens。請**按需**讀對應分片。

## 分片索引

| 分片 | 路徑 | 大小 |
|------|------|------|
| 文件前言與設計總則（前言 · §1） | `docs/battle-ui-spec-shards/battle-ui-foundation.md` | 37 行 / ~2 KB |
| UI 佈局區域（§2，含 §2.1–§2.6） | `docs/battle-ui-spec-shards/battle-ui-layout.md` | 230 行 / ~10 KB |
| 戰場內 UI 與彈窗反饋（§3–§4） | `docs/battle-ui-spec-shards/battle-ui-overlay.md` | 92 行 / ~4 KB |
| AI 繪圖關鍵字、場景戰法變體、修訂記錄（§5–§7） | `docs/battle-ui-spec-shards/battle-ui-appendix.md` | 73 行 / ~4 KB |
| 武將主動技與指揮指令盤（§8） | `docs/battle-ui-spec-shards/battle-ui-general-actions.md` | 217 行 / ~8 KB |

## 使用說明

- 先讀 `docs/keep.summary.md`（必讀，33 行）
- 依工作內容選對應分片讀取
- 搜尋特定內容：`grep_search` 搜尋 `docs/battle-ui-spec-shards/` 目錄
- 修改分片後重建索引：
  ```
  node tools_node/shard-manager.js rebuild-index docs/battle-ui-spec-shards
  ```
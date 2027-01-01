# 規格索引分片：主線／側邊舊版（已過時）與大型檔體檢

- **返回總索引**：[spec-master-index.v2.md](../spec-master-index.v2.md)

## 一、主線／側邊筆記確定（已過時）舊版清單

| 舊版文件 | 系統 | 狀態 | 改看新版 |
|---|---|---|---|
| `道場傳承規格書-v0.1.md` | 學府傳承 | **(已過時)** | `v0.3-因子與爆發力.md`／`v0.4-變更.md`（提案） |
| `道場傳承規格書-v0.2.md` | 學府傳承 | **(已過時)** | `v0.3-因子與爆發力.md`／`v0.4-變更.md`（提案） |
| `人際關係-唯一一套-規格-v67.md` | 人際關係 | **(已過時)** | `人際關係-唯一一套-規格-v67-v2.md`（已定案） |
| `武將寫信給主公-設計-1223.md` | 人際關係 | **(已過時)** | `武將寫信給主公-設計-1223-第二版.md`（提案） |
| `武將登場表.csv` | 武將養成 | **(已過時)** | `武將登場表-v4.csv` |
| `生活圈三天計畫-1222.md` | 生活圈 | **(已過時)** | 已過期之歷史排程紀錄 |
| `內政改版-v67/回覆摘要.md` | 內政 | **(已過時)** | 以最新太守制決策為準 |

## 二、planning/ 超過 6 KB 檔案摘要（doc-shard-manager 門檻）

- 全量共 **110** 檔，其中 **58** 檔超過 6 KB（主要為 CSV/JSON 資料集與 18 則以上事件彙整）。
- 索引本體已完全依 `doc-shard-manager` 拆為輕量 stub ＋ 7 個 **< 6 KB** 小分片，日後所有新總表亦比照辦理。

### Top 10 最大檔案
| 檔案路徑 | 大小 | 建議 |
|---|---:|---|
| `data/planning/child-name-generator-pool-full.v1.json` | 170.6 KB | 資料檔維持原樣 |
| `data/planning/wuxing-200samples-raw.v1.csv` | 70.7 KB | 資料檔維持原樣 |
| `data/planning/child-name-generator-pool.v2.json` | 68.7 KB | 資料檔維持原樣 |
| `data/planning/world-children-60templates-and-20demo.v1.json` | 57.8 KB | 資料檔維持原樣 |
| `data/planning/child-name-generator-pool-sample.v1.json` | 47.5 KB | 資料檔維持原樣 |
| `data/planning/red-letter-treasure-hunt-v2.json` | 24.4 KB | 資料檔維持原樣 |
| `docs/planning/famous-horses-24-spec.v1.md` | 24.2 KB | 可按章節拆分片 |
| `data/planning/dojo-grandmasters-80-7slots.v1.csv` | 22.1 KB | 資料檔維持原樣 |
| `data/planning/dojo-grandmasters-80.v1.csv` | 21.7 KB | 資料檔維持原樣 |
| `data/planning/kids-169-residence-filled.v2.csv` | 19.1 KB | 資料檔維持原樣 |

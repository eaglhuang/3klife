# 3KLife 規格文件總索引 v2（總入口｜≤ 80 行）

- **主編**：Antigravity（規格總編）｜**更新**：2027-01-02（對齊總 PM `20270102-2207` 十二項補件）
- **決策權威來源**：`.agents/skills/game-spec/決策編號清單.md`（`D-369`～`D-551`；未定項一律標「提案，待製作人決定」）
- **關鍵字檢索工具**：`.agents/skills/game-spec/規格關鍵字索引.tsv`（執行 `node .agents/skills/game-spec/規格索引.js 驗` 檢查，`考` 驗證命中率）
- **管理規範**：沿用 `docs/遊戲規格文件/` 6 大分類與 `doc-shard-manager` 單檔 **≤ 6 KB** 分片原則；併入主線時再統一由 `tools_node/assign-doc-id.js` 配發 `doc_id`。

## 一、按主題分片查找（每個分片皆 < 6 KB）

| 分片 | 主題 | 檔數 | 已過時 | 大小 |
|---|---|---:|---:|---:|
| [shard-01-battle-and-tactics.md](spec-master-index-shards/shard-01-battle-and-tactics.md) | 戰場、大招、虎符、猛獸與征戰任務 | 18 | 7 | 2.4 KB |
| [shard-02-patrol-and-world.md](spec-master-index-shards/shard-02-patrol-and-world.md) | 出巡 20 城、路上事件、日記與紅信尋寶 | 15 | 7 | 2.2 KB |
| [shard-03-academy-and-legacy.md](spec-master-index-shards/shard-03-academy-and-legacy.md) | 學府六同學、五行、道場、子嗣教育與姓名產生器 | 32 | 7 | 3.8 KB |
| [shard-04-general-growth-and-bio.md](spec-master-index-shards/shard-04-general-growth-and-bio.md) | 五段覺醒、女將生平、史書出處、勁敵與轉蛋現身 | 25 | 4 | 3.1 KB |
| [shard-05-leisure-horse-and-economy.md](spec-master-index-shards/shard-05-leisure-horse-and-economy.md) | 名馬賽馬、休閒天地、歷史戰役與道具循環 | 12 | 3 | 1.6 KB |
| [shard-06-governance-and-core.md](spec-master-index-shards/shard-06-governance-and-core.md) | 太守報告、核心心法稽核、結親、存檔與總索引 | 8 | 2 | 1.2 KB |
| [shard-07-legacy-and-size-audit.md](spec-master-index-shards/shard-07-legacy-and-size-audit.md) | 主線／側邊已過時舊版與 >6KB 體檢 | — | 7 | 2.4 KB |

## 二、2027-01-02 十二項補件直達入口

| # | 項目 | 最新檔案 | 決策來源／狀態 |
|---:|---|---|---|
| 1 | 武將頁 | [general-detail-page-spec.v1.1.md](general-detail-page-spec.v1.1.md) | `D-376~378/402/404~406/409/422/424/426/432/451/454/503` |
| 2 | 英靈 | [heroic-spirit-system-spec.v1.1.md](heroic-spirit-system-spec.v1.1.md) | `D-395/407/426/451` |
| 3 | 總入口 | 本檔（`spec-master-index.v2.md`） | `≤ 80` 行入口規範（總 PM `20270102-2207`） |
| 4 | 六同學 18 歲拜年 | [classmates-6-newyear-full.v1.md](classmates-6-newyear-full.v1.md) | `D-400/407/450`；台詞為提案 |
| 5 | 日記第 8 則 | [patrol-diary-12full.v2.md](patrol-diary-12full.v2.md) | `D-400`、`20270101-1057`（第 8 則已覆核） |
| 6 | 家族里程碑清單 | [family-milestone-proposal.v1.md](family-milestone-proposal.v1.md) | `D-451`；5 項條件獎勵皆提案 |
| 7 | 退役 | [general-retirement-spec.v1.md](general-retirement-spec.v1.md) | `D-400/407`；流程與獎勵皆提案 |
| 8 | 獎勵 | [rewards-and-distribution-spec.v1.md](rewards-and-distribution-spec.v1.md) | `D-398/425/447`；比率皆提案 |
| 9 | 情誼小演出 | [battle-bond-skits-spec.v1.md](battle-bond-skits-spec.v1.md) | `D-409/414/422`；`D-552/553` 待補原話 |
| 10 | 帳號綁定頁 | [account-binding-page-spec.v1.md](account-binding-page-spec.v1.md) | `D-402/431/448`；綁定功能皆提案 |
| 11 | 八卦特刊 | [gossip-special-edition-spec.v1.3.md](gossip-special-edition-spec.v1.3.md) | `D-400/407`、`20270101-1542` |
| 12 | 知識商店 | [academy-knowledge-shop-proposal.v1.md](academy-knowledge-shop-proposal.v1.md) | `AcademyTypes.ts`；8 件商品皆提案 |

## 三、長期維護規定
1. 每份新規格交件時，必同提交更新 `.agents/skills/game-spec/規格關鍵字索引.tsv` 與對應分片。
2. 凡被新版取代之舊檔，保留原檔並於索引標記 **(已過時)** 指向新版，絕不無聲刪檔。
3. 數字一律寫明來源決策文件名與編號；查無來源者一律標「**提案，待製作人決定**」，不自訂功能。
4. 本索引與各分片嚴禁放入本機絕對路徑、私有網址或個人資料。

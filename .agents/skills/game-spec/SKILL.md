---
name: game-spec
description: 3KLife 規格關鍵字索引技能。任何開工、查規則、改規格、回答「這個系統怎麼定」前必先執行 `查`；每次新增或修改規格，同一個提交必跑 `加 → 瘦身 → 驗`。
---

# 規格關鍵字索引（game-spec）

> 本技能為所有 AI（總 PM、企劃、程式、美術）共用入口。**給關鍵字，直接指到哪一份、哪一節、哪一條製作人決定**；不要一開始就盲目全文搜尋。

## 一、快速命令

```powershell
$env:SPEC_REPO_ROOT = (git rev-parse --show-toplevel)
node .agents/skills/game-spec/規格索引.js 查 <關鍵字>
node .agents/skills/game-spec/規格索引.js 加 "<主詞>\t<同義詞/分隔>\t<系統>\t<檔案#章節>\t<決定編號>\t<一句話答案>"
node .agents/skills/game-spec/規格索引.js 瘦身
node .agents/skills/game-spec/規格索引.js 驗
node .agents/skills/game-spec/規格索引.js 考 .agents/skills/game-spec/自測題庫-30題.tsv
```

## 二、硬規則

1. **查不到才搜尋，搜到當場補索引**：`查` 回傳缺口時，紀錄會寫入 `SPEC_GAP`（預設系統暫存目錄 `規格索引-缺口.txt`），查完立刻用 `加` 補回索引。
2. **單一索引上限**：`規格關鍵字索引.tsv` **上限 300 行、30 KB**，整份讀完也不貴。
3. **交件必過三步**：每次新增或修改規格、系統卡，**同一個提交**必須依序跑完：
   - `加`（新增或併入主詞與玩家常用同義詞）
   - `瘦身`（合併重複、套用 `#取代 舊=>新`、依 11 系統排序）
   - `驗`（檢查欄數、檔案存在、章節標題存在、決定編號在帳本內、答案 ≤ 30 字、同義詞不重複、總量未超標）
4. **一句話答案紀律**：只寫製作人已定案的事並附決定編號（`D-xxx`）；還沒定案一律寫 `未定`，不可自行腦補。
5. **不寫死本機路徑**：全部透過環境變數 `SPEC_INDEX`、`SPEC_REPO_ROOT`、`SPEC_NOTES_DIR`、`SPEC_LEDGER`、`SPEC_GAP` 指定。

## 三、路徑代號與 11 個系統

- `docs:` → `<SPEC_REPO_ROOT>/docs/遊戲規格文件/<路徑>`（若已拆片，請直接指到 `*-shards/shard-x.md#<標題>`）
- `plan:` → 本地 `<SPEC_REPO_ROOT>/docs/planning/<路徑>` 優先；本地不存在時自動 fallback `git show origin/planning/antigravity:docs/planning/<路徑>`
- `n:` → `<SPEC_NOTES_DIR>/<路徑>`
- **11 個固定系統**：`世界觀`、`技術`、`戰場`、`內政`、`任務出巡`、`學府傳承`、`人際關係`、`生活圈`、`武將養成`、`美術UI`、`道具經濟`

## 四、交件與回報格式

- 回信必附：`索引已更新：<系統卡名稱>` 與真實提交 SHA。
- 定期健康報表：目前幾行、幾 KB、30 題命中率、缺口幾個、下一步。
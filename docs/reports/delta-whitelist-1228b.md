# 差異上傳白名單七欄（1228b）

基準：`cloud/stack-1228-b` 827d50469；比對對象：草稿 PR #5419（77834c3eb）。

## 結論

1. 堆疊上的 `server/schema/sync06-patch-whitelist.ts` 已經有七欄（以及 `rivals`），型別正確，`SAVE_VERSION` 沒動。所以不用改正式程式，補丁只加一個測試：`docs/patches/delta-whitelist-1228b.patch`（改 `tests/WorldWiring.test.ts`，套在 827d50469 上；WorldWiring 17 項全過）。
2. #5419 的分片鍵和欄位名與堆疊上的 `BSaveSlicer` 完全一樣，差在排列順序和註解。兩邊直接合併會衝突。
3. 客戶端 `DeltaPatchBuilder` 縮短陣列時從尾端由大到小移除，依序套用的 `server/src/sync.ts` `applyJsonPatches` 套得對。#5419、#5416 都沒改這個套用程式；`server-cf` 走分片存檔，不套 delta。

## 七欄對照表

| 存檔欄位 | 白名單型別 | 分片鍵 | 堆疊白名單 | 堆疊分片 | #5419 分片 |
|---|---|---|---|---|---|
| worldCities | object | world_cities | 有 | 有 | 有 |
| worldWars | array | world_wars | 有 | 有 | 有 |
| worldPacts | array | world_pacts | 有 | 有 | 有 |
| worldLordPlans | object | world_lord_plans | 有 | 有 | 有 |
| worldOfficers | object | world_officers | 有 | 有 | 有 |
| worldRulers | object | world_rulers | 有 | 有 | 有 |
| pendingAcademyYearSeasons | number | academy_year | 有 | 有 | 有 |

另有 `rivals`（object，分片鍵 `rivals`）：兩邊都有。#5419 的分支本身沒有前七欄的白名單，要和堆疊合在一起才收得到這些差異。

## 整合時要注意的衝突

- `assets/scripts/shared/api/BSaveSlicer.ts`：`git merge-tree` 實測只有這個檔衝突。`B_FIXED_SLICES` 和 `B_SLICE_OWNERSHIP` 兩處各留一份即可；兩份都留會變成物件重複鍵，TypeScript 會報錯。
- `KEEP_WHEN_ABSENT`（舊版存檔缺整塊時保留伺服器那份）不在堆疊上。機制來自 #5416（目前開著、未合併，目標 `integration/v13`，清單是空的）；#5419 的分支包含 #5416 的提交。整合時不要漏掉。

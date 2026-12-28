# v65 候選 assets 檢查（唯讀，未 build）

## 範圍與基準
- v65 候選 tree：`git merge-tree --write-tree origin/pkg/1229-a origin/fix/sortie-confirm-v65` → `c9e8791e02`，乾淨合併（exit 0）。
- 任務給的 SHA 06a22a21c / ad3eae56bb 在本地 object DB 不存在；目前 origin 分支頭為 73d3ea4fa2 / e21ac80efc，以此為準。
- v64 基準：`origin/pkg/1227-c2`（ae06a01459），依提示以分支名挑選。注意它不是兩個候選的祖先（merge-base 為 28278ffba8），所以差異含非 v64 的變更。未採用的候選：87fe1c35b6「(v64)」。

## 發版風險（優先）
- 缺 .meta：`assets/scripts/core/systems/CoalesceSave.ts` 無 .meta，且為 v65 候選新增（v64 無）。Cocos 匯入時會在本機產生 meta，建議由本機產生後提交（雲端不自造 uuid）。
- 孤兒 .meta：34 個，對應的檔案或空目錄不存在（例 `HallMissionGenerator.ts.meta`、`heroine-toon.effect.bak.meta`）。其中 33 個 v64 已存在，屬既有問題，低風險。
- uuid 重複：0。.meta JSON 解析失敗：0。圖片缺 .meta：0。
- 巨大檔：新增最大為 mkt_L1 系列 PNG（約 6MB）。最大的 glb 為 zhangfei.glb 9.2MB、female_warrior.glb 8.7MB，未見於本次新增清單。

## 新增或變大的圖片（Top 15，依位元組增量）
新增 114 張（39.3MB），變大 2 張（+3.3MB）。
| 類別 | 增量 | 路徑 |
|---|---|---|
| 新增 | +6.03MB | assets/resources/life/mkt/mkt_L1_left_autumn.png |
| 新增 | +5.95MB | assets/resources/life/mkt/mkt_L1_left_winter.png |
| 新增 | +5.91MB | assets/resources/life/mkt/mkt_L1_left_summer.png |
| 新增 | +5.87MB | assets/resources/life/mkt/mkt_L1_right_autumn.png |
| 新增 | +5.77MB | assets/resources/life/mkt/mkt_L1_right_winter.png |
| 新增 | +5.44MB | assets/resources/life/mkt/mkt_L1_right_summer.png |
| 變大 | +2.57MB | assets/resources/textures/bg_water.png |
| 新增 | +1.17MB | assets/resources/textures/bg_first_field_temp.png（檔名含 temp，待確認是否應進包） |
| 新增 | +0.91MB | assets/resources/life/hub-link/hub_link_atlas_1024.png |
| 變大 | +0.74MB | assets/resources/textures/Frost_Nova_Atlas.png |
| 新增 | +0.40MB | assets/resources/life/hub-link/hub_prop_mist.png |
| 新增 | +0.30MB | assets/resources/ui/battle-atlas/006.png |
| 新增 | +0.26MB | assets/resources/ui/battle-atlas/tally_frame_full_ssr.png |
| 新增 | +0.25MB | assets/resources/life/street/npc_animals/yellow_dog_chibi.png |
| 新增 | +0.17MB | assets/resources/life/hub-link/hub_prop_lottery.png |

## 未壓縮圖片
- 判定：.meta 內任一層含 `useCompressTexture: true` 視為壓縮。全部 1506 張圖片中，213 張為 true（compressSettings 無 format 欄位），1293 張無此欄位（視為未壓縮），合計 416.3MB 原始檔。
- 本次新增/變大的 mkt_L1 六張、mkt_L1 seamfix 兩張、bg_water.png 皆未壓縮。
- 其他新增圖片未逐一核對壓縮狀態。

## PNG alpha 全不透明
- 新增或變大的 PNG 115 張：RGBA 106、RGB 9。
- RGBA 中 alpha 全為 255 的只有 `assets/resources/ui/battle-atlas/battle_px_white.png`（8x8，79 bytes），應是刻意的白點，影響極小。
- 未檢查全部既有 PNG。

## 資源總量（原始檔 bytes 估計，非 build 產物）
- assets 全體：832,776,101 → 809,414,608，-23.36MB（-2.8%）。
- assets/resources：777,969,039 → 753,497,644，-24.47MB。assets/bundles 不變（9,185,551）。
- 檔案變動：新增 976、刪除 185（68.8MB，含 mkt_L1_left.png 9.5MB、mkt_L1_right.png 9.4MB、teahouse 系列 8.2MB）、內容變更 576。

## 未量測
- 未 build、未跑 Cocos 壓縮與打包，無實際包體大小。
- 未解碼既有 PNG 的 alpha（僅查新增或變大的 115 張）。
- 未檢查 .ts 內容、場景引用，以及 glb/spine 的實際使用情況。
- 未確認 v64 基準是否正確（ancestry 不符）。
- 未確認 mkt 大圖是否為 lazy load；若是，對首包影響較小。

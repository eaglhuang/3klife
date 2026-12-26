# 找不到引用的圖（tools_node/find-unused-art.js，只報告）

底：stack-1228-a 0377ae79a。可刪清單 28 張 10.0 MB；待人工看 583 張 221.9 MB。
「可刪」＝路徑字串、uuid、資料檔、樣板組路徑都查無；刪前仍建議看一眼圖。和名單交叉核對：`node tools_node/find-unused-art.js --list 名單.txt`。

## 可刪清單

| 檔 | KB | 備註 |
|---|---|---|
| assets/resources/life/mkt/blacksmith/mkt_smithy_sample_0001.png | 3208 |  |
| assets/resources/life/mkt/mkt_L4_winter_blossom_cover.png | 789 |  |
| assets/resources/life/mkt/mkt_L4_autumn_blossom_cover.png | 750 |  |
| assets/resources/life/help/help_hen_lost.png | 711 |  |
| assets/resources/life/help/help_blade_dull.png | 638 |  |
| assets/resources/life/help/help_kitchen_fire.png | 627 |  |
| assets/resources/life/mkt/mkt_L1_mask_left.png | 596 |  |
| assets/resources/life/mkt/mkt_L1_mask_right.png | 545 |  |
| assets/resources/life/mkt/mkt_patch_summer_awning_02.png | 196 |  |
| assets/resources/life/mkt/mkt_patch_summer_awning_01.png | 194 |  |
| assets/resources/life/mkt/mkt_patch_summer_awning_04.png | 190 |  |
| assets/resources/life/mkt/mkt_patch_winter_roof_02.png | 186 |  |
| assets/resources/life/mkt/mkt_patch_winter_roof_04.png | 175 |  |
| assets/resources/life/mkt/mkt_patch_winter_roof_01.png | 175 |  |
| assets/resources/life/mkt/mkt_patch_summer_awning_03.png | 175 |  |
| assets/resources/life/mkt/mkt_patch_winter_roof_03.png | 157 |  |
| assets/resources/life/mkt/mkt_patch_winter_roof_05.png | 140 |  |
| assets/resources/life/mkt/mkt_patch_winter_roof_06.png | 130 |  |
| assets/resources/life/market_map/inn.png | 40 |  |
| assets/resources/sprites/ui_families/general_detail/detail_header_bg.png | 29 | 只有工具／測試引用 |
| assets/resources/data/hall-map/han13-mask.png | 12 |  |
| assets/resources/life/mkt/mkt_walkmask.png | 10 |  |
| assets/resources/dmgFont/bmfont/bao_0.png | 9 |  |
| assets/resources/dmgFont/bmfont/jia_0.png | 9 |  |
| assets/resources/dmgFont/bmfont/ji_0.png | 8 |  |
| assets/resources/dmgFont/bmfont/pu_0.png | 8 |  |
| assets/resources/dmgFont/bmfont/miss_0.png | 4 |  |
| assets/resources/sprites/battle/action_icon_duel.png | 4 |  |

## 待人工看（依原因）

| 原因 | 張 | MB |
|---|---|---|
| 可能由樣板組出：life/scenes/{…} | 40 | 81.8 |
| 可能由樣板組出：sprites/generals/bust/{…}_bust | 36 | 29.7 |
| 可能由樣板組出：sprites/generals/{…}_battle | 12 | 25.0 |
| 可能由樣板組出：sprites/generals/avatars/{…}_avatar | 212 | 18.1 |
| 名稱後段等於資料字串 | 14 | 14.6 |
| 可能由樣板組出：life/skill-art/{…} | 32 | 10.8 |
| 可能由樣板組出：sprites/generals/chibi/{…}_chibi | 40 | 10.4 |
| 可能由樣板組出：icons/{…} | 5 | 8.7 |
| 可能由樣板組出：ui/domestic/outcome_{…} | 5 | 7.0 |
| 有字串等於檔名 | 32 | 4.1 |
| 可能由樣板組出：sprites/items/{…} | 32 | 2.2 |
| 目錄字串：life/skill-art/play | 35 | 1.8 |
| 可能由樣板組出：sprites/generals/{…}_portrait | 2 | 1.7 |
| 可能由樣板組出：sprites/generals/qhead/{…}_qhead | 12 | 1.3 |
| 目錄字串：icons/academy | 12 | 1.2 |
| 目錄字串：life/skill-art/popups | 4 | 1.1 |
| 可能由樣板組出：sprites/ui_bg/lobby_hall_{…}_bg | 2 | 0.5 |
| 可能由樣板組出：life/street/npc_qheads/{…} | 5 | 0.4 |
| 目錄字串：ui/general-detail-sapphire | 30 | 0.4 |
| 可能由樣板組出：{…}herb_{…} | 6 | 0.4 |
| 可能由樣板組出：life/mkt/mkt_L2_tree_01_{…} | 4 | 0.3 |
| 可能由樣板組出：life/wedding/guest_qheads/{…} | 4 | 0.3 |
| 可能由樣板組出：ui/stat-icons/stat_{…} | 5 | 0.1 |
| 可能由樣板組出：{…}badge_{…} | 2 | 0.1 |

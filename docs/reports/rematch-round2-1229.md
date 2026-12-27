# 舊地新戰第 2 輪重量（1229，t=15～38）

工具：`rem2/tools_node/food/real.ts`（真實名冊；y4 供 t15–22、y6 供 t23–38）。關卡 id 用遊戲 `rematchIdFor`／`buildRematchEncounter` 產生（含 overrides），不沿用舊 plan。N=100、種子 20261227。
補丁依序 `git apply --3way`：1229→b→c→d，再加 flood-ghost-cell-1229a。b 回報 3-way 無 blob，但其新增行全在、舊行全不在，判定已套用，未硬解。

| t | 原關 | 敵將 | 兵種組 | 天氣 | 慢/引/委 % | 上輪引導 % |
|---|---|---|---|---|---|---|
| 15 | theme-flood-fancheng | guan-yu | cavalry/infantry/archer | SUNNY | 8/53/36 | 83 |
| 16 | theme-night-ruxu | li-dian | pikeman/shield/archer | FOG | 12/64/92 | 27 |
| 17 | theme-ambush-bowang | huang-zhong | shield/cavalry/infantry | FOG | 8/77/99 | 65 |
| 18 | encounter-001 | yuan-shao | archer/pikeman/cavalry | SUNNY | 1/60/77 | 60 |
| 19 | encounter-002 | li-dian | infantry/archer/shield | SUNNY | 18/50/87 | 50 |
| 20 | theme-canyon-wakou | zhang-fei | cavalry/infantry/archer | FOG | 2/74/74 | 84 |
| 21 | theme-flood-fancheng | xu-huang | pikeman/shield/archer | RAINY | 20/75/88 | 74 |
| 22 | theme-night-ruxu | zhang-liao | shield/cavalry/infantry | FOG | 10/86/96 | 90 |
| 23 | theme-ambush-bowang | wei-yan | archer/pikeman/cavalry | SUNNY | 5/45/54 | 43 |
| 24 | encounter-001 | guan-yu | infantry/archer/shield | RAINY | 1/53/34 | 89 |
| 25 | encounter-002 | zhang-liao | cavalry/infantry/archer | WINDY | 34/80/72 | 84 |
| 26 | theme-canyon-wakou | guo-huai | pikeman/shield/archer | WINDY | 9/70/82 | 65 |
| 27 | theme-flood-fancheng | xu-huang | shield/cavalry/infantry | FOG | 7/68/97 | 84 |
| 28 | theme-night-ruxu | cao-zhang | archer/pikeman/cavalry | WINDY | 8/45/64 | 45 |
| 29 | theme-ambush-bowang | guan-yu | cavalry×3（覆寫） | WINDY | 68/54/42 | 96 |
| 30 | encounter-001 | zhang-fei | cavalry/infantry/archer | FOG | 0/49/49 | 95 |
| 31 | encounter-002 | xiahou-dun | pikeman/shield/archer | RAINY | 11/62/93 | 62 |
| 32 | theme-canyon-wakou | xiahou-yuan | shield/cavalry/infantry | RAINY | 13/62/86 | 58 |
| 33 | theme-flood-fancheng | man-chong | archer/pikeman/cavalry | SUNNY | 12/69/80 | 69 |
| 34 | theme-night-ruxu | xiahou-dun | infantry/archer/shield | SUNNY | 4/78/75 | 78 |
| 35 | theme-ambush-bowang | zhang-fei | cavalry/infantry/archer | WINDY | 5/90/50 | 96 |
| 36 | encounter-001 | wen-chou | pikeman/shield/archer | FOG | 8/59/96 | 36 |
| 37 | encounter-002 | guan-yu | shield/cavalry/infantry | SUNNY | 15/54/85 | 86 |
| 38 | theme-canyon-wakou | zhang-fei | archer/pikeman/cavalry | FOG | 7/46/71 | 87 |

引導落在 50～70% 的仗：13 仗（t=15, 16, 18, 19, 24, 26, 27, 29, 31, 32, 33, 36, 37）。
仍超出的仗：11 仗。>75%：t=17, 22, 25, 34, 35；70～75%：t=20, 21；<50%：t=23, 28, 30, 38。

建議改法（只列不改；僅簡單應對 >75% 的 5 仗，無 <45%）。格式：改法 ｜ 改後勝率（種子 0101；原值）
- t17：天氣改 WINDY ｜ 64%（原 75%）；1227 為 62%
- t22：兵種組改 archer/pikeman/cavalry ｜ 79%（原 76%）；1227 為 63%，第二種子仍高，不穩
- t25：兵種組改 infantry/archer/shield ｜ 44%（原 77%）；1227 為 50%，第二種子跌破 45%，不建議
- t34：兵種組改 cavalry/infantry/archer ｜ 70%（原 79%）；1227 為 67%
- t35：兵種組改 archer/pikeman/cavalry ｜ 49%（原 88%）；1227 為 55%

註：上輪引導取自 `docs/reports/difficulty-real-roster-1229.md` 的 24 仗真實名冊值。
註：flood 關 TypeError（enemy/player-auto-move, faction）已由 flood-ghost-cell-1229a 修正；t15/21/27/33 重跑 0 次。其他關未另查。
註：y4 快照沒有 ambush-bowang 通關，工具一律視為六關全破；敵將池排除名冊內武將，俘虜未計。

# 舊地新戰 e 補丁後量測（1229）

工具：`rem3/tools_node/food/real.ts`（重寫，基底 origin/cloud/stack-1229-a 套 stage-rematch 1229→b→c→d→e；水流修正已在基底）。N=100，種子 20261227／20270101；t17 用 y4、t34／t35 用 y6；關卡 id 用遊戲 `rematchIdFor`。
驗證：t18（慢/引/委 1/60/77）、t23（5/45/54）與 round2 報告（1227）完全一致；round2 建議值（t17 64、t34 70、t35 49，種子 0101）也一一重現。

| t | 關 | 敵將 | 天氣／兵種 | 慢 (1227/0101) | 引 (1227/0101) | 委 (1227/0101) |
|---|---|---|---|---|---|---|
| 17 | theme-ambush-bowang | huang-zhong | WINDY／shield/cavalry/infantry | 17/22 | 62/64 | 95/93 |
| 34 | theme-night-ruxu | xiahou-dun | SUNNY／cavalry/infantry/archer | 1/6 | 67/70 | 54/53 |
| 35 | theme-ambush-bowang | zhang-fei | WINDY／archer/pikeman/cavalry | 8/13 | 55/49 | 68/55 |

套 e 前的引導：t17 75、t34 79、t35 88。

引導落在 50～70%：t17 是；t34 是（0101 在上緣 70）；t35 否（1227 為 55，0101 為 49，略低於下緣）。
仍偏離：t17 委 93～95% 偏高；引導已達標，替代值未量，建議先不動。

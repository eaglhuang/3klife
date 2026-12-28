# 簡單腳本／改良腳本／代打 重測（1231）

量測：tools_node/cloud-sim/real-roster.ts（新增 smart＝改良腳本，STAGE 環境變數可直指關卡）。基準 fe7aeec738 ＋ v66 r3 補丁（worktree ../g2）。每格 200 場，種子 20261227 起，Wilson 95%。

| 格 | 簡單腳本 | 改良腳本 | 代打 |
|---|---|---|---|
| ① encounter-002，第 2 年冬名冊（y2.json） | 19.0%（38/200）[14.2, 25.0] | 17.5%（35/200）[12.9, 23.4] | 29.5%（59/200）[23.6, 36.2] |
| ② 第 5 年守城 defense-tier-3（y6.json） | 24.5%（49/200）[19.1, 30.9] | 42.0%（84/200）[35.4, 48.9] | 93.5%（187/200）[89.2, 96.2] |
| ①-b encounter-002 改 1 隊騎兵中路（lane 2，ENEMY_DEPLOY） | 58.0%（116/200）[51.1, 64.6] | 13.5%（27/200）[9.4, 18.9] | 33.5%（67/200）[27.3, 40.3] |
| ①-c encounter-002 改 2 隊騎兵 lane 1、3（ENEMY_DEPLOY） | 39.5%（79/200）[33.0, 46.4] | 19.0%（38/200）[14.2, 25.0] | 29.0%（58/200）[23.2, 35.6] |

- 兩格皆 0 場無出征、consoleErr=0。平均回合：①簡單 10.7、改良 10.8、代打 11.6；②簡單 10.7、改良 10.8、代打 11.2。
- 改良腳本：選最少兵且出兵口未堵的路（pickDelegateLane）、兵種用 sortDelegateCandidates＋delegatePickDeploy（不看敵兵剋制）、出陣用 shouldDelegateSortieNow（含 BASIC_COST 切換）、戰法主招放不出改用 tryDelegateFallbackTactic、奧義 SP 滿就放（不過 IQ 閘門）。虎符照簡單腳本帶法。
- 代打不帶虎符（照 DelegateTallyRelease 未接線的現況）；改良腳本帶虎符，所以兩者不是同一套裝備。
- 兩格的敵方配置見 META：①敵將 cao-cao、天氣 FOG、弓/步/弓；②敵將 xiahou-dun、天氣 SUNNY、5 隊工兵。
- 改良腳本在 ① 不如簡單腳本（差距在區間內重疊，不能下結論）；在 ② 明顯優於簡單腳本（+17.5 pt，區間不重疊）。代打仍最強，②的代打 93.5% 與舊報告 92 vs 23 同向。
- 限制：①用 STAGE 直指第 2 年關卡（非 rematch 第 10 年）；名冊為 y2 原樣。改良腳本未經 DelegateAi 的完整 quality 路徑（以 pg.int 推 quality），也未接委任的 IQ 奧義閘門，屬近似實作。
- ①-b、①-c 的敵方部署以環境變數 ENEMY_DEPLOY 覆寫（META 行仍印原關卡配置，覆寫已生效，數字明顯不同）。
- 原始輸出：/tmp/claude-0/s/975033254750/scratchpad/roster/rm-c1.out、rm-c2.out。
- 未 commit、未推送；遊戲原始碼未改（只改量測工具）。

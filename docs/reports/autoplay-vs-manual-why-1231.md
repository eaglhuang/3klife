# 代打為什麼比自己打強（1231，給 v67 用）

「自己打」是量測腳本 tools_node/cloud-sim/real-roster.ts 的 guided 模式（簡單應對腳本），不是真人。「代打」是 auto 模式，呼叫 setDelegateEnabled(true)，走委任 AI（BattleController.ts:800-802、746-750）。
程式基準 fe7aeec738（git fetch 因 origin/mailbox ref 鎖失敗，本地已有該提交）。標「讀碼推測」者未實驗驗證。

## 兩條路徑的差異

| 項目 | 代打（委任 AI） | guided（量測腳本） | 證據 |
|---|---|---|---|
| 兵種 | 糧耗低→兵力耗低排序，5 種候選，不看敵兵 | 依敵兵種查 COUNTER，工兵等不在表內 → infantry | BattleController.ts:847-848；DelegateAi.ts:132-148；real-roster.ts:36,85-96 |
| 選路 | 最少兵的路，排除出兵口被堵的路 | 先打有敵兵的路 | DelegateTactics.ts:24-31；real-roster.ts:85-86 |
| 虎符 | 不帶 tally | 有對應卡就帶 | BattleController.ts:844-855；real-roster.ts:92-94 |
| 戰法 | 目標＝最近敵軍；放不出就換招 | 固定呼叫，不換招，不傳目標 | DelegateTactics.ts:41-47；BattleController.ts:1061、1096-1115；real-roster.ts:100 |
| 奧義 | SP 滿還要過 IQ 與家族審批 | SP 滿就放 | BattleController.ts:1067-1075；real-roster.ts:99 |
| 出陣 | 小兵交戰過半或快輸才出 | turn≥3 或敵多於我就出 | DelegateTactics.ts:93-110；data/delegate-sortie.json；real-roster.ts:80 |
| 保留 | 糧草保留線；精銳只留主將戰 | 無 | DelegateAi.ts:25-29、81-96 |

## 前三個原因

### 原因一：guided 本身是弱基準（偏差來源，最大）
- 證據：real-roster.ts:36 COUNTER、:85-86 迎敵排序、:92-94 剋制選卡。DelegateTactics.ts:5-10 注解寫「模擬也證明『迎敵選路』『優先剋制兵種』反而更差」，guided 用的正是這兩招。
- 改法：量測端 guided 改用 AI 的候選排序與最少兵選路；或報告註明「代打 vs 弱基準」。
- 影響：只動 real-roster.ts（untracked，不進 git）；49 格要全部重跑；遊戲規則與指紋不變。
- 信心：高（策略差異是事實）；落差大小為讀碼推測，需 A/B。

### 原因二：代打有換招、選目標的隱性優勢（讀碼推測）
- 證據：主戰法放不出時換戰法槽內其他招（BattleController.ts:1088、1096-1115）；技能統一瞄準最近敵軍（:1061）。guided 都沒有。
- 奧義方向不定：代打要過 IQ 閘門（:1067-1075），可能比 guided 少放。
- 改法：量測端 guided 加換招與目標；或消融只開/關 fallback 換招。
- 影響：幾乎所有有戰法的關卡。若改遊戲 AI，動委任段，相關測試有 DelegateTactics、DelegateWiring、DelegatePolicy、AutoPlay。
- 信心：中。

### 原因三：出陣時機不同，守城三檔最受影響（讀碼推測，方向不定）
- 證據：guided 在 turn 1 就因敵多於我出陣（real-roster.ts:80）；代打等交戰過半或快輸（DelegateTactics.ts:93-110；delegate-sortie.json 的 0.5／0.35 標暫定）。出陣讓全軍攻擊加倍（BattleController.ts:1117 附近）。
- 方向：guided 早出應對 guided 有利，與 23 vs 92 相反，解釋不了三檔落差，只能說明其他格的偏移。
- 改法：消融 delegate-sortie.json（enabled=false 即舊行為）；量測端 guided 用同門檻。
- 影響：一般與守城格的代打數字。改 data/ 規則檔要跑 rule-ver-fingerprint。信心：低到中。

## 反向因素（未列前三）
- 代打完全不帶虎符。DelegateTallyRelease.ts（PROG-2-1982）未接到 BattleController，只有自己的測試引用。代打因此低於應有水準，92 vs 23 的差距被低估。屬功能缺口。

## 對既有報告與下一步
- def-y5-autoplay-1231.md 的修法（三檔 lane 3 工兵→弓兵）只改關卡數據，未觸及上述任一項。若原因一成立，該修法可能在修量測偏差，應先重跑 guided 再判斷。
- v67 前建議：(1) 修 real-roster guided 後重跑 49 格；(2) 三檔 y6 做三個消融各 100 場；(3) 再決定是否動規則。虎符接線另案。
- 信心：檔:行事實高；原因二、三的方向中低，需實驗。

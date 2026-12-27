# 天下模式「玩家被圍頻率」三方案模擬（1230）

結論：甲（保底一次弱攻）讓第 2 年秋到第 3 年底的被圍率從乙的 45%（不惹事）拉到 100%，但每年次數仍只約 0.1～0.7；丙（只調 `pace.minSeasons` 到 0）在「不惹事」下每年只有約 0.27 次，沒有達到 0.5～1 的目標，只有偶爾出征時才到 0.5～0.9。

| 案-行為（各 200 局） | 第1～6年每年被圍次數（平均） | 6年合計 | 第一次被圍中位數 | 6年內從未被圍 | 來攻前三（占被圍） | 代打守住率（加權） |
|---|---|---|---|---|---|---|
| 甲-不惹事 | 0.00 / 0.34 / 0.72 / 0.14 / 0.36 / 0.07 | 1.67 | 第3年第4季 | 0% | 呂布 30%、吳 19%、南蠻 15% | 84.7% |
| 乙-不惹事（現狀） | 0.00 / 0.36 / 0.14 / 0.21 / 0.48 / 0.09 | 1.31 | 第3年第3季 | 32% | 呂布 38%、南蠻 17%、吳 14% | 86.2% |
| 丙-不惹事（pace=0） | 0.00 / 0.35 / 0.29 / 0.18 / 0.39 / 0.23 | 1.59 | 第3年第1季 | 24% | 呂布 31%、南蠻 20%、吳 15% | 87.6% |
| 甲-偶爾出征 | 0.00 / 0.44 / 0.77 / 0.73 / 0.76 / 0.50 | 3.33 | 第3年第4季 | 0% | 呂布 18%、吳 13%、南蠻 12% | 90.9% |
| 乙-偶爾出征（現狀） | 0.00 / 0.43 / 0.35 / 0.71 / 0.76 / 0.56 | 2.94 | 第3年第3季 | 10% | 呂布 19%、吳 12%、陶謙 12% | 91.1% |
| 丙-偶爾出征（pace=0） | 0.00 / 0.49 / 0.46 / 0.74 / 0.89 / 0.86 | 3.69 | 第3年第2季 | 5% | 呂布 15%、吳 14%、南蠻 12% | 91.8% |

做法
- 真流程：`GameSession` 新局、`setWorldTableOnForTest(true)`、每局 `setRandomSource(seed)`，24 季各呼叫一次真 `advanceSeason()`；守城用真 `pendingLordDefense()` 找戰事，結算用真 `recordLordWorldDefense()`。
- 四出身（原始碼 12 種裡無「四種」定義，我自選）：縉紳 gentry→豫州、商人 merchant→揚州、兵家 soldier→并州、僧 monk→交州（座位由 `playerSeatForOrigin` 得出）。
- 每案 200 局＝4 出身×50 局；種子 = 20261227 + k×7919 + 出身序號×104729（k=0..49）。三案同種子，比較是成對的。
- 不惹事：只換季。偶爾出征：每季 25% 機率出征一次（約每年 1 次），打隨機一個存活敵國的一座城（真 `_captureCity`），勝率假設 50%。
- 甲：若第 2 年秋（季 6）到第 3 年底（季 11）沒有任何諸侯打玩家的戰事，在季 11 結束時注入一場打玩家城的弱攻（攻方取與玩家城相鄰的敵國），守城檔＝`defense-tier-1`。
- 丙：`pace.minSeasons`＝`boldMinSeasons`＝0（只改這兩項，在記憶體中改，不改檔）。宣戰上限（`playerWarCap`）不變。
- 守城檔：依年份 `yearEndDefenseTierFor`（第1～2年 tier-1、第3～4年 tier-2、第5～6年 tier-3）。
- 代打守城：`tools_node/cloud-sim/defbat.ts`（由 real-roster.ts 改，遊戲 auto 模式、敵將覆寫為來犯君主），名冊 `scratchpad/roster/y6.json`，每（檔×敵將）100 場、種子 20261227，共 42 格；守城結果依此勝率擲骰，攻方戰損固定為攻方兵力 30%。

限制與假設
- 代打勝率是「單一名冊（y6）對所有年」，敵軍部隊用遊戲該檔的預設編制，沒有用來攻方的實際兵力；每格 100 場，勝率約 ±6 個百分點（95%）。
- 守城戰都假設在同一季結算（戰事不會因玩家沒打而被遺留）；未打的戰事依遊戲 6 季自動收兵（`GameSession`/`WorldRules.ts:380`）。
- 出征勝率 50%、目標隨機，沒有戰鬥模擬，也沒有改變交情（`playerRelation`）。
- 甲的保底是直接寫入一筆戰事紀錄（同 `withQaLordWar` 的做法），不是 AI 決策；遊戲裡還沒有這條規則。
- 丙的敏感度（各 100 局，不改檔）：`pace.minSeasons` 0～3、`boldAggression` 70/50/0、`war.loserRestSeasons` 0～6、個性 aggression 60/80/100、`maxOrders` 6，每年次數都停在 0.2～0.3，沒有達標。原因沒有逐項量測。
- 出身差異大：兵家（并州）被圍次數是縉紳（豫州）的約 3 倍（甲）到 10 倍（乙不惹事）。

關鍵程式（worktree `2175a24b3`）
- 新手緩衝與宣戰節奏：`assets/scripts/shared/lords/PlayerWarPace.ts:59`（`playerWarQuiet`）、`:22`（`playerWarCap`）、`:69`（`playerWarOpen`）。
- 諸侯決策是否選打玩家：`shared/lords/LordOptions.ts:86-106`（`rested`、`licking`、玩家分支）；執行時再核：`shared/lords/WorldRules.ts:241`。
- 來攻意願：`assets/resources/data/lord-brain.v1.json` 的 `pace`（`:71`）與個性；決策分數 `shared/lords/RuleBrain.ts:22`；只取前 `maxOrders`（`RuleBrain.ts:84`）。
- 守城：`core/systems/LordWarDefense.ts:26`（`pendingPlayerDefense`）；`core/managers/GameSession.ts:6513`（`pendingLordDefense`）、`:6499`（`recordLordWorldDefense`）。
- 年終守城檔：`core/systems/YearEndDefense.ts:31-33`。

產物：模擬腳本與原始結果在 `scratchpad/siege-sim/`（`sim.ts`、`final-*.jsonl`、`win.json`、`calA/calB/calL-*.jsonl` 敏感度）。未 commit、未推送、未出補丁。

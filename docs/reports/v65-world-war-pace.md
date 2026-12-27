擋

# v65（b3f0216c8e）來攻節奏驗收：舊的 RivalNations 路徑完全沒套規則

## 擋公開的原因
- `assets/scripts/core/systems/RivalNations.ts:341-351`：只看 `(atWar 或 交情≤-40) && 未結盟 && 機率`，沒有第一年、每年次數、不連兩季、交情>0 的檢查。
- `GameSession.ts:6390/6399` 直接把它打成對玩家的戰鬥（訊息是「向你宣戰」）。大地圖開關打開後照跑，之後 6409 行再跑天下決策層，兩條互不知道對方的次數。
- `playerWarOpen`（`shared/lords/PlayerWarPace.ts`）只有 `LordOptions.ts`、`WorldRules.ts`（決策層）在用。
- RivalNations.ts 與 1434115db4 相同：是舊行為沒被新規則接管，不是本次改壞。
- 可達性：不注入任何數值，開局對一家按宣戰（真 `declareWar`）就會違規。`atWar` 一旦成立，不會因時間解除。

## 實測（真 GameSession._tickRivals，各 8 種子 × 40 季；A=RivalNations、B=決策層）
| 情境 | A 次數 | B 次數 | 單一諸侯一年最多 | 全部合計一年最多 | 違規例 |
|---|---|---|---|---|---|
| 不注入 | 0 | 13 | 1 | 1 | 無 |
| 開局宣戰魏 | 12 | 9 | 3 | 3 | seed5 Y6S4(季23) A:dongzhuo 連兩季且今年第3次 |
| 開局宣戰魏呂董袁 | 54 | 10 | 3 | 5 | seed1 Y9S2(季33) A:yuan 連兩季；Y9S4(季35) yuan 今年第3次 |
| 注入交情-100 | 167 | 21 | 3 | 7 | seed1 Y8S2(季29) A:yuan 連兩季 |
| 注入 -40/-39/-20/-10 | 0 | 9~11 | 1 | 1 | 無 |
| 注入 +5 | 0 | 0 | 0 | 0 | 無 |

- 第一年來攻：各情境都是 0。但 A 路徑的程式沒有第一年守門，只能說本次沒抽到。
- 交情注入＝每季結算前把全部勢力 relation 改成該值，不動 atWar。-40 時 A=0 是因為還要過 `evaluateExpansion` 的判定（推論）。
- 決策層 B 單獨看：本次樣本內沒超限。
- 簡化：玩家兵 3000、糧 2000 每季固定；B 的守城戰一律記勝；直接呼叫 `_tickRivals`，不是十年整套玩法。

## 「一年最多」的實作意圖
讀碼是**單一諸侯**：`playerWarHistory` 依 `attackerId` 過濾。全部合計沒有上限。若使用者要的是合計，B 路徑也沒擋。

## 建議修法
大地圖開著時，A 的來攻要嘛關掉，要嘛過同一個 `playerWarOpen`，且兩條路徑共用來攻紀錄（A 目前不寫 worldWars，推不出歷史）。

## 依指示提早交回，未做
三種玩法十年多種子、年終守城欄、掠奪欄、③諸侯勢力分布、⑤存檔大小（`wt-w0`=1434115db4 已建好）。

## 重跑
`out/w65/zz_war_probe.test.ts` 複製到 `wt-w1/tests/`，`cd wt-w1; REPO=$PWD PROBE_OUT=/tmp/x.txt ../harness/ord.sh w65 zz_war_probe`（約 15 秒）。
此檔是第二版（兩個宣戰情境）；第一版注入情境改 mode 清單即可。原始輸出：`out/w65/probe.txt`、`probe2.txt`。

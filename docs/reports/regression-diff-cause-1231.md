# 十年回歸差異原因（r6／r9 vs v65，1231）

**結論**
1. 年 3 人口 +7.7% 的主因是民心「糧草足夠」+1→+3（CityEconomy.ts `MORALE_DELTA.foodEnough`）。r6 與 r9 都含此補丁（r6.patch :29234、r9.patch :29532，皆為 GameSession.ts 註解與 CityEconomy 常數）。單獨套這一行（v65 + foodEnough 3）在同 12 組上年 3 人口 +8.0%；r6 同 12 組只 +4.1%，兩者差 3.7 點，代表 r6 另有項目壓低年 3 人口，未查明（樣本只 3 種子）。
2. 兵力末值差異判定為亂數範圍內，未見系統性原因。同版（v65）種子 11～13 對 1～10：四出身平均差 +3.9%（gentry +3.8、merchant +1.1、soldier +2.7、monk +8.1）。r6 對 v65 的 10 種子配對差：平均 +3.7%，標準誤約 2.5，不顯著。
3. 單獨 morale +3 對兵力幾乎沒有影響（3 種子配對平均 −0.7%，12 組中 9 組完全相同）。所以兵力差異不是人口變動經由兵力路徑傳出，而是 r6 其他部分（RNG 序列）造成各種子獨立分歧，單種子差可達 ±20～50%。

**數字**
| 量測 | 值 |
|---|---|
| v65 種子 1～10 配對 r6 兵力差，逐出身平均 | gentry −4.7、merchant +9.6、soldier −1.5、monk +11.3（標準誤 4.5～6.0） |
| 同版種子 11～13 對 1～10，全體 | 2016 → 2095（+3.9%） |
| 年 3 人口，12 組，v65／morale-only／r6 | 90975／98226（+8.0%）／94720（+4.1%） |
| 年 3 人口，40 組，r6 對 v65 | +7.7%（沿用 r6 報告） |

**限制**
- 種子數少：morale-only 只 3 種子，同版對照只 3 種子；單種子 CV 約 12～15%。
- 未回退 r6 其他功能逐一找那 3.7 點的人口來源，也未做兵力逐功能回退（判定在雜訊內，未超出對照範圍）。
- 工具執行注意：從 bash 工具啟動的背景程序在工具呼叫結束後會被殺，需用 `setsid nohup`。`ten-year-regression.ts` 需 `TS_NODE_PROJECT=tsconfig.test.json`。

**做法**
- worktree：`/tmp/claude-0/s/975033254750/scratchpad/why2a`（v65＝fe7aeec738）、`why2b`（套 r9 patch，git apply 無 reject）、`why2c`（v65 只改 CityEconomy.ts `foodEnough` 1→3）。皆 detached，未 commit、未 push，遊戲原始碼未改動。
- 結果檔：`/tmp/claude-0/s/975033254750/scratchpad/nz/v65-s11-13.json`（同版對照）、`/tmp/claude-0/s/975033254750/scratchpad/mo/v65m-s1-3.json`（morale-only）。既有：`/tmp/claude-0/s/975033254750/scratchpad/r65/out.json`（v65 1～10）、`/tmp/claude-0/s/975033254750/scratchpad/r66/out.json`（r6 1～10）。
- 未跑 why2b（r9）的十年回歸；r9 與 r6 的 morale 項相同，其餘差異未在此量測。

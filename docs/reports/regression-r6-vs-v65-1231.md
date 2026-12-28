# 十年回歸：r6 vs v65（基底 fe7aeec738）
結論：卡死 0、例外 0、破產 0、負糧 0；40 組（4 出身×10 種子）兩版皆走完 10 年（40 季）。未開 RG_BEHAV。銀末值兩版相同；年 3 人口 +7.7%；兵力末值 3 個出身差 >5%（⚑）。

| 出身 | 銀末值 A/B | 糧淨收入 A/B (Δ%) | 兵力末值 A/B (Δ%) | 城數 A/B |
|---|---|---|---|---|
| gentry | 2455 / 2455 | 7775 / 7999 (+2.9) | 2180 / 2050 (-5.9) ⚑ | 2 / 2 |
| merchant | 2605 / 2605 | 7950 / 8107 (+2.0) | 1891 / 2053 (+8.5) ⚑ | 2 / 2 |
| soldier | 2345 / 2345 | 8208 / 8233 (+0.3) | 2040 / 2001 (-1.9) | 3 / 3 |
| monk | 2325 / 2325 | 8365 / 8027 (-4.0) | 1953 / 2142 (+9.7) ⚑ | 2 / 2 |
| 全體 | 2433 / 2433 | 8075 / 8092 (+0.2) | 2016 / 2061 (+2.3) | 2.3 / 2.3 |

年 3 全體人口 90952 / 97932 (+7.7%) ⚑；年 1、5、10 人口差 0.4 至 1.0%。

嫌疑（未驗證）：
- 年 3 人口：assets/scripts/core/systems/CityEconomy.ts、DailySubsidy.ts、YearEndSettlement.ts（補丁內改動）。
- 兵力：assets/scripts/core/systems/LordWarDefense.ts、GameSession.ts；或 assets/resources/data 改動使亂數序列錯位。
- 本量測對銀不靈敏：銀淨收入 40 組皆 1705，sieges 恆為 9.0。

方法：worktree scratchpad/q65（v65）、scratchpad/q66（套 r6，sha256 ea567f8d，--3way 無衝突）；tools_node/cloud-sim/ten-year-regression.ts run，RG_CONCURRENCY=1，兩版各一程序並行。首次因 parts 目錄共用互相覆寫而中止，已分目錄重跑。

# 領獎途中關頁修正 v2（底 stack-1228-b a7d55c6ccf，已含 E 的 battle-resume-fix）

**結論：接續開關開著時，已結算編號和獎懲一次落盤，最多壓 5 秒。開關關著時行為和沒打這支一樣。沒實機。**

補丁：`docs/patches/battle-resume-claim-fix-1228b.patch`
改到的檔：
- `assets/scripts/core/managers/GameSession.ts`
- `assets/scripts/core/managers/ServiceLoader.ts`
- `assets/scripts/core/systems/BattleResumeHeldBack.ts`（新檔。**`.meta` 沒附，請本機產**）
- `tests/BattleResume.test.ts`、`tests/FirstBattleTickets.test.ts`

## 行為
- 開關關著：不壓、不等別的呼叫，`save()` 照寫。
- 開關開著：結算期間 `save()` 只記下「有人要存」，結算完寫一次。
- **5 秒上限**（`battleSaveHoldMs`）：到了就放行並存一次，之後照常寫。這種情況下檔案可能只有半套（回到修正前的行為）。
- 重複呼叫同一場：最多等第一次 5 秒。
- 結算丟例外：放行，期間被壓住的存檔照樣補寫。
- 逾時後才回來的舊結算，只能解自己那次，不會解掉下一場的。
- 讀檔（`applySnapshot`）解除壓制。
- `lastBattleClaimId` 暫不上傳：伺服器部署含該欄位的白名單後，清空 `BattleResumeHeldBack.ts` 的陣列。

## `_recordBattle` 的提早 return（逐條）
| 出口 | 放行 |
|---|---|
| 同一場已結算（編號相同） | 在壓住之前就返回，不需放行 |
| 名冊裡沒有可結算的武將 | 返回前 `_releaseSaves` |
| 正常結尾 | `_releaseSaves` 後才發事件、返回 |

函式內其他 `return` 都在回呼裡，不是函式出口。丟例外走外層 `catch`。

## 測試
- 新增：逐存檔點檢查（勝敗×有無主將、併發呼叫）、開關關著照存、結算卡住後仍寫得進去、丟例外補寫、舊結算不解下一場、暫不上傳。
- 全測 23618 過、5 紅。乾淨的 a7d55c6ccf 是 23612 過、同樣 5 紅（版內政策檔、四條圖檔類）。
- tsc、RULE_VER 指紋通過；型別全檢同乾淨底。

## 還在的缺口
- 丟例外時記憶體留半套（編號＋部分獎懲），之後會寫出去、重打被擋。建議見下。
- 原結算失敗或超時，重複呼叫仍回「成功」，暫存可能被清（和修正前相同）。
- 超時後舊結算回來，仍會改記憶體（讀過別的檔也一樣）。
- 結算之後才做的寫入（俘虜非同步寫入、畫面層領獎）不在範圍。

## 建議（沒做、沒驗）：丟例外留半套的便宜修法
丟例外且還在 5 秒內時，磁碟上仍是結算前的檔（因為中途都沒寫）。
`recordBattle` 的 `catch` 改呼叫現有的 `reportSessionLoad(false)`（停止存檔），並跳「請重新開啟遊戲」。
重開讀到結算前的檔，暫存還在，接回重結算一次。約十行加一個提示字。
代價：停存期間其他 `save()` 會丟例外，要確認呼叫端受得了；超過 5 秒已放行的那種救不到。

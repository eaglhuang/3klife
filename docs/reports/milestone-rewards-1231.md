# 戰績里程碑獎勵：現況盤點（1231）

基準：fbad04cdd9 + r13 補丁（worktree ../mile，已套用，暫存基準 commit b2a708aea1，未推送）。本報告只列事實與取捨，不含實作。

| 里程碑 | 目前實際發放 | 接得上的現成系統（檔:行） | 缺什麼 | 舊存檔補發 |
|---|---|---|---|---|
| 百人斬 KILL_100 | 戰法筆記 ×1（經 reward.claim，BUNDLE_MILESTONE_KILL_100，grantKey 冪等）。套件另含 item-weather-rain ×1，表格沒寫 | GameSession.ts:4983-4999（_claimMilestoneNotes）；reward-config.json:27 | 表格與套件不一致（天氣道具），需企劃裁定 | 舊存檔已達成者不會再觸發（newMilestones 只含新達成）。grantKey 冪等，補發可安全重送，但需額外判斷哪些武將從未領過，現有欄位無法區分 |
| 千人斬 KILL_1000 | 戰法筆記 ×3（同上，reward-config.json:34）；稱號 TITLE_KILL_1000_PLACEHOLDER 沒發 | 戰法筆記已接；稱號無接點 | 找不到武將稱號欄位或發放介面（grep 無 titles 欄位；LineageTitles.ts:18 為傳承門檻推導值，非獎勵存放處）。稱號名稱與顯示位置待企劃 | 稱號無法用既有欄位判斷「已發」，不能補發 |
| 萬人斬 KILL_10000 | 虎符品質提升：沒發（只有表格，MilestoneRewards.ts:30） | 虎符卡品質存在 _tallyCards[uid].quality（GameSession.ts:4129、5866）；突破只改星級（TigerTallyBreakthrough.ts:60-76），無品質升級函式 | 沒有「升一級」的規則與函式；品質是卡片屬性，發後無法從既有欄位分辨是否已發 | 不能保證不重發，依規則不做 |
| 萬人斬 英靈牆動畫 | 沒發 | 全 repo 只有 MilestoneRewards.ts 提到，無對應 UI 或動畫系統 | 整個系統不存在 | 不適用；發空獎勵違反規則，不做 |
| 不敗神話 UNDEFEATED_50 | 隱藏白因子 gene_hidden_undefeated（已發） | awakenHiddenFactors，HiddenFactorAwakening.ts:21-26；GameSession.ts:12021-12026；gene-dictionary.json:244 | 無 | 舊存檔：只在 newMilestones 時寫入，已達成者不補。但可用武將 genes 陣列判斷（已有欄位，且函式本身已去重），可安全補發 |
| 守護之壁 GUARDIAN_WALL | 隱藏白因子 gene_hidden_iron_wall（已發，同上路徑） | 同上 | 無（字典已有 3 個因子） | 同上，可用 genes 判斷補發 |
| 修羅 ASURA | 隱藏紅因子 gene_hidden_killing_intent（已發，同上路徑） | 同上 | 紅色標 provisional（MilestoneRewards.ts:22） | 同上，可用 genes 判斷補發 |

## 取捨

1. 「已發」判斷可用既有欄位的只有隱藏因子（genes，已去重）。戰法筆記靠伺服器端 grantKey，客端無法自行判斷；稱號與虎符品質沒有可用欄位。
2. 舊存檔補發有兩條可行路：(a) 隱藏因子：遍歷全部武將，對 battleRecord.milestones 中已有且 genes 缺該因子者補上，無需新欄位；(b) 戰法筆記：補發需要伺服器端一次性遷移，不宜由客端無條件發。
3. 千人斬稱號、萬人斬虎符品質與英靈牆動畫缺接點，需企劃／PM 裁定規格後才能做。
4. 萬人斬虎符品質是否為「升一級」或「指定品質」，影響規則與冪等設計，需裁定。

## 待裁定

- 百人斬套件是否保留天氣道具（表格 vs 套件不一致）。
- 稱號的存放欄位與顯示位置。
- 虎符品質提升的規則與冪等方式。
- 英靈牆動畫是否要先做系統。
- 隱藏因子舊存檔補發是否同意（以 genes 判斷，無新欄位）。

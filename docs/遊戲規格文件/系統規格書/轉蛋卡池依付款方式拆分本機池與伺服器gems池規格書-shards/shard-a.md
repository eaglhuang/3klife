<!-- doc_id: doc_spec_1659 -->
# 轉蛋卡池依付款方式拆分本機池與伺服器 gems 池規格書（GCH-15，分片索引） — 1–4 為什麼拆池、拆分對照、各池保底與累計、價格

> 這是 `轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md` 的「1–4 為什麼拆池、拆分對照、各池保底與累計、價格」分片。完整索引見 `docs/遊戲規格文件/系統規格書/轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md`。

<!-- spec_id: GCH-15 -->
# 轉蛋卡池依付款方式拆分本機池與伺服器 gems 池規格書

> 狀態：**已實作，回寫規格**（PROG-2-12529）。拆池已在 PR #5051（master 737f210f，卡 PROG-2-12524～12528）合併上線；本文件依合併後的程式回寫，不是草案。
> 來源決定：使用者 2026-12-20 08:19 選「伺服器自己算保底」、09:01 選「收 gems 的轉蛋池改由伺服器抽」、09:03 選「拆成兩個池」。
> 母規格：獎勵框架 doc_spec_1186（第 11～12 章）；抽取引擎 doc_spec_0462；抽卡伺服端紀錄 doc_spec_0469；伺服器 doc_spec_1608～1621、doc_spec_1654。

## 1. 為什麼拆池

銅錢與抽卡券只存在玩家本機，伺服器扣不到；gems（靈玉）是付費貨幣，只能由伺服器入帳與扣款。同一個畫面池如果兩種付款方式共用一組保底，伺服器就無法自己算保底，本機也能改保底。所以**同一個畫面池依付款方式分成兩個獎池，保底與累計各算各的**。

Unity 對照：像同一個商店按鈕底下掛兩個不同的 ScriptableObject 池，按銅錢走本機 `Random`，按靈玉則只送「我要抽哪池幾抽」給伺服器，價格、機率、保底、亂數全在伺服器。

## 2. 拆分對照

設定檔：`assets/resources/data/gacha-reward-pools.json` 的 `currencyPools`（畫面池＋付款貨幣 → 獎池）。

| 畫面池 | 付款貨幣 | 獎池 | 誰抽 | 命令級別 |
|---|---|---|---|---|
| 名將召喚 `GENERAL_STANDARD_01` | 銅錢 `bronze` | `POOL_GENERAL_MAIN` | 本機抽，伺服器重演比對 | B |
| 名將召喚 `GENERAL_STANDARD_01` | 靈玉 `gems` | `POOL_GENERAL_GEMS` | 伺服器抽 | A |
| 紅顏召喚 `support-pool` | 抽卡券 `tickets` | `POOL_HEROINE_TICKET` | 本機抽，伺服器重演比對 | B |
| 紅顏召喚 `support-pool` | 靈玉 `gems` | `POOL_HEROINE` | 伺服器抽 | A |
| 教官池 `mentor-pool` | 連線券 `mentorTickets` | `POOL_SUPPORT` | 不拆，維持原樣 | B |

- 沒列在 `currencyPools` 的貨幣照 `legacyPoolIds` 對應。
- 兩個拆出來的池內容相同（項目、等階機率、UP 分配、規則），只有保底與累計計數的 key 不同。
- 級別由 `CommandTier.tierOf` 依配表包查獎池幣別判定：不收付費貨幣才是 B；查不到獎池一律當 A（寧可要求連線）。

## 3. 各池保底與累計

數值來自 doc_spec_1186 §12.3（PM 設計值），拆池沒有改數值。軟保底從「開始」那一抽起機率漸升，硬保底到次數必出。

| 獎池 | SR 軟保底起點／硬保底 | SSR 軟保底起點／硬保底 | 保底 key | 累計 key（每 200 抽可兌換一次） |
|---|---|---|---|---|
| `POOL_GENERAL_MAIN` | 6／10 | 50／90 | `gacha.general.sr`、`gacha.general.ssr` | `gacha.general.pulls`、`gacha.general.exchanged` |
| `POOL_GENERAL_GEMS` | 6／10 | 50／90 | `gacha.general_gems.sr`、`gacha.general_gems.ssr` | `gacha.general_gems.pulls`、`gacha.general_gems.exchanged` |
| `POOL_HEROINE_TICKET` | 3／5 | 30／50 | `gacha.heroine_ticket.sr`、`gacha.heroine_ticket.ssr` | `gacha.heroine_ticket.pulls`、`gacha.heroine_ticket.exchanged` |
| `POOL_HEROINE` | 3／5 | 30／50 | `gacha.heroine.sr`、`gacha.heroine.ssr` | `gacha.heroine.pulls`、`gacha.heroine.exchanged` |

累計規則：

1. 保底與累計**只在自己的池裡累加**，銅錢抽不會推進 gems 池的保底，反之亦然。
2. 本機池（B 級）的計數存在本機存檔；伺服器重演每一筆 `reward.roll` 時，也用伺服器自己的 `reward_pity` 表從頭累計，不採用客戶端報上來的值（PROG-2-12525）。
3. gems 池（A 級）的計數只存在伺服器 `reward_pity` 表；本機只顯示伺服器回傳的值。
4. 紅顏池混付：手上的券不夠一次抽數時，有幾張券先用券池抽幾抽，其餘抽數用 gems 池抽，兩邊保底各算各的；券會真的扣（拆池前混付只扣 gems、不扣券，一併修正）。

## 4. 價格

獎池新欄位 `price`：付款貨幣 → `{ single, ten }`。伺服器照配表包裡的價格收費，不信任客戶端報價。

| 獎池 | 單抽 | 十連 |
|---|---|---|
| `POOL_GENERAL_GEMS` | 150 gems | 1500 gems |
| `POOL_HEROINE` | 150 gems | 1500 gems |

- 這組價格與畫面池 `gacha-main-pools.json` 的 `singleCost`／`tenCost` 相同，由 `tests/GachaPriceConsistency.test.ts` 鎖住，兩邊要一起改。
- **暫定值**：十連沒有折扣。已列入和總PM 一起 review 的暫定參數清單，定案前不改。

<!-- doc_id: doc_spec_1660 -->
# 轉蛋卡池依付款方式拆分本機池與伺服器 gems 池規格書（GCH-15，分片索引） — 5–7 gems 池伺服器流程、伺服器欄位、對舊紀錄的影響

> 這是 `轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md` 的「5–7 gems 池伺服器流程、伺服器欄位、對舊紀錄的影響」分片。完整索引見 `docs/遊戲規格文件/系統規格書/轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md`。

## 5. gems 池的伺服器流程

端點 `POST /api/v1/cmd`，命令 `reward.roll`（A 級）。

1. **綁定門檻**：訪客帳號未綁定（權杖 `lnk` 不是 1）時，Worker 直接回 E795，不進 PlayerAuthority（SRV-06 §5.1.1、PROG-2-11862）。
2. **負餘額鎖**：任一付費貨幣為負（例如退款扣回後）回 E726，鎖住付費功能。
3. **參數**：只收 `poolId`、`count`、`grantKey`、`source`，多帶任何欄位（例如價格、保底）回 E103。另帶 `idemKey` 與 `configVer`。
4. **驗證**（`ServerGacha.planServerRoll`，純函式）：配表版本查不到 E703；找不到獎池 E320；池不收 gems 回 E105（請在本機抽）；`count` 不是 1～10 的整數 E324；池沒有 gems 價格 E105。
5. **先算後扣**：用伺服器產生的 32 bytes 隨機種子與伺服器保底跑 `rollPool`，算好結果後才扣 gems；餘額不足回 E301，什麼都不寫。
6. **寫入**：扣款成功才寫回 `reward_pity` 與抽取紀錄 `server_grant`。同一個 `grantKey` 用過回錯；同一個 `idemKey` 重送回原結果（idempotency 表）。
7. **回傳**：`{ grantKey, poolId, count, spent: { gems }, items[{ entryId, tier, effect }], pities, counters, tallies, balance: { gems } }`，並附 `/gachaWallet/gems` 的 delta。`counters` 是本池抽後的保底、累計、已兌換計數（PROG-2-12541），客戶端照它鏡像。
8. **限定池**（PROG-2-12541）：本期焦點由伺服器時間算（第 11.1 節），客戶端不能指定；還沒到輪替起算時刻回 E322。

遊戲端（PROG-2-12528）：

- `RewardGachaPort` 依付款貨幣選獎池；付款是 gems 且有伺服器連線時呼叫 `ServerLink.serverRoll`，本機不抽、不扣 gems。
- 伺服器抽到的項目用本機命令 `reward.applyServerRoll`（C 級，只在本機）入帳：武將入冊、重複轉換照舊；本機 gems 對齊伺服器餘額；保底顯示伺服器的值；同 `grantKey` 不重複入帳。
- 連不上伺服器：提示「要連線才能用 gems 抽」，本機什麼都不動。
- 沒設伺服器的純單機版（公開試玩版）照舊本機抽。
- 命令批次 `/api/v1/commands` 收到 gems 池的 `reward.roll` 一律拒收（A 級要在伺服器執行）。

## 6. 伺服器欄位

PlayerAuthority（每位玩家一個 Durable Object）新增兩張表：

| 表（遷移版本） | 欄位 | 用途 |
|---|---|---|
| `reward_pity`（v3） | `counter_key` TEXT 主鍵、`value` INTEGER | 伺服器自己算的保底與累計計數；本機池重演與 gems 池抽取共用，key 不重疊 |
| `server_grant`（v4） | `grant_key` 主鍵、`pool_id`、`count`、`cost_gems`、`seed_hex`、`config_ver`、`items_json`、`created_at` | 每一次 gems 池抽取：扣多少、用哪顆種子、抽到什麼；天命兌換也寫一列（count 0、cost 0、items 記兌換對象）；給客戶端入冊與日後稽核 |

另用 DO 的 meta 表記 `legacy_pity:<poolId>`：該池舊保底已收過（第 11.3 節），不再收第二次。

本機池的重演（PROG-2-12525）：`reward.roll` 列為必重演（不抽樣），沒附 `localResultHash` 也照樣重演；目前只記錄不一致（E700）、不改玩家帳；重演不了時保底維持伺服器的值。

## 7. 對舊紀錄的影響

1. 拆池前的舊保底存檔由一次性轉換 `migrateLegacyPity` 搬進本機：名將池進 `POOL_GENERAL_MAIN`；**紅顏池進 `POOL_HEROINE`、限定池舊天命值進 `POOL_LIMITED`**（`legacyPityPools` 覆蓋 `legacyPoolIds`，2026-12-20 兩輪裁定，PROG-2-12542），第一次用伺服器抽那個池前再交給伺服器（第 11.3 節），不歸零。
2. 名將 gems 池的保底與累計**從 0 開始**，由伺服器算。
3. 拆池前的 gems 抽取都在本機發生，伺服器沒有紀錄，`server_grant` 只從上線後開始記。

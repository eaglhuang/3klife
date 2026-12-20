<!-- doc_id: doc_spec_1660 -->
# 轉蛋卡池依付款方式拆分本機池與伺服器 gems 池規格書（GCH-15，分片索引） — 5–10 gems 池伺服器流程、伺服器欄位、對舊紀錄的影響、待決事項、測試、程式位置

> 這是 `轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md` 的「5–10 gems 池伺服器流程、伺服器欄位、對舊紀錄的影響、待決事項、測試、程式位置」分片。完整索引見 `docs/遊戲規格文件/系統規格書/轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md`。

## 5. gems 池的伺服器流程

端點 `POST /api/v1/cmd`，命令 `reward.roll`（A 級）。

1. **綁定門檻**：訪客帳號未綁定（權杖 `lnk` 不是 1）時，Worker 直接回 E795，不進 PlayerAuthority（SRV-06 §5.1.1、PROG-2-11862）。
2. **負餘額鎖**：任一付費貨幣為負（例如退款扣回後）回 E726，鎖住付費功能。
3. **參數**：只收 `poolId`、`count`、`grantKey`、`source`，多帶任何欄位（例如價格、保底）回 E103。另帶 `idemKey` 與 `configVer`。
4. **驗證**（`ServerGacha.planServerRoll`，純函式）：配表版本查不到 E703；找不到獎池 E320；池不收 gems 回 E105（請在本機抽）；`count` 不是 1～10 的整數 E324；池沒有 gems 價格 E105。
5. **先算後扣**：用伺服器產生的 32 bytes 隨機種子與伺服器保底跑 `rollPool`，算好結果後才扣 gems；餘額不足回 E301，什麼都不寫。
6. **寫入**：扣款成功才寫回 `reward_pity` 與抽取紀錄 `server_grant`。同一個 `grantKey` 用過回錯；同一個 `idemKey` 重送回原結果（idempotency 表）。
7. **回傳**：`{ grantKey, poolId, count, spent: { gems }, items[{ entryId, tier, effect }], pities, balance: { gems } }`，並附 `/gachaWallet/gems` 的 delta。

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
| `server_grant`（v4） | `grant_key` 主鍵、`pool_id`、`count`、`cost_gems`、`seed_hex`、`config_ver`、`items_json`、`created_at` | 每一次 gems 池抽取：扣多少、用哪顆種子、抽到什麼；給客戶端入冊與日後稽核 |

本機池的重演（PROG-2-12525）：`reward.roll` 列為必重演（不抽樣），沒附 `localResultHash` 也照樣重演；目前只記錄不一致（E700）、不改玩家帳；重演不了時保底維持伺服器的值。

## 7. 對舊紀錄的影響

1. 拆池前的舊保底存檔由一次性轉換 `migrateLegacyPity` 依 `legacyPoolIds` 搬進本機池：名將池進 `POOL_GENERAL_MAIN`，紅顏池改對到 `POOL_HEROINE_TICKET`。
2. gems 池的保底與累計**從 0 開始**，由伺服器算。舊存檔裡用靈玉抽過的次數不會帶進 gems 池。
3. 拆池前的 gems 抽取都在本機發生，伺服器沒有紀錄，`server_grant` 只從上線後開始記。

## 8. 待決事項

以下是讀程式時看到、尚未有決定的地方，需要企劃或使用者確認：

- **Q-GCH15-01 限定池**：限定召喚 `limited-pool` 只收 gems，但不在 `legacyPoolIds`／`currencyPools` 裡，仍走舊抽取引擎在本機扣 gems。是否也改由伺服器抽，或在上線伺服器版前先關閉？
- **Q-GCH15-02 gems 池的 200 抽兌換**：gems 池會累計 `*_gems.pulls`／`gacha.heroine.pulls`，但兌換 `redeem` 與累計顯示 `tally` 只查本機池，玩家目前用不到 gems 池的累計。要不要開伺服器端兌換，或把兩池累計合併計算？
- **Q-GCH15-03 拆池前已轉換過的紅顏保底**（推論，待確認）：轉換以畫面池為單位只做一次。若某個存檔在拆池前已把紅顏池舊保底轉進 `POOL_HEROINE`（`gacha.heroine.*`），拆池後這份本機計數不會再搬到券池，也不會被伺服器採用。需確認是否已有玩家存檔處在這個狀態（公開試玩版）。
- **Q-GCH15-04 價格**：單抽 150、十連 1500 為暫定，十連是否給折扣，待和總PM 的參數 review 一起定。

## 9. 測試

已合併的測試（以這些為準）：`tests/GachaPoolSplit.test.ts`、`tests/GachaPriceConsistency.test.ts`、`tests/GachaServerRoll.test.ts`、`tests/RewardRollOutput.test.ts`、`tests/RewardTierContext.test.ts`、`server-cf/test/gacha-server.test.ts`、`server-cf/test/replay-reward.test.ts`。

## 10. 程式位置

- 獎池設定：`assets/resources/data/gacha-reward-pools.json`
- 依貨幣選池：`assets/scripts/core/gacha/RewardGachaPull.ts`、`LocalGachaApi.ts`、`shared/reward/RewardRoster.ts`（`currencyPoolIdsOf`）
- 價格：`shared/reward/RewardConfig.ts`（`poolPriceOf`）
- 級別：`shared/api/CommandTier.ts`
- 伺服器抽：`server-cf/src/commands/ServerGacha.ts`、`server-cf/src/do/PlayerAuthority.ts`（`serverRoll`）
- 重演：`server-cf/src/commands/RewardReplay.ts`、`ReplayRunner.ts`
- 表結構：`server-cf/src/do/schema.ts`（v3、v4）
- 舊保底轉換：`migrateLegacyPity`

<!-- doc_id: doc_spec_1661 -->
# 轉蛋卡池依付款方式拆分本機池與伺服器 gems 池規格書（GCH-15，分片索引） — 8–11 待決事項、測試、程式位置、裁定後新增的伺服器流程

> 這是 `轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md` 的「8–11 待決事項、測試、程式位置、裁定後新增的伺服器流程」分片。完整索引見 `docs/遊戲規格文件/系統規格書/轉蛋卡池依付款方式拆分本機池與伺服器gems池規格書.md`。

## 8. 待決事項

原四題已於 2026-12-20 定案（總PM 信，使用者回「都對，照改」）：

- **Q-GCH15-01 限定池**：改由伺服器抽、扣款（第 2、11.1 節）。
- **Q-GCH15-02 gems 池的 200 抽兌換**：改由伺服器扣資格、驗目標（第 3、11.2 節）。
- **Q-GCH15-03 舊紅顏保底**：搬到伺服器的紅顏 gems 池，不歸零（第 7、11.3 節）。
- **Q-GCH15-04 價格**：靈玉十連 1350（第 4 節）。

還留著的：

- **Q-GCH15-05 舊限定池天命值**：裁定只提紅顏池，限定池舊引擎的天命值沒有搬；有伺服器時限定池的天命額度從 0 起算。要不要也搬？
- **Q-GCH15-06 拆池當天已轉到券池的存檔**：#5051 合併後（12/20 11:23）到本次實作前，第一次打開轉蛋畫面的存檔已把紅顏舊保底轉到券池，轉換每池只做一次，這些存檔的紅顏 gems 池從 0 起算。只影響當天的測試存檔，是否要補救待確認。
- **Q-GCH15-07 匯入截斷值**：保底截在硬保底前一抽、累計截在兌換門檻前一抽，列入和總PM 的參數 review。

## 9. 測試

已合併的測試（以這些為準）：`tests/GachaPoolSplit.test.ts`、`tests/GachaPriceConsistency.test.ts`、`tests/GachaServerRoll.test.ts`、`tests/RewardRollOutput.test.ts`、`tests/RewardTierContext.test.ts`、`server-cf/test/gacha-server.test.ts`、`server-cf/test/replay-reward.test.ts`。裁定後新增：`tests/GachaServerDecisions.test.ts`、`server-cf/test/gacha-server-decisions.test.ts`。

## 10. 程式位置

- 獎池設定：`assets/resources/data/gacha-reward-pools.json`
- 依貨幣選池：`assets/scripts/core/gacha/RewardGachaPull.ts`、`LocalGachaApi.ts`、`shared/reward/RewardRoster.ts`（`currencyPoolIdsOf`）
- 價格：`shared/reward/RewardConfig.ts`（`poolPriceOf`）
- 級別：`shared/api/CommandTier.ts`
- 伺服器抽：`server-cf/src/commands/ServerGacha.ts`、`server-cf/src/do/PlayerAuthority.ts`（`serverRoll`）
- 重演：`server-cf/src/commands/RewardReplay.ts`、`ReplayRunner.ts`
- 表結構：`server-cf/src/do/schema.ts`（v3、v4）
- 舊保底轉換：`migrateLegacyPity`
- 輪替：`shared/reward/RewardConfig.ts`（`rotationFocusOf`、`withRotation`）
- 兌換與舊保底匯入：`server-cf/src/commands/ServerGacha.ts`（`planServerRedeem`、`planLegacyPityImport`）

## 11. 裁定後新增的伺服器流程（2026-12-20）

### 11.1 限定池輪替（PROG-2-12531）

- `POOL_LIMITED` 的 `rotation`：`anchorMs`、`periodDays` 與名單（`rosterRef: gacha.limited.rotation`），與 `limited-pool-schedule.json` 的 `rotations` 相同，測試鎖住。
- 本期焦點＝名單第 floor((現在 − anchorMs) ÷ 週期) 位（輪完從頭）。`withRotation` 把焦點武將的項目歸入 SSR 的 up 群組（SSR 中 70%），其餘歸 normal。
- 名單上的武將在限定池一律算 SSR（畫面寫「限定 SSR」）；一般 SSR、SR、R 用男將名冊，排除名單上的武將。
- 遊戲端：有伺服器時 `RewardGachaPort` 接手限定池（只收靈玉，改問伺服器）；機率說明照排程焦點拆 UP／一般 SSR。

### 11.2 gems 池天命兌換（PROG-2-12531）

`reward.pity.redeem`（A 級）：參數 `poolId`、`grantKey`、`targetId`（可加 `counterKey`）。只收 gems 池；資格不足 E323；目標不是本池 SSR 回 E320；成功把已兌換次數 +1，回 `counters`，寫 `server_grant`。遊戲端把 `counters` 用 `reward.applyServerRoll` 鏡像到本機，武將照舊由天命商店入冊。

### 11.3 舊保底匯入（PROG-2-12532）

`reward.importLegacyPity`（A 級，只在伺服器執行）：參數 `poolId`、`counters`。只收標 `acceptsLegacyPity` 的 gems 池（目前 `POOL_HEROINE`）；每池只收一次；伺服器已在這池抽過就不寫；伺服器已有值的 key 不覆蓋；保底截在硬保底前一抽、累計截在兌換門檻前一抽，已兌換次數不收。遊戲端在每輪遊戲第一次用靈玉抽紅顏池前送一次（本機計數都是 0 就不送）；連不上就不抽、下次再送。

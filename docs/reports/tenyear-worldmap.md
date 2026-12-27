# 大地圖打開十年測試與來攻頻率（20261228-0010 第 3 項；底 1c751e7f6d）
## 開關
- `assets/resources/data/world-city-start-owner.v1.json` 的 `worldTableOn`（預設 false），讀取在 `assets/scripts/core/world/CityStartOwners.ts` `worldTableOn()`；預覽另可用 `?worldTableOn=1`。
- 測試內用 `TEN_MAP=1` 改記憶體中的物件，正式資料檔沒動。`TEN_REL=n`＝測試注入交情（每季結算前把所有諸侯改成 n），`TEN_SEED` 換種子。
## 結果
- 十年（預設）PASS；十年 `TEN_MAP=1` PASS（40 季、0 錯、不卡）；tsc 0。諸侯彼此戰事約 47～52 筆，對玩家宣戰 0。
## 來攻來源（現況有四條，只有第一條看交情）
1. 諸侯進攻（自動結算）：`core/systems/RivalNations.ts:341-343`，交情 ≤-40 或交戰中才打。
2. 南蠻掠奪：`core/systems/RivalPlayerEvents.ts:125`，每 6 季一次，不看交情（首次第 2 年秋）。
3. 年終守城：`ui/scenes/LobbyScene.ts:9665`，最強非同盟鄰國來攻，不看交情；第 2～10 年每年 1 次。
4. 天下決策層：`core/world/WorldLordSeason.ts:84` 把 `playerRelation` 固定 0，`shared/lords/LordOptions.ts:105` 要 ≤-30，所以永遠不打玩家。
## 十年實跑（真流程，每區間 3 種子；只算第 1 條）
| 注入交情 | 十年次數 | 單年最多 | 超上限年數/10 | 連兩季次數 | 第一年 |
|---|---|---|---|---|---|
| -60 | 18 / 15 / 26 | 4 / 4 / 8 | 3 / 2 / 6 | 6 / 4 / 11 | 0 |
| -10 | 0 / 0 / 0 | 0 | 0 | 0 | 0 |
| 30 | 0 / 0 / 0 | 0 | 0 | 0 | 0 |
- 不注入（交情自然回歸、種子 20261227）：第 1 條 0 次；掠奪 6 次（Y2S3、Y4S1…Y10S1）；年終守城 9 次。
## 量測（`tests/InvasionFrequency.ts`，200 種子×10 年，兵力 1500／5400；掠奪另計）
| 交情 | 未交戰：次/年、超上限年、連兩季/局 | 交戰中：次/年、超上限年、連兩季/局 |
|---|---|---|
| -100、-60 | 1.43、23%、4.7 | 同左 |
| -40、-39、-20 | 0、0%、0 | 約 1.4、23%、4.6～4.8 |
| -19 | 0、0%、0 | 約 1.4、42%（上限 1）、4.5～4.7 |
| -10、0、1、30、80 | 0、0%、0 | 0、0%、0 |
- 單年最多 8 次；第一年 0 次。注入 -40 實際不打：先回歸 2 點變 -38 才判定。
## 逐條判定（次數按「諸侯合計」算；若總PM指單一諸侯要重量）
- 待修：-20 以下一年最多 2 次。超過（`RivalNations.ts:343` 各家各自擲骰，沒有全局上限）。
- 待修：-19～0 最多 1 次。交戰中的 -19 會超過（`RivalNations.ts:341` `atWar` 直接算敵對；`atWar` 只在滅國時解除）。
- 待修：大於 0 不來。第 1 條符合；掠奪與年終守城照來（`RivalPlayerEvents.ts:125`、`LobbyScene.ts:9665`）。
- 第一年不來：量測與實跑都是 0，但程式沒有明文保護（待修：加年份判斷，`GameSession.ts:6370` `_tickRivals`）。
- 待修：不連兩季。沒有任何限制（同 `GameSession.ts:6381` 迴圈）。
- 待修：大地圖的諸侯宣戰打不到玩家（第 4 條）；守城戰流程因此只能靠 QA 參數觸發。
## 要總PM 定
- 掠奪與年終守城算不算「來攻」、要不要併入同一個年度額度。
## 改動（未 commit）
- `tests/TenYearPlayDriver.ts`、`tests/TenYearPlay.test.ts`（預設行為不變；頻率只印不斷言）、新增 `tests/InvasionFrequency.ts`。
- 跑法：`TEN_YEAR=1 TEN_MAP=1`。原始資料在本資料夾 `runs.txt`、`stats.txt`、`rel*_s*.json`。

## 可斷言版（tests/InvasionFrequency.test.ts）
走真的 GameSession._tickRivals，本機規則寫在哪一層都量得到。預設冒煙；`INVASION_ASSERT=1`（50 種子×10 年）才斷言。掠奪與年終守城不算（等總PM 裁）。現行 1c751e7f6d：22 條裡 14 過、8 紅（−20 以下與交戰中的 −19 超過上限、連兩季）。
跑法：`INVASION_ASSERT=1` 執行測試套件 InvasionFrequency。

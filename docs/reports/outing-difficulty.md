# 出巡開放高難度：會多什麼、風險是什麼

依據：cloud/v66-r62（4863f12e），只讀。

## 白話摘要（8 行內）

1. 出巡難度只決定「盒子種類」，敵人、關卡、敗北代價都不變。
2. 目前玩家一律是 NORMAL（OutingFlow.ts:304 寫死），只拿小錦囊，高難度玩家走不到。
3. 高難度盒的內容：ELITE 名將盒、ADVANCED 珍寶盒、HELL 血統盒。盒內沒有靈玉或付費品項。
4. 血統盒的主要獎勵（血統資源、傳承卡）目前不能入帳，開盒會改借小錦囊的項目，盒名仍是血統盒。
5. 名將盒、珍寶盒可入帳的項目有黃金、糧草、兵力、官職經驗、武將經驗；武將卡與傳承卡目前不入帳。
6. 若一季 4～6 盒全是珍寶盒，相對小錦囊約多黃金 33、武將經驗 54、兵力 39 每盒；糧草反而少 26。
7. 開放要做的約 6～8 件：選難度 UI、任務帶難度欄位、接每日上限、血統盒補入帳、翻譯鍵、測試。
8. 主要風險是強獎勵太早出現、與抽卡道具重疊、機率尚未公告；數值在盒表 _note 寫「待 PM 再審」。

## 表（檔:行）

| 項目 | 現況 | 位置 |
|---|---|---|
| 難度 → 盒種 | NORMAL/EASY 小錦囊；ELITE 名將；ADVANCED 珍寶；HELL 血統 | MysteryBox.ts:5；mystery-box.json kindByDifficulty |
| 出巡難度寫死 | `'NORMAL'` | OutingFlow.ts:304 |
| 任務無難度欄位 | BoardTask 無難度 | OutingBoard.ts:18–23 |
| 一季任務數 | 4～6 個 | OutingBoard.ts:13–14, 56 |
| 每任務最多一盒 | 是 | OutingFlow.ts:156–157 |
| 只有全勝給盒 | perfect 才給 | OutingSession.ts:209, 216 |
| 撤退不給盒 | box=null | OutingInflight.ts:8 |
| 難度是否影響戰鬥 | 否，只換盒 | OutingSession.ts:83, 210 |
| 小錦囊內容 | 糧草200 40%、黃金120 30%、名聲3 20%、武將經驗80 10% | mystery-box.json（pouch） |
| 名將盒內容 | 武將經驗150 30%、黃金200 22%、官職經驗100 20%、名聲6 20%、兵力150 6%、武將卡1 2% | mystery-box.json（general） |
| 珍寶盒內容 | 武將經驗250 24%、名聲10 24%、黃金350 19%、糧草350 15%、兵力250 15%、武將卡1 1%、傳承卡1 2% | mystery-box.json（treasure） |
| 血統盒內容 | 血統資源 97%、傳承卡 3% | mystery-box.json（bloodline） |
| 靈玉來源 | 出巡結算，與盒無關；盒表與 reward-config 無靈玉或付費品項 | OutingRewardPlan.ts:14, 35；reward-config.json BUNDLE_OUTING_BOX_* |
| 可入帳項目 | 糧草、黃金、名聲、兵力、官職經驗、武將經驗 | OutingFlow.ts:195；MysteryBox.ts:84–102；GameSession.ts:5435–5458 |
| 武將卡、傳承卡、血統資源 | 不入帳，開盒前被濾掉 | OutingBoxEffects.ts:6 |
| 血統盒 fallback | 濾掉後借小錦囊項目發放，盒名不變 | MysteryBox.ts:88–97 |
| 每日上限 | dailyLimit=3 存在，但 boxKindForToday 無呼叫端 | MysteryBox.ts:71；mystery-box.json |
| 機率公告 | boxOdds 無 UI 呼叫端 | MysteryBox.ts:59 |
| 盒名翻譯 | 盒名寫死在 mystery-box.json，不走 i18n；已有 ui.outing.box.title 等四語 | zh-TW.json:14551 |
| 選難度 UI、解鎖條件 | 皆未找到 | 程式內未找到 |

## 期望值（相對小錦囊，每盒增量，依可入帳項目重新正規化）

- 名將盒：黃金約 +9、武將經驗約 +38、官職經驗約 +20、兵力約 +9、糧草約 -80。
- 珍寶盒：黃金約 +33、武將經驗約 +54、兵力約 +39、糧草約 -26。
- 6 盒全珍寶：黃金約 412、糧草約 325、武將經驗約 371、兵力約 232。

## 選項（不下決定）

- A：維持現狀（只開 NORMAL）。
- B：開高難度，但先補血統盒入帳，再開。
- C：開高難度，同時接每日上限 3（需改 boxKindForToday 回 null 或延後，目前不會）。
- 建議（僅供參考）：先定血統盒與每日上限的處置，再決定是否開；數值與機率公告等 PM 再審。

## 未查與限制

- 平常一季小錦囊的實際收入：無統計資料，未查。
- perfect 率：未查。
- 期望值為依盒表機率的估算，非實測。

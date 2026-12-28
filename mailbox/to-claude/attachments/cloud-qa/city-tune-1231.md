# 城市升級門檻校調與開局糧（r32，提案）

基準：r32 @ 9ad0ce550e。補丁只改 assets/resources/data/city-exp.provisional.json。數值為提案，待 C 線經驗補完後再校。

## 一、中／大城門檻校調

量法：tools_node/cloud-sim/city-growth.ts（CITY_ROOT 指向 r32），強／中／弱各 20 局、40 季，items 60 為佔位。年 = ceil(季 / 4）。

| 玩法 | 中城 改前→改後 | 大城 改前→改後 | 都城 |
|---|---|---|---|
| 強（不快過 2／4／6） | 1→2 ✓ | 2→4 ✓ | 未達 |
| 中（目標 2–3／5–6／8–10） | 1→3 ✓ | 4→7 ✗（差 1 年） | 未達 |
| 弱（不必達標） | 3→7 | 10→未達 | 未達 |

- 改前：small→middle exp 270，middle→large exp 700。改後：660、1300。大城→都城 1400 不動。
- 候選 660／1200：中玩法大城第 6 年達標，但強玩法大城第 3 年，快過下限，故不採。
- 結構限制：強、中速率差約 2.3 倍，平值門檻下「強不快過」與「中 5–6 年」無法同時成立。需改活動數值或分玩法加成。

卡點：
- 大城→都城 primaryMin 80，items 佔位 60，都城在模擬中不可達。
- 敏感度（items 全 80）：C=1000–1200 時中 10 年、強 5 年（快過 6）；C=1400 時強 6 年、中未達。無單一 C 同時達標，C 未改。
- 「每季升級上限」r32 資料檔沒有此欄位，applyCityUpgrade 也無季內次數限制。sim 用 city-growth.activities.json 的 upgradesPerSeason=1 假設。

## 二、開局糧（殘破小鎮）

模型（皆 r32 純函式，未另寫公式）：收成 harvestGrainOf（season-grain-harvest：春 25、夏 35、秋 80、冬 10）；發薪 runSeasonPayroll（grainPerRank 4，糧薪 = floor(rank) × 4，由府庫軍糧扣）；起始糧 300。駐軍糧（city-garrison-grain）季結算不扣，未計；各城上繳需 ?cityTribute=1，未計。

| 開局武將（rank 合計） | 首次負 | 8 季缺口 | 第 8 季糧 |
|---|---|---|---|
| 0 或 rank0 | 無 | 0 | 600 |
| 1 人 rank1 | 無 | 0 | 568 |
| 3 人 rank2 | 無 | 0 | 408 |
| 5 人 rank3 | 無 | 0 | 120 |

- 8 季內斷糧的條件是 Σrank ≥ 19。以上情境皆不斷糧，不需多給季數。
- 未定：開局武將 rank 來源（程式由武將自己的 fame 推得，起始 fame 不明）。「太守 1 官位」是官職，俸祿為黃金，不計糧。

## 三、NPC 城當地累積（建議值，僅資料）

- 新增 npcLocalsScale：base 4；byTier small 3、mid 5、famous 12、pass 5、port 5；byIndustry soil 1.2。引擎尚未讀取，localsSeasonGrowth 仍為平值，需程式接線。
- 量法：以 Python 重算階梯（同 r32 steps 與 cap 規則），未走遊戲函式。起點假設殘破小鎮。
- 城數：r32 資料為 61 城，找不到「34 城」定義，以 61 計。
- 40 季等階分布（改前→改後）：大城 0→5（皆 famous，5 城產業為 soil）；中城 0→27；小城 61→29。
- 大城邊界敏感：速率約 57／季，略高於所需約 50／季。

## 四、限制

- 中玩法大城差一年；都城未量到（item 門檻）。
- NPC 縮放未接線；開局武將 rank 來源未定。
- 20 局、items 佔位值。

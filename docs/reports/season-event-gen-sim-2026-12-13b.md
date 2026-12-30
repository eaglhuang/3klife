<!-- doc_id: doc_other_4279 -->
# 季末事件產生器模擬報告（開局資料修正＋新手保護，PROG-2-12276）

接續 `season-event-gen-sim-2026-12-13.md`（歷史報告不覆寫）。可重跑：`npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/sim-season-event-gen.ts --seeds=1,2,3 --years=10 --md [--protectionYears=0]`

## 本次改動
1. 開局資料：`world-city-owner.v1.json` 移除下邳→陶謙，新增郯→陶謙。徐州變成劉備（shu）持下邳（首都）＋廣陵（強度 5.5），陶謙（taoqian）持彭城＋郯（強度 3）。劉備不再只剩 2.5。
2. 新手保護：`season-event-gen.provisional.json` 新增 `protection: { years: 3, minCities: 1 }`。前 3 年（季序 < 12）持城數 ≤ minCities 的勢力不會被攻下，也不會叛走最後一批城，所以任何勢力都不會在前 3 年被滅。套用到所有勢力（含 taoqian），不只劉備。`years=0` 即關閉。

## 對照：只修資料、不開保護（--protectionYears=0）
| 種子 | 第 3 年內滅亡 |
|---|---|
| 1 | shu（第2年秋）、nanman、wei、mateng |
| 2 | taoqian、wu、mateng、nanman |
| 3 | taoqian、mateng |

結論：只修開局資料不夠，劉備種子 1 仍在第 2 年滅亡，且魏、南蠻、馬騰等小國也常在 3 年內被吞。

## 結果：開局修正＋保護 3 年（目前 JSON）
開局強度 {"dongzhuo":14,"sunjian":11,"wei":7,"shu":5.5,"taoqian":3,"kongrong":6.5,"yuan":9,"gongsunzan":8.5,"lvbu":9.5,"mateng":7,"liuzhang":11,"liubiao":11.5,"wu":9,"nanman":8}

### 種子 1

| 年 | 易主 | 結盟 | 叛變 | 最大勢力（城數） | 存活勢力 |
|---|---|---|---|---|---|
| 1 | 8 | 7 | 5 | liubiao（9） | 14 |
| 2 | 6 | 5 | 3 | liubiao（9） | 14 |
| 3 | 5 | 7 | 2 | liubiao（11） | 14 |
| 4 | 11 | 4 | 5 | liubiao（14） | 12 |
| 5 | 8 | 7 | 5 | sunjian（18） | 10 |
| 6 | 5 | 7 | 2 | sunjian（21） | 9 |
| 7 | 5 | 5 | 3 | sunjian（23） | 7 |
| 8 | 4 | 6 | 2 | sunjian（25） | 7 |
| 9 | 0 | 4 | 0 | sunjian（25） | 7 |
| 10 | 1 | 5 | 1 | sunjian（24） | 7 |

- 總計：易主 53、結盟 57、叛變 28
- 第 3 年末存活檢查：全部勢力都活過第 3 年
- 滅亡：taoqian（第4年夏）、wei（第4年夏）、mateng（第5年春）、yuan（第5年春）、nanman（第6年夏）、lvbu（第7年春）、wu（第7年秋）
- 終局城數：sunjian 24、liubiao 19、dongzhuo 7、liuzhang 5、gongsunzan 3、shu 2、kongrong 1

### 種子 2

| 年 | 易主 | 結盟 | 叛變 | 最大勢力（城數） | 存活勢力 |
|---|---|---|---|---|---|
| 1 | 10 | 4 | 5 | dongzhuo（10） | 14 |
| 2 | 9 | 8 | 5 | liubiao（13） | 14 |
| 3 | 7 | 7 | 6 | liubiao（18） | 14 |
| 4 | 6 | 7 | 3 | liubiao（20） | 13 |
| 5 | 5 | 7 | 3 | liubiao（23） | 10 |
| 6 | 3 | 6 | 3 | liubiao（22） | 10 |
| 7 | 2 | 8 | 0 | liubiao（23） | 9 |
| 8 | 1 | 6 | 3 | liubiao（24） | 9 |
| 9 | 2 | 4 | 2 | liubiao（24） | 9 |
| 10 | 2 | 4 | 5 | liubiao（23） | 9 |

- 總計：易主 47、結盟 61、叛變 35
- 第 3 年末存活檢查：全部勢力都活過第 3 年
- 滅亡：wei（第4年春）、taoqian（第5年春）、sunjian（第5年夏）、lvbu（第5年秋）、shu（第7年秋）
- 終局城數：liubiao 23、yuan 21、dongzhuo 5、gongsunzan 3、nanman 3、liuzhang 2、kongrong 2、mateng 1、wu 1

### 種子 3

| 年 | 易主 | 結盟 | 叛變 | 最大勢力（城數） | 存活勢力 |
|---|---|---|---|---|---|
| 1 | 10 | 5 | 5 | dongzhuo（10） | 14 |
| 2 | 6 | 8 | 5 | liuzhang（12） | 14 |
| 3 | 8 | 8 | 6 | sunjian（19） | 14 |
| 4 | 5 | 8 | 1 | sunjian（22） | 12 |
| 5 | 6 | 7 | 2 | sunjian（25） | 10 |
| 6 | 2 | 5 | 1 | sunjian（25） | 9 |
| 7 | 0 | 8 | 0 | sunjian（25） | 9 |
| 8 | 1 | 6 | 0 | sunjian（26） | 8 |
| 9 | 1 | 5 | 1 | sunjian（25） | 8 |
| 10 | 1 | 3 | 0 | sunjian（26） | 8 |

- 總計：易主 40、結盟 63、叛變 21
- 第 3 年末存活檢查：全部勢力都活過第 3 年
- 滅亡：wu（第4年春）、yuan（第4年夏）、wei（第5年春）、liubiao（第5年夏）、shu（第6年冬）、kongrong（第8年春）
- 終局城數：sunjian 26、liuzhang 15、lvbu 9、gongsunzan 4、nanman 4、taoqian 1、dongzhuo 1、mateng 1

## 結論與仍存在的異常
- 3 個種子×10 年：14 個勢力（含 13 州主要君主）全部活過第 3 年（保護期內不會滅亡）。第 4 年起保護解除，開始有勢力滅亡（最早第 4 年春）。
- 這個「活過」是保護機制的結果：保護期內弱國可能只剩 1 座城苟活，並非自然平衡；保護一解除，弱國（wei、taoqian、nanman、lvbu、mateng 等）在第 4～7 年陸續被滅，勢力存活數 10 年後仍剩 7～9 個。
- 蜀（劉備）保護解除後仍會在第 6～7 年（種子 2、3）被滅，種子 1 則活到第 10 年；若要劉備長期存活是主角路線設計問題，需另做設計裁決，本卡不處理。
- 全部數值暫定（provisional）；保護年數、minCities 可在 JSON 調整。

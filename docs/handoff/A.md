# A 線（數值模擬室）交接

## 進度與最後提交
- **底一律以 r42 為準（cloud/v66-r42 = 559b4b5f87b259311893d02d81a6126ee9d3a983）。** 分支 cloud/A-sim；量測腳本與報告以 API 寫入，見下。
- 核對報告：docs/reports/a2-handoff-check-r41.md（r41 實跑結果，歷史）。
- 主要產出：統軍加成（c9，r33 已併入六項）、城市升級（0158 採 rate 1.5、門檻 700／1400）、天下大亂／霸主、換季與換局對比、戰鬥回歸、heirCards／unificationSeen 測試。報告在 docs/reports/，補丁在 docs/patches/。

## 補丁狀態（底為完整 40 碼 SHA）
| 補丁 | 底 | 完整或增量 | 狀態 |
|---|---|---|---|
| troop-command-c9-r32.patch | 9ad0ce550e351f3e48b6e4836f4dcaa7e2c16b76 | 增量 | 已併入 r33（六項），勿再套 |
| troop-command-c9-r34.patch（運氣×0.5） | a3dc1db14b51b985ec7dd13d08487267f133ee88 | 增量 | **已退回**：亂數縮放有副作用，不採用 |
| city-tune-r32.patch | 9ad0ce550e351f3e48b6e4836f4dcaa7e2c16b76 | 增量（資料檔） | 已被 0158 裁定取代，勿直接套 |
| city-industry-precision-r34.patch | a3dc1db14b51b985ec7dd13d08487267f133ee88 | 增量 | 十分之一點精度與 rate 搬資料檔：**r41 已含**（CityItemGrowth／CityExtraSave 皆為十分之一點），勿再套 |
| dc-79-harness-fix-r36.patch | edeaea6abb885610b616d54c4ce7caedd9297078 | 增量（已含 E 量具內容） | 單獨套用；不要與 E-proto 的 dc-79-cloud-sim.patch 同時套 |
| heir-unification-tests-r41.patch | d07f168715aa4546014518d46d51eb732055b6a3 | 增量（只含測試檔） | 新測試 3 項全過；獨立 worktree 驗證可套 |
| troop-command-1231a～d.patch | 舊底 | 增量 | 已不能套在 r31 以後（衝突）；保留參考 |
| 其餘 *-1228a／b、*-1229a、*-1231a（如 growth-loop-test、qduel-spar） | 舊底 | 增量 | 未逐一核對，僅留存；先在目標底上重驗 |

## 還沒做完／要注意
- 城市（r41 已核對）：rate 1.5、十分之一點精度都已在版內；產業已由 GameSession（`cityTributeFlagged() && worldTableOn()` 之內，GameSession.ts:12566）季結算接線，「未接入季結算」註解已過時。r41 都城派官 20/20，r34 底為 0/20，差異與 rate／接線相符，未做隔離實驗。派官隨機人選偏弱。
- r42 真實流程量測：都城三種玩法皆 0/20 未達，原因未查；大城與中城早於目標。詳見 docs/reports/r42-city-growth-real-vs-sim.md。
- 城市量具 shop_open 已從活動清單移除（b3266f8a46，依 A2 要求；r41 無此活動）。
- 天下大亂：eraCities 只在大地圖開時才看得出差異；霸主輪流只跑 5 家（吳、呂布未跑）；玩家統一率量不到（量具沒有玩家行為）。
- 戰鬥回歸：守城、撤退、結算已覆蓋；俘虜未覆蓋；開關開的差異未驗。
- 換局：傳家寶無正式入口（LifeWorks.markHeirloom 無呼叫端）；傳承卡需 60 歲，3 年內測不到。
- 穩定測試（E 種子 11–20）：同名卡升星是刻意設計；子嗣 mentorIds 已由 E 修；活教官新局清掉（r38）；坐騎以「不帶進新局」為準。

## 測試怎麼跑
- 型別：`npx tsc -p tsconfig.test.json --noEmit`
- 聚焦測試：`TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js <測試檔>`
- 全套：`npm run test:unit`（約 9 分，只跑一個、放背景）
- 守門：`node tools_node/check-resource-bypass.js`、`node tools_node/check-api-bypass.js`；指紋 `node tools_node/rule-ver-fingerprint.js`
- 城市模擬（r41 實跑 exit 0，約 1–3 秒）：`TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tools_node/cloud-sim/tsconfig.city-growth.json CITY_ROOT=<worktree> STRATEGY=mid RUNS=20 node -r ts-node/register tools_node/cloud-sim/city-growth.ts`（CITY_ROOT 為工作樹路徑；需 ts-node 與該工作樹的 node_modules，工作樹內用 `npm ci --prefer-offline` 安裝）。
- 城市模擬必要檔（r41 實測 require 閉包 119 檔）：腳本本身、tsconfig.city-growth.json、city-growth.activities.json，加 CITY_ROOT 下 assets/scripts/（102 個 .ts）與 assets/resources/data/（16 個 JSON）。
- 真實流程量測（r42）：`TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/real-city-growth.ts`（約 45 秒，只量不改）。
- 實測結果（r41）：check-resource-bypass 通過（減少 19 處）；check-api-bypass 通過（減少 1 處）；rule-ver-fingerprint 一致；tsc 通過；npm run test:unit 25558 通過／1 失敗／5 略過。失敗為 I18n 政策檢查（zh-TW.json 分片鍵），已知舊紅。
- 戰鬥回歸：tools_node/cloud-sim/battle-regress-131458-235f2a6e09.ts（需設 ROSTER，見檔頭）
- 換季對比：tools_node/cloud-sim/season-regress2-1231.ts；換局：tools_node/cloud-sim/restart-carry-driver-1231.ts
- worktree 做法（舊寫法的 symlink 已作廢，見下）：`git worktree add --detach ../X <ref>`；在 ../X 內 `npm ci --prefer-offline`；收尾 `git worktree remove --force ../X`。

## 踩過的坑、不能碰的檔
- git push 會被代理擋；寫入改用 GitHub API 的 push_files（原先的 push.py 做法），寫完 fetch 比對內容一致。
- 不要用亂數縮放來模擬運氣：會讓「機率低於 25%／高於 75%」的判斷失真。
- 量測時 worldTableOn 預設為 true；要明確設定（setWorldTableOnForTest）。
- REL／ERA 設定會在 setRivals 正規化時被夾回，注入點要放在 _tickRivals 之前。
- 不要寫 /tmp 或絕對路徑進版控；公開倉庫不放金鑰與個資。
- 不碰：RuleVersion.ts、存檔版本、價格、主翻譯檔、戰鬥現有規則；本機在改的 BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle、培育院院子銜接、大街換季底圖、astc 相關 tools、漸層貼圖與虎符。

## A2 規則（接手後起，覆蓋上文舊寫法）
- 底一律以 cloud/v66-r42 = 559b4b5f87b259311893d02d81a6126ee9d3a983 為準。舊文中的底（r34、r38、stack 等）只留作歷史。
- 子代理：只用 lite-reader（查、讀、摘要）與 lite-writer（小改動、跑指令、跑測試），叫的時候不指定 model。要用其他種類（general-purpose、Explore、Plan、claude、fork 等）或 Workflow，先寄信向 T 申請：用哪一種、做什麼、為什麼 lite 做不到、預計幾個；同意才能用。同時最多 2 個。
- 工作樹不得用 symlink／junction 連 node_modules（CLAUDE.md「工作樹套件規則」PROG-2-9100）。本文「worktree 做法」中的 ln -sfn 已作廢；需要套件時在工作樹內 `npm ci --prefer-offline`。
- 已知舊紅（不必查）：npm run test:unit 的 I18n 主翻譯檔分片政策 1 項；徽章 80x80 檔案取得方式不同，整套另有一項。
- city-growth 活動表已移除 shop_open（b3266f8a4）。量具與真實流程的差異見 docs/reports/r42-city-growth-real-vs-sim.md。
- 真實 GameSession 量測腳本：tools_node/cloud-sim/real-city-growth.ts（只量不改）。

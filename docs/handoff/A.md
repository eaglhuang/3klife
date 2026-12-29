# A 線（數值模擬室）交接

## 進度與最後提交
- 分支 cloud/A-sim，最後提交 7596fdbd8e（量測腳本留存）。之後的報告與腳本都用 API 寫入，見下。
- 主要產出：統軍加成（c9，r33 已併入六項）、城市升級（0158 採 rate 1.5、門檻 700／1400）、天下大亂／霸主、換季與換局對比、戰鬥回歸、heirCards／unificationSeen 測試。報告在 docs/reports/，補丁在 docs/patches/。

## 補丁狀態（底為完整 40 碼 SHA）
| 補丁 | 底 | 完整或增量 | 狀態 |
|---|---|---|---|
| troop-command-c9-r32.patch | 9ad0ce550e351f3e48b6e4836f4dcaa7e2c16b76 | 增量 | 已併入 r33（六項），勿再套 |
| troop-command-c9-r34.patch（運氣×0.5） | a3dc1db14b51b985ec7dd13d08487267f133ee88 | 增量 | **已退回**：亂數縮放有副作用，不採用 |
| city-tune-r32.patch | 9ad0ce550e351f3e48b6e4836f4dcaa7e2c16b76 | 增量（資料檔） | 已被 0158 裁定取代，勿直接套 |
| city-industry-precision-r34.patch | a3dc1db14b51b985ec7dd13d08487267f133ee88 | 增量 | 取整到十分之一＋係數搬資料檔；**進版狀態待確認** |
| dc-79-harness-fix-r36.patch | edeaea6abb885610b616d54c4ce7caedd9297078 | 增量（已含 E 量具內容） | 單獨套用；不要與 E-proto 的 dc-79-cloud-sim.patch 同時套 |
| heir-unification-tests-r41.patch | d07f168715aa4546014518d46d51eb732055b6a3 | 增量（只含測試檔） | 新測試 3 項全過；獨立 worktree 驗證可套 |
| troop-command-1231a～d.patch | 舊底 | 增量 | 已不能套在 r31 以後（衝突）；保留參考 |
| 其餘 *-1228a／b、*-1229a、*-1231a（如 growth-loop-test、qduel-spar） | 舊底 | 增量 | 未逐一核對，僅留存；先在目標底上重驗 |

## 還沒做完／要注意
- 城市：「0158 採 rate 1.5、門檻 700／1400」，但現行版是否已含 city-industry 精度修正，需核對。都城結論依賴產業假設值；派官隨機人選偏弱。
- 天下大亂：eraCities 只在大地圖開時才看得出差異；霸主輪流只跑 5 家（吳、呂布未跑）；玩家統一率量不到（量具沒有玩家行為）。
- 戰鬥回歸：守城、撤退、結算已覆蓋；俘虜未覆蓋；開關開的差異未驗。
- 換局：傳家寶無正式入口（LifeWorks.markHeirloom 無呼叫端）；傳承卡需 60 歲，3 年內測不到。
- 穩定測試（E 種子 11–20）：同名卡升星是刻意設計；子嗣 mentorIds 已由 E 修；活教官新局清掉（r38）；坐騎以「不帶進新局」為準。

## 測試怎麼跑
- 型別：`npx tsc -p tsconfig.test.json --noEmit`
- 聚焦測試：`TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js <測試檔>`
- 全套：`npm run test:unit`（約 9 分，只跑一個、放背景）
- 守門：`node tools_node/check-resource-bypass.js`、`node tools_node/check-api-bypass.js`；指紋 `node tools_node/rule-ver-fingerprint.js`
- 城市模擬：`TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tools_node/cloud-sim/tsconfig.city-growth.json CITY_ROOT=<worktree> STRATEGY=mid RUNS=20 node -r ts-node/register tools_node/cloud-sim/city-growth.ts`
- 戰鬥回歸：tools_node/cloud-sim/battle-regress-131458-235f2a6e09.ts（需設 ROSTER，見檔頭）
- 換季對比：tools_node/cloud-sim/season-regress2-1231.ts；換局：tools_node/cloud-sim/restart-carry-driver-1231.ts
- worktree 做法：`git worktree add --detach ../X <ref>`；`ln -sfn ../3klife/node_modules ../X/node_modules`；收尾先 `rm -f ../X/node_modules` 再 `git worktree remove --force ../X`。

## 踩過的坑、不能碰的檔
- git push 會被代理擋；寫入改用 GitHub API 的 push_files（原先的 push.py 做法），寫完 fetch 比對內容一致。
- 不要用亂數縮放來模擬運氣：會讓「機率低於 25%／高於 75%」的判斷失真。
- 量測時 worldTableOn 預設為 true；要明確設定（setWorldTableOnForTest）。
- REL／ERA 設定會在 setRivals 正規化時被夾回，注入點要放在 _tickRivals 之前。
- 不要寫 /tmp 或絕對路徑進版控；公開倉庫不放金鑰與個資。
- 不碰：RuleVersion.ts、存檔版本、價格、主翻譯檔、戰鬥現有規則；本機在改的 BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle、培育院院子銜接、大街換季底圖、astc 相關 tools、漸層貼圖與虎符。

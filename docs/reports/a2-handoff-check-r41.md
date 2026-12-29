# A2 交接核對（r41，d07f168715）

- 底：cloud/v66-r41 @ d07f168715（detached worktree 驗證，未 commit、未推）。
- 量具 tools_node/cloud-sim/ 三檔取自 cloud/A-sim（b3266f8a46 已移除 shop_open，依 A2 要求）；僅本地執行，未進 r41。

## (2) 依賴
- 腳本 require：CITY_ROOT 下 assets/scripts/ 102 個 .ts、assets/resources/data/ 16 個 JSON；另需腳本本身、tsconfig.city-growth.json、city-growth.activities.json、node_modules（ts-node）。
- 以 require.cache 實測閉包共 119 檔（含腳本）。

## (3) 數字（SEED=1、RUNS=20、40 季、4 季／年、玩家城 nanpi）
| 組 | 小／中／大 年 | 都城達成 | 殘破→小城前活動數中位 |
|---|---|---|---|
| mid 派官（適合度最高） | 1／1／4 | 20/20 | 11 |
| strong 派官（適合度最高） | 1／1／2 | 20/20 | 29 |
| mid 隨機人選 | 1／1／4 | 7/20 | 11 |
| strong 隨機人選 | 1／1／2 | 6/20 | 29 |
| mid／strong 不派官 | 1／1／4、1／1／2 | 0/20 | 11、29 |

- 對 r34 底（city-growth-r34-1231.md，rate 0.5、產業固定、派官 0/20）：小中大年全部相同；都城由 0/20 變 20/20（派官適合度最高）、7/20 或 6/20（隨機）。不派官仍 0/20。NPC 數字相同。
- 判斷：都城差異與 rate 1.5、產業接線相符，屬預期；但未做單獨隔離（只改 rate 或只接線），無法分開歸因。
- r41 正式基準報告：無。docs/reports 內 18 檔沒有 r41 的城市報告；1231 系列報告只在 cloud/A-sim。

## (4) 產業精度
- 已是十分之一點：CityItemGrowth.ts 以 TENTHS=10 取整；CityExtraSave.ts 存值 round(×10)、讀取 ÷10。
- 「未接入季結算」已過時。接線：CityExtraSave.ts:62 settleCityGrowth → :119 settleCityGrowthSeason → GameSession.ts:12585。該呼叫位於 GameSession.ts:12566 的 `cityTributeFlagged() && worldTableOn()` 之內（旗標為 URL ?cityTribute=1）。
- 同樣過時：CityItemGrowth.ts 檔頭第 2 行「未接入季結算」、檔頭 rate 寫 0.5（現值 1.5）；city-officials.provisional.json 的 status「尚未實裝」與 formula 內的「未接入季結算」。

## (5) 可獨立跑的短腳本
- 從 3klife 目錄執行：CITY_ROOT=<r41 worktree 路徑> TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=<worktree>/tools_node/cloud-sim/tsconfig.city-growth.json STRATEGY=mid RUNS=20 node -r ts-node/register <worktree>/tools_node/cloud-sim/city-growth.ts
- 實測 exit 0，約 1.4–3 秒。

## (6) 守門與測試（r41 實跑）
- check-resource-bypass：通過；減少 19 處（提示可 --update，未改基準）。
- check-api-bypass：通過；繞過點減少 1 處（skill-write 1，提示可 --update，未改基準）。
- rule-ver-fingerprint：與共用規則指紋一致。
- npx tsc -p tsconfig.test.json --noEmit：exit 0。
- npm run test:unit（約 9 分）：1 失敗／25558 通過／5 略過。
  - 失敗項：I18n 政策檢查「版內政策檔可載入；本 PR 對 base 的實際檢查不得有錯誤」，zh-TW.json 的分片保護鍵被非管理員改動（battle.tutorial.turn_limit 等）。
  - 本 commit 未改 zh-TW.json；該檢查比對 origin/master（tools_node/i18n-permission-check.js:9）。疑為比對基準所致，未再深查。

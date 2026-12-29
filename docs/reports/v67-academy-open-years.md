# v67 學府開放年份（與 r43 城市成長量測同一輪）

- 底：cloud/v66-r43 = 1a919dde5；量測腳本 2e7c90dc6 之後加一個提交（tools_node/cloud-sim/real-city-growth.ts，本次推上）。
- 種子：seed 1..20（每玩法 20 局）；每局 40 季（10 年）；年底（第 4、8…季結算後）判定一次。
- 判定：evaluateAcademyOpenGate（cloud/v67-pure-1 的 assets/scripts/core/systems/AcademyOpenGate.ts）；門檻 academy-open-gate.json：聲望 0/40/100/150/200，城數 0/0/2/4/7，依序開、開了不回收。注意：T 信中的函式名 computeAcademyOpenGate 在分支上實為 evaluateAcademyOpenGate，邏輯與門檻相同。
- 名聲：GameSession.fame（來源待裁）。城數：_playerCityList().length。
- 指令：
  TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/real-city-growth.ts
  （輸出：academy-open-years.md 與 results.md；環境變數 RUNS、SEASONS、OUT、OUT_ACADEMY）

## 結果（三種玩法各 20 局×10 年）

| 學府 | 只打仗 開放 n/N／中位年（最早–最晚） | 每季練習 1 次 | 全力經營 | 未開時卡在 |
|---|---|---|---|---|
| 第 1 級 | 20/20，第 1 年（1–1） | 20/20，第 1 年（1–1） | 20/20，第 1 年（1–1） | - |
| 第 2 級 | 0/20 | 0/20 | 0/20 | 十年內未開；卡聲望 |
| 第 3 級 | 0/20 | 0/20 | 0/20 | 十年內未開；卡聲望 |
| 第 4 級 | 0/20 | 0/20 | 0/20 | 十年內未開；聲望與城數都卡 |
| 第 5 級 | 0/20 | 0/20 | 0/20 | 十年內未開；聲望與城數都卡 |

第 10 年末：三種玩法的名聲中位與最高皆為 0；玩家城數中位與最高皆為 2。判定錯誤 0 筆。

## 解讀（三行）

1. 量測輸入下只有第 1 級會開（門檻為 0/0，開局即符合）；第 2 級以上都未開。
2. 第 2、3 級卡的是聲望（需 40、100），第 4、5 級聲望與城數都卡（需 150、城數 4；200、城數 7）。
3. 這不是遊戲數值的結論：量測中名聲沒有來源（勝仗、練習、宴飲都不加名聲），城數也沒有占城來源，所以輸入固定為名聲 0、城數 2。名聲來源與占城要 T 裁定後再接入重跑，表格才能回答「第幾年開」。

## 未做
- 未調數值，未改遊戲程式。
- 未接名聲來源（事件效果、決鬥勝利、俘虜等，見 GameSession 的 fame 增加點）與占城，因為來源待裁。
- 學府 academy 與 academy_class 仍未接入（同 r43 報告）。

子代理：本項未派出子代理。

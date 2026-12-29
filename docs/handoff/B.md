# B 線交接（情報戰與計中計）

底：`cloud/v66-r44`（`e900e370`）。只寫 `cloud/B-intel`，交 `docs/patches/` 與 `docs/reports/`。

## 檔案地圖
| 事 | 位置 |
|---|---|
| 打探（城，25／60／120，每城每季 3 次） | `core/managers/GameSession.ts`（`cityScoutRefusal`、`cityScoutPrice`、`scoutCity`）；扣款順序 `ui/city-tribute/CityTributeTableModel.ts`（`purchaseCityScout`） |
| 次數與換季歸零 | `core/systems/CityExtraSave.ts`（`countScout`、`clearScouts`，由 `settleSeasonPayroll` 呼叫） |
| 情報內容與檔位價 | `core/systems/IntelService.ts`、`resources/data/world-stage/intel-purchase.json` |
| 外交頁打聽、假消息流程 | `ui/coreux/IntelPurchaseModel.ts`、`IntelShopPopups.ts`、`ui/scenes/lobby/LobbyRivalModel.ts` |
| 計中計／假消息 | `core/systems/FalseIntelService.ts`、`RumorOutcome.ts`、`GameSession.ts`（`falseIntel`、`_rumorAftermath`） |
| 存檔 | `core/systems/IntelSave.ts`、`IntelSaveHeldBack.ts`（`intelBought`、`falseIntel` 只留本機） |

## 開關（網址參數，預設關）
`cityTribute=1`（打探）、`intelForecast=1`（外交頁打聽）、`falseIntel=1`、`rumorHold=1`、`intelEcho=1`。

## 測試跑法
- 型別：`npx tsc -p tsconfig.test.json --noEmit`
- 單套件：用小腳本載入 `tests/TestRunner.ts`，註冊測試檔匯出的 `create*Suite`，以 `ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json` 執行。
- 情報相關：CityScoutTier、IntelLoop、IntelSave、IntelShop、FalseIntelService、IntelService、IntelEcho。
- 全套：`npm run test:unit`。

## 已知
- 舊 B 另有三個未推的 v67 補丁，須使用者本人在舊 B 對話同意才推；本線不代推、不重寫。
- 情報與糧倉畫面（含 `ui/world/*`）歸大地圖組，只報告不改。
- 第一輪抓錯見 `docs/reports/b2-intel-walkthrough-r44.md`。

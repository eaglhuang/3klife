# 戰場改讀共用天氣（預設關）與改接清單（1228）

補丁 `docs/patches/weather-battle-1228b.patch`（底 `cloud/stack-1228-b` d9799426a，天氣查詢與共用日兩支已在內）。

## 做了什麼
- 開關：`world-weather.v1.json` 的 `battleUsesSharedWeather`（預設 `false`），或網址 `?battleWeatherShared=1`。**打開屬戰鬥核心規則，早上問使用者。**
- 關著：走原本的季節抽取。測試對 12 關 × 13 州 × 5 年 × 4 季逐一比對，結果完全一樣。
- 開著：寫死天氣的關卡照劇本；其他讀共用天氣，雪轉霧。
- 地區：`EncounterConfig` 沒有城欄位，目前一律用玩家所在州（主城的州）。日後關卡帶城時改用 `weatherRegionOfCity`。
- RULE_VER 指紋一致，沒動。勝率沒量（沒有模擬工具），機率影響見 `weather-single-source.md`。

## 開之前要知道
- 同一州的關卡同一天天氣相同；跨過台灣時間午夜會換（戰前看到、過午夜才開打可能不同）。
- 風沙照原樣進戰場（沒有數值加成）。
- 目前會受影響的只有 3 個 extreme 關。

## 還在讀舊天氣的地方（改接清單，都沒動）
- 大廳天氣：`HallWeather.ts`（`hall-weather.json`）、`HallSunBeamLayer`。
- 出巡：`ui/outing/OutingFlow.ts` 自己抽「本季天氣」。
- 背景色溫：`SceneTint.ts`（讀戰場季節表）。
- 環境特效：`AmbientWeatherFx.ts`、`LobbyWarmup.ts`。
- 模擬市民：`LifeMapWeather.ts`（街景雨粒子、躲雨）、`LifeCityMapPanel.districtMood`（分區街景）。
- 大地圖：尚未顯示共用天氣。
- 出征預測固定用晴（`SortiePrediction.ts`），開了以後預測和實戰落差會變大。

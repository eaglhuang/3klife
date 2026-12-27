# 未滿 15 歲縣令首次換季卸任（1434115db4）
## 現況
- assets/scripts/core/managers/GameSession.ts:9956 換季時，縣令不在名冊、已死或未滿 15（SORTIE_MIN_AGE）就把 _magistrateUid 清成 null；不發事件、不寫季報。
- 任命端已擋（同檔 8055-8062、ui/core/DomesticSessionDeps.ts:51），所以未滿齡卸任主要發生在舊存檔。黃金加成（8068）同時消失，玩家看不到原因。
## 建議
- 接季報「本季行動」：9956 清掉前，只在「人還活著且未滿齡」時記下姓名；10089 組好 seasonReportSections 後用 mergePayrollIntoSeasonSections（core/economy/SeasonPayrollRule.ts:549）併入一行。
- 不建議沿用 GovernorVacated 提示（ui/scenes/LobbyScene.ts:3731），它的字是「退隱，太守出缺」，語意不符。
## 玩家文字草稿（未進程式、未改翻譯檔）
「{姓名}未滿十五歲，暫卸郡城縣令一職；滿十五歲後可再任命。」

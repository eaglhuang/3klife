# 占城裁決前的動工筆記（只查證，沒寫任何改數值的程式）

底：r13＋B 線情報各包＋`lords-power-cities-r13`。行號以此為準；`G`＝`core/managers/GameSession.ts`。

## ① 每城每季上繳接哪裡
- **結算**：`G:11148 settleSeasonPayroll`，放在季節收成（①b）旁邊。開頭 `lastSettledSeason === season` 就返回（`G:11150`），同一季不會入兩次。
- **續玩**：換季後沒跑完就關掉 → `G:11118 seasonEndUnsettled`／`11125 settleMissedSeasonEnd`／`11140 catchUpSeasonEndOnLoad` 補跑，整段壓住存檔一次落盤。
- **離線多季**：沒有自動累積換季，換季一定是玩家觸發。限制：只補「剛好漏一季」；連呼 `advanceSeason` 不結算（只有開發／測試路徑，`G:11304 advanceYear`）中間季不補。
- **薪資設定讀不到時**整段季末不跑，上繳也會跟著晚一次或漏掉。
- **季報**：換季入口 `ui/scenes/LobbyScene.ts:9796` 拿到報告，和發薪行一起進 `mergePayrollIntoSeasonSections`（約 9835）。補跑路徑丟掉報告，所以補跑時季報沒有這行。
- **城數**：`playerCityIds(seat).length`（`core/world/CityStartOwners.ts`），大地圖開著才算。結算時點在諸侯出手之後，當季丟掉的城不收。
- **黃金放哪**：建議進府庫（`this._economy.treasury.gold`，和存檔同一份、不會重複）；玩家錢包在 GameSession 外，不同步落盤。糧照收成寫法受糧倉上限。
- 未驗：雲端合併時 `salaryLedger` 與糧草是否一定同進退。

## ② 玩家領地數改看城數，會連動哪些
目前都用根據地清單（1）：
| 位置 | 影響 |
|---|---|
| `G:6374`（`hallMapOwners`） | 行會版圖分配；也餵天下大勢 `G:13412` |
| `G:6416`（`previewLordRaiders`） | 宣戰預演，**要和 6644 一起改**否則預演失準 |
| `G:6642` | AI 霸主崛起判定 |
| `G:6644` → `RivalNations.ts:321` | 反制聯盟（邦交回歸速度） |
| `G:6682` → `RivalNations.ts:295` | 年度天下大亂（佔比 ≥0.9 重置諸侯）。**34/61 城再打下去可能觸發** |
| `ui/scenes/lobby/LobbyRivalModel.ts:89` → `AllianceTreaty.ts:237` | 結盟時「玩家較強」判定 |
| `core/dialogue/GameDialogueStateSource.ts:40` → `DialogueContextBuilder.ts:99-109` | 台詞的天下局勢（一統／三分／危機） |
| `ui/scenes/LobbyScene.ts:3610` | 城市中心顯示（另有城數欄） |

**不要改** `_territories` 本身：它還管失地、背水一戰、領地升級（`G:8496-8514`）。
已確認：上一包改的 `lordsSourceOf` 只供諸侯榜畫面（`LobbyCoreUxWire.ts:37` → `LordsBoardPage`），**沒有連到霸權或反制聯盟**。

## ③ 自動出征抓俘虜可呼叫什麼
- `G:6000 capturePrisoner(config, tallyId?)`：建立待處置俘虜（勸降／招募／監禁／放走），已擁有或已在牢裡回 null。現在只有戰場呼叫（`battle/views/BattleUIBridge.ts:3134`）。
- 開關：`parseCaptureRules(capture-rules.json).worldCampaign`。
- 還缺：抓誰（敵國名冊挑人）、抓到機率、出征結果畫面怎麼提示；這三樣要裁。
- **更正／確認**：玩家「親自打的大地圖戰役」**不存在**。全庫沒有任何遭遇設 `worldCampaign:true`，守城戰算 `defense`（關著）。所以目前任何途徑都抓不到新俘虜。

## ④ 被圍的城從哪讀
- `session.peekLordWorldWars()` 過濾：`outcome === undefined && defenderId === 'player'`，再確認該城主是玩家（同 `core/systems/LordWarDefense.ts:26 pendingPlayerDefense`）。
- 欄位：`cityId`、`attackerId`、`startSeason`、`attackerTroops`、`allies`（`shared/lords/WorldTruth.ts` `WorldWar`）。
- 不要拿 `pendingLordDefense()` 當唯讀查詢：預覽網址帶 `qaLordWar=1` 時它會寫入假戰事。

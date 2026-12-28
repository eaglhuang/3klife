# 重開天下／換局 穩定測試（cloud/v66-r37）

底 `e2b6ae75ec`（cloud/v66-r37）。量具：cloud/E-proto 的 `dc-79-cloud-sim`（全部開關開、TEN_FY=1）＋ r36 量具修正（scene 節點 getComponent 殼、ConfirmModal 路徑 `../../`），＋換局迴圈：每局 2 年（Y1～Y3 初）後，呼叫真的 `startNewGameWithStarters` 開新局，比對上局結束與新局開頭。未改遊戲程式。

## 執行
- 種子 11、12、13，各 3 局（局 1 → 換局 → 局 2 → 換局 → 局 3），共 6 次換局，全部走完，沒有卡住、沒有遊戲例外。
- 比對只看記憶體快照與選填欄位，不含讀檔；所以同名卡自動升星（`starUpCards` 1→0）不在此比對範圍內。

## 結果（6 次換局合計）

| 項目 | 帶進新局？ | 依據／備註 |
|---|---|---|
| 坐騎 | 否（額外坐騎不帶；開局授予的 7 匹同 id 重新給，騎乘者 h 清掉） | `mounts` 前局 8～9 匹、新局 7 匹，前局獨有 1～2 匹全數消失 |
| 官職 | 否 | 前局 2 個官職，新局 0；`cityExtra` 清掉 |
| 打探過的城 | 否 | `cityExtra` 的 `s` 清掉 |
| 活教官 | 部分：種子 12 局 2 原樣帶進名單（1 筆），有效人數 1→0 | 種子 11、13 未產生活教官，未驗到 |
| 情報 | 未驗到 | 無 `intelBought`／`falseIntel`，測試中沒有買情報 |
| 訊息佇列 | 未驗到（新局為空佇列） | 季事件佇列前後皆空 |
| 仇敵 | 諸侯重生，不帶進 | `rivals` 前後不同（新世界）；結盟／仇敵 pacts 皆空，未驗到 |
| 傳家寶 | 未驗到 | 無 heirloom 作品，keepsake 無資料；`tallyCards` 清掉 |
| 傳承（家學奧義 `familyArt`、開蒙 `kaimeng`） | 否（局 1 被清） | `startNewGame` 把 `_lineage` 重置為空；`familyState`、`gachaMentorJournal`、`lastAcademyGraduate` 皆清 |
| 傳承卡（教官卡／英靈卡，本機 `mentor_cards`／`spirit_cards`） | 未驗到 | 兩年內沒有產生傳承卡 |
| 名聲已領（`prisonerFameClaimed`） | 否 | 名聲歸零，依規則清掉 |

## 規則與程式不一致（請裁定）
1. 坐騎：`SaveExtraFields.ts` 檔頭與 `resetSaveExtraForNewWorld` 寫「坐騎、活教官照現行規則保留」，但 `GameSession.startNewGame` 內 `delete this._saveExtra.mounts`（註解「上一局的坐騎不帶進新局」）。實際行為是不帶。哪個為準？若為不帶，文件要改。
2. 活教官：名單在新局存檔裡原樣留下（種子 12 局 2），但新局名冊沒有該人，有效數為 0。若新局同 id 武將入名冊，可能自動生效，未驗證。
3. 傳承分區（家學奧義、開蒙）在新局被清。是否屬於「應保留的傳承類」需要確認；目前程式是有意重置。

## 重現
- 種子 12、局 2 → 活教官：`TEN_FY=1 TEN_YEARS=2 TEN_GAMES=3 TEN_SEED=12`，看 `carry[1].items` 的 `活教官(extra)`。
- 種子 11、局 1 → 坐騎、傳承：`TEN_SEED=11`，看 `坐騎差集` 與 `傳承`。
- 指令：`TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/restart-carry-driver.ts`（驅動檔未入庫，在量具工作區）。

## 限制
- 換局是同一行程內呼叫 `startNewGameWithStarters`，不是重新啟動 App；存檔介面仍是同一個。
- 開局走的是服務方法，沒有經過宿命開局的按鈕流程。
- 兩年內沒有產生情報、傳家寶、傳承卡、活教官（種子 11、13），所以這幾項的結論只到「未驗到」。要驗需要延長年數或注入資料。
- 存讀差異（同名卡自動升星）與 r36 相同，屬刻意設計，未列入；本測試未觀察到其他存讀差異。

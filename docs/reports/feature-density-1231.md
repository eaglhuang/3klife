# 功能量統計第二版（底 fe7aeec738 + v66 r12 補丁）

## 更正：舊數字漏算「天下大勢」事件（已重算）
- 舊版沒算天下大勢季度事件（GameSession.ts:13321 每季 runWorldStageSeason；驅動 tests/TenYearPlayDriver.ts 沒處理）。舊的「非學府每季約 4 件、逐年件數、新鮮件、空段基線」全部作廢，已刪。
- 重跑：4 出身 × 種子 1、2，10 年 40 季，副本插樁只記報告中牽涉玩家的事件（8 局全數跑完，0 錯誤）。
- 三欄判定（件數只算三欄皆「是」，即 2 個以上選項）：
  - 事件有跑：是。GameSession.ts:13321 runWorldStageSeason、:13331 finishWorldStageSeason、:13335 發 WorldSeasonReport。
  - 玩家看得到：是（讀碼判定，未實機看畫面）。LordInteractionController.ts:188 只收 involvesPlayer；LordVisitStore.ts:22 篩牽涉玩家；LobbyScene.ts:10276 季前佇列 → :4571 _showLordVisit → LordInteractionHost 面板（LordInteractionPanel.ts:108-115）。沒有預覽旗標擋住（LordInteraction*、LordVisit*、WorldStageDirector、RivalWorldEvents 皆無）。第一年暫緩（LobbyScene.ts:4566），之後補開。
  - 玩家能選：是。normalizeChoices LordInteractionController.ts:140（2–3 個選項，無則只有「知道了」）；LordInteractionHost.ts:75 bindChoose → LordInteractionFlow.ts:131-136 套用 applyPlayerDelta／applyNationDelta → LobbyScene.ts:4544、4550 寫回。
  - 例外：婚事（ws-marriage-*）只在當家成年時保留（GameSession.ts:13324）。驅動沒查成年狀態，婚事數是上限。
- 本次 8 局沒有「只有知道了」的天下事件；天下事件 852 件，其中 2 個以上選項 852 件（全部計入）。每局約 100–113 件（10 年）。

### 天下事件逐年（8 局平均，件/年）
年 | 天下件 | 其中婚事 | 天下新鮮（同事件 id 前 2 次） | 天下新鮮（事件 id 第一次） | 合併件（非學府） | 合併新鮮
--- | --- | --- | --- | --- | --- | ---
Y1 | 6.00 | 0.00 | 6.00 | 6.00 | 22.00 | 16.00
Y2 | 12.00 | 7.00 | 12.00 | 8.00 | 32.63 | 19.50
Y3 | 13.50 | 6.00 | 9.50 | 4.75 | 31.50 | 13.88
Y4 | 9.75 | 2.88 | 4.38 | 1.75 | 24.75 | 6.50
Y5 | 11.00 | 3.63 | 4.63 | 1.25 | 25.75 | 6.00
Y6 | 12.50 | 5.25 | 4.63 | 0.88 | 26.88 | 5.75
Y7 | 11.75 | 5.00 | 1.13 | 0.13 | 30.75 | 6.63
Y8 | 13.38 | 7.13 | 0.50 | 0.00 | 29.75 | 1.25
Y9 | 10.00 | 3.25 | 0.75 | 0.00 | 25.63 | 3.00
Y10 | 6.63 | 0.00 | 0.25 | 0.13 | 20.50 | 1.25
合計 | 106.5 | 40.1 | 43.8 | 22.9 | 270.1 | 79.8

- 「合併」＝ 天下件（含婚事）＋ 非學府舊類別（同局同類前 2 次新鮮）；不含學府季（學府一季仍約 70 件，另計，本次未重測）。
- 「事件 id 第一次」：同局同一事件 id 只有第一次算新鮮。注意報告中的事件 id 帶季序（如 ws-1-1-war_player_border_probe），統計時已去掉季序，只看目錄 id。

### 季別平均（天下件，8 局平均）
4-2 1.8｜4-3 1.8｜5-2 2.2｜5-3 2.2｜8-3 3.2（舊「空段」3.1–4.1 的基線不成立，已刪）。最空的季是 1-1、1-2、1-4（各約 1 件）。

## 1. 學府季（未受影響，保留）
- 學府季每局 7 季（2-1、3-1、4-1、5-1、6-1、7-1、9-4）。一個學府季照玩家要按的算，約 67–74 件（平均約 70），組成為修習、事件、辯論、拒卡、插話。
- 學府件數與天下事件分開寫，不要相加成一個「每季件數」。

## 2. 關著的功能（檔:行，沿用舊查核）
- 劇情模式 ui/life/LifeFigureStoryFlag.ts:1 預設關；大街結拜 ui/life/LifeSwornModel.ts:74–75 預設 false；糧倉 ui/life/LifeGranaryModel.ts:15 預設關；打聽情報 ui/coreux/IntelPurchaseModel.ts:10 要預覽旗標。
- 盟友兩難 core/systems/AllyDilemma.ts:126 與 AllyAidDecision.ts:269 只是定義，沒有呼叫者。
- 這些功能沒有併入上表，也沒有重算。

## 結論
- 漏算的天下事件是大宗：每年約 10 件，其中 2 個以上選項的事件玩家真的會在諸侯來訪面板被問到。
- 天下事件的新鮮件集中在前 3 年（Y1–Y3 同 id 前 2 次合計 27.5 件），第 7 年後每年不到 1 件。
- 本次只出報告，沒改遊戲、沒推送。副本在 scratchpad/ws（detached fe7aeec738 + r12，插樁只在 tests/TenYearPlayDriver.ts）。

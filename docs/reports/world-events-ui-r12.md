# 天下大勢事件：玩家端看得到什麼（r12）

路徑省略 `assets/scripts/`。GS＝core/managers/GameSession.ts，LS＝ui/scenes/LobbyScene.ts。行號以 r12 base 為準（LS 加了 2 行前）。「實跑」＝用真的 GameSession.advanceSeason 換季的小腳本（跑完已刪）。

## 結論
1. 沒有任何畫面列出「本季全部事件」。和玩家無關的天災、民變、刺殺（含武將陣亡）、諸侯互打、使計等，只靠日報（每個登入日最多 2 則）與機率性閒聊；換季快的話整季看不到。
2. 有選項的事件按得到（換季後自動彈「諸侯來訪」），但套用不完整：只有玩家金錢、糧草與諸侯邦交會寫入；兵力、名望、民心及諸侯的兵力金錢全部丟掉，飄字卻照樣顯示（名稱是英文代號）。
3. 事件本身的邦交效果套了兩次（換季時一次、按選項時再一次）。實跑確認。
4. 沒按完就關遊戲，選項永久消失，不存檔。
5. 候選已做：大廳「天下大勢」清單（預覽限定 `?worldDigest=1`，預設關）。畫面沒實機看過。

第 2、3 點是既有錯誤，本次沒改（改了會動數值），建議另開單。

## ① 各類事件出現在哪

共同管道（各類都一樣）：
| 管道 | 範圍與限制 | 檔:行 |
|---|---|---|
| 抽出、套效果、入佇列、發季報事件 | 佇列與季報不是畫面 | GS:13317-13336；core/systems/WorldStageDirector.ts:524 |
| 諸侯來訪彈窗 | 只有牽涉玩家的 | ui/components/LordInteractionHost.ts:119-123；ui/core/LordInteractionFlow.ts:109；LS:4531、LS:10271-10280 |
| 三國日報 | 全部種類進池，每登入日 2 則，與主公有關排前 | GS:13334；core/systems/DailyWorldNews.ts:58-145；core/systems/DailyNewsEngine.ts:424；GS:7890 |
| 大廳點武將閒聊 | 30% 機率講最新一季的一件 | ui/core/AvatarTalkBubble.ts:100；core/systems/HallCurrentEvents.ts |
| 天下大地圖城旁標記 | 全部種類有樣式；更新時機有問題（下述） | LS:7130-7143 |
| 情報購買 | 換季前的預告，不是事後結果 | ui/coreux/IntelPurchaseModel.ts:120 |

各類別（WorldActionKind，14 種）：
| 類別 | 目錄條數（牽涉玩家） | 除共同管道外 | 檔:行 |
|---|---|---|---|
| trade 交易 | 4（1） | 季末地圖演出、近三季大事卡、（沒演出時）三國小報 | ui/world/SeasonCycleMount.ts:248-256、319-330；core/world/SeasonShowWorldDiplomacy.ts:8 |
| gift 送禮 | 4（2） | 同上 | 同上 |
| diplomacy 外交 | 4（1） | 同上 | 同上 |
| summit 會盟 | 4（1） | 同上 | 同上 |
| war 開戰 | 6（3） | 季報「本季行動」一行戰果摘要（收在信箱，只挑一場） | LS:9757、9812；core/systems/WorldWarSummary.ts:50 |
| scheme 使計 | 4（1） | 無 | |
| intel 打探 | 4（1） | 無 | |
| assassination 刺殺 | 4（1） | 無（陣亡只有一句標題） | |
| marriage 聯姻（含諸侯提親） | 4（1） | 未成年當家整類拿掉 | GS:13325 |
| beauty_show 美女大會 | 4（1）＋年度大會 | 我方參賽記名次 | GS:13328 |
| disaster 天災 | 6（1） | 無 | |
| unrest 民變 | 4（1） | 無 | |
| barbarian 外族 | 12（2） | 無（季末演出的邊疆劫掠是另一套推演，不是這些事件） | ui/world/SeasonCycleMount.ts:195 |
| domestic 內政 | 5（1） | 無 | |

有訂閱或佇列但實際落空：
- `WorldEventsQueued` 沒有任何訂閱者（GS:13344）。
- 大地圖標記只在 `RivalSeasonEvents` 時更新，而它在 `_runWorldStage` 之前發出（GS _tickRivals，6601-6614），當下佇列還沒有本季天下事件。要等大廳重掛（peek）或下一季剛好有來犯時取走才出現，晚一步。讀碼推得。
- 季末演出只收交易／送禮／外交／會盟 4 類；直式或關掉自動演出時不演（改寫進小報）。讀碼推得。
- `peekLordWorldEvents`、WorldSeasonReportPopup 是另一套諸侯戰事（`worldTableOn` 旗標），不是本目錄事件。
- 事件佇列不存檔：實跑讀檔後為 0。日報的事件池有存（實跑讀檔後仍 6 件）。
- 日報呼叫沒帶語系（GS:7890），天下事件標題一律繁中。讀碼推得。

## ② 有選項的事件
牽涉玩家的目錄事件全部有選項；諸侯提親也有。年度美女大會我方參賽時只有「知道了」。

按得到嗎：換季（大廳推進季度）→ 收入／彈窗後自動出「諸侯來訪」面板，逐件按（LS:10271-10280）。沒有從大廳主動打開的入口；被別的窗擋住時，大廳閒置會補開（LS:4581）。第一年不顯示，第二年起才一起出（LordInteractionHost.ts:106）。以上是讀碼推得，沒實機點。

套用（實跑用真的 LordInteractionFlow＋applyNationDeltaToWorld；錢包與糧草寫入為讀碼）：
| 效果 | 結果 | 檔:行 |
|---|---|---|
| 玩家金錢、糧草 | 有寫入（錢不夠扣到 0，好處照給） | ui/core/LordInteractionResources.ts:21-30；LS:4544-4549 |
| 玩家兵力、名望、民心（含事件本身的） | 沒寫入 | 同上，只處理 gold、food |
| 諸侯邦交 | 有寫入 | LordInteractionResources.ts:34-41 |
| 諸侯兵力、金錢、名望、民心（選項裡的） | 沒寫入 | 同上，只處理 relation |
| 事件本身邦交 | 套兩次 | 引擎 WorldStageDirector.ts:529；面板又併入 ui/core/LordInteractionController.ts:278 |
| 飄字 | 沒套用的也顯示，如「troops −150」 | LordInteractionController.ts 的 STAT_LABEL／describeEffects |

實跑例子：
- war_player_border_probe 選出戰：邦交 -10 → 換季後 -11 → 按完 -23（-3 又套一次，再 -9）。兵力 -150 只出現在飄字。
- war_declare_formal 選安撫：換季後 -38 → 按完 -43（-20 又套一次，+15）。
- gift_jade_to_player 選回禮：換季後 5 → 按完 18（+4 又套一次，+9）。

錯過會怎樣：
- 不按就再換季（快轉等）：舊的留著累積，之後逐件出（LordVisitStore.ts 只清同季以後的）。讀碼推得。
- 重開遊戲：全部消失（LordVisitStore 只在記憶體，LordVisitStore.ts:12）。選項效果不套用；事件本身已在換季時套到諸侯的部分保留。第一年累積的也一樣。讀碼推得。
- 面板等 180 秒逾時只放行換季流程，面板不收（LordVisitPending.ts:10）。讀碼推得。

## ③ 有發生但玩家看不到
1. 日報抽不到的事件：每登入日只 2 則，下一季直接覆蓋事件池。
2. 同一天連換多季：當天日報已生成就不更新。實跑：同日換第 2 季後日報仍是第 1 季兩則；隔日只出第 3 季 6 件中的 2 件，第 2 季的 4 件從沒出現。
3. 和玩家無關的使計、打探、刺殺、天災、民變、外族、內政、聯姻、選美，除日報與閒聊外沒有畫面。
4. 開戰事件除一行摘要（只挑折損最多一場）外的其他場。
5. 事件實際改了哪些數值（諸侯兵力、糧草等）完全沒畫面列出。
6. 第一年的來訪在第二年前看不到，期間重開就永遠看不到。
7. 選項裡玩家兵力、名望、民心：看得到飄字，實際沒發生（反向問題）。

## ④ 候選：大廳「天下大勢」清單
- 開法：預覽建置網址加 `?worldDigest=1`。大廳主畫面左緣出現「天下大勢」鈕，點開列出本季全部事件標題，與你有關的排前面。打包版無效。
- 資料：日報已存的 `dailyNews.worldNews`，重開遊戲仍在。不改數值、存檔欄位、規則。
- 未成年當家不列結親與選美類。
- 限制：只有標題、不列數值；日報資料要登入過才會入存檔；鈕位置與彈窗版面沒在畫面上看過（直式、橫式都要看）。
- 檔案：ui/core/WorldDigestModel.ts、ui/components/WorldDigestEntry.ts、LS 掛一行、DailyWorldNews.ts 把 headlineOf 匯出、tests/WorldDigest.test.ts、i18n-requests/world-digest-r12(.translations).json。新檔沒有 .meta，要由編輯器產生。

## 驗證
- 綠：WorldDigest 4、DailyWorldNews 16、I18nMissingKeys 4、UiSelfDrawGuard 4、IterableSpreadGuard 3、LobbyMountGuard 5、WorldStageDirector 16、LordInteractionFlow 12、LobbyAdvanceSeasonGuard 1。
- 型別檢查：改到的檔 0 個新錯，TS2304|TS2552=0（repo 原有錯誤仍在）。暫時 tsconfig 已刪。
- 全套（r12＋我的情報補丁＋本包一起）24576 過、0 紅、4 跳。

## 沒查
- 實機／畫面截圖。
- 快轉換季路徑下各彈窗的實際行為。
- 他國背叛、掠奪、滅亡、諸侯戰事等不在目錄內的事件。

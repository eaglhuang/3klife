# dc-43 第一年後的「很久沒用」提示（預覽版限定、預設關）

## 開法
`?idleHints=1`（僅 Creator 預覽版）。第一年過後、大廳閒著時跳一則：一句話＋「帶我去」／「知道了」。

## 現有的待辦與導引（不重做）
- 大廳導流佇列 `ui/core/LobbyGuideQueue.ts:38`；首年進度提示 `core/systems/Year1ProgressHint.ts`（第一年專用）。
- 民心預警（dc-38，`ui/coreux/GovernorHallPage.ts:47-48`）、功能引導（dc-39）。
- 紅點與信箱沒有逐項盤完，本次只盤「有沒有使用紀錄」。

## 哪些功能有現成使用紀錄
| 功能 | 紀錄 | 本次 |
|---|---|---|
| 征伐 | 各勢力 `campaignSeason`（`core/systems/RivalNations.ts:109`） | 做 |
| 內政差事 | `domesticLog.lastSeason`（`GameSession.ts` domesticLog） | 做 |
| 通商 | `tradeSeason`（`RivalTrade.ts:63`），沒查到畫面入口 | 不做 |
| 打聽尋訪 | `findInquiries.season`，只有當季讀取介面 | 不做 |
| 外交送禮 | 沒有季序紀錄（只有拜帖錦囊 `giftLetterSeason`） | 不做 |
| 情報、虎符 | 沒有使用紀錄 | 不做 |
| 學府 | 只有進行中的修業紀錄，沒有「上次使用季」 | 不做 |

## 規則（暫定）
- 連續 4 季沒用；從沒用過的，季序滿 4（第一年過完）就算。
- 只提已解鎖的；征伐看太守府是否開放。
- 一季最多一則、同功能這次遊玩只提一次。**記在記憶體，重新整理會再提**（沒加存檔欄位）。
- `?moraleWarn=1` 且民心低於門檻、`?moraleWarnDemo=1`、`?featureIntro=1` 時不出聲。
- 自動內政寫的紀錄也算用過。

## 驗證
- r12＋本補丁全套 24567 過、4 略過、0 紅；tsc 0；缺鍵／自畫／資源繞過／展開守門與語法過。
- 全套跑的時候 `LobbyScene` 有一處型別錯（`session.cityEconomy` 不存在；`tsconfig.test` 沒載到該檔）。已改成 `session.cityMorale`，改後用全檔型別比對確認沒有新增錯誤；那一行沒有再跑全套（沒有測試會執行到大廳接線）。
- 可套上 r13（只做了套用檢查）。
- 大廳接線沒有自動測試，沒看引擎畫面。文字申請 `i18n-requests/dc-43-idle-hints.json`；新檔沒附 `.meta`。

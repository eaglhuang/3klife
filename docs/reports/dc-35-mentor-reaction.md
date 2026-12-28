# dc-35 導師課後說一句：畫面接法（底 v66-r8，預設關）

規則層：隊長另有候選（未推上來）。這份先用 `feat/instructor-reaction-lines-sparklines`（PROG-2-11838）的台詞庫接好畫面，換規則層時只要替換 `mentorReactionLineOf`。

## 顯示位置與所需輸入
| 路線 | 顯示位置 | 輸入 |
|---|---|---|
| 學府（本補丁已接） | `ui/core/AcademyFlowController.ts` 每回合結算後的提示（`_reportBreakthrough` 之後）；不動四個禁改檔 | 前後兩份快照：`gambleLastResult.outcome／eventId`、`lastTrainFx.breakthrough`、`childId`、語系 |
| 舊培育（NurtureService.train，未接） | `ui/core/NurtureFlowController.ts:505` 起組 `_notice` 的地方 | `log`、`inspirations`、`session.mentors`、`child.id`；台詞庫沒有對應這條路線的情境，要先定 |

- 開關：預覽版 `?mentorReaction=1`（`LobbyScene` 傳入）。
- 有台詞的結果只有：頓悟、賭一把大成功、賭一把失敗。普通課不說話。
- 不加存檔欄位、沒有新寫台詞；抽句前過 `isLineBlockedFor(childId)`。
- 請總PM看：賭一把的台詞提到「賭」「錢袋」，聽的人可能未成年；現有檢查不會擋這類句子。
- 驗證：r8 全套 24484 過、4 略過、0 紅；bypass 0、selfdraw 0、tsc 0；展開、語法、I18nMissingKeys、UiSelfDrawGuard、資源繞過點過。沒看引擎畫面。

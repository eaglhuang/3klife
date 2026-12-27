# v66：手機常見中斷演練（底 1434115db4）

全部 headless／讀碼，沒有真機、沒有引擎畫面。「實跑」＝有測試跑過；「讀碼」＝只看程式判定。
行號為 `assets/scripts/` 下、底版的行號。

## 修了一個
`docs/patches/phone-interrupt-v66.patch`：選擇視窗撥款時，錢包寫回會先存一筆「黃金已扣、事件還在」，下一筆才是完整的。兩筆之間關頁，重開會再問一次、再扣一次。
改法：大廳的金錢／轉蛋存檔延到同一動作做完才寫（`core/systems/CoalesceSave.ts`、`ui/scenes/LobbyScene.ts` `_saveGachaState`）。不改存檔欄位。窗口很短（兩次寫入之間），但同類扣款都走這條。

## ① 凍結 10 分鐘再恢復
| 時點 | 行為 | 結果 | 位置 | 要修 |
|---|---|---|---|---|
| 換季中 | 壓住存檔有 15 秒上限，凍結會到期放行 | 半套存檔重開補跑（SeasonInterrupt 實跑） | core/managers/GameSession.ts:10699、11513 | 否 |
| 抽卡動畫 | 只有跳過／點擊判定看牆鐘 | 不會爆量、不重扣（讀碼） | ui/kit/UiTenPull.ts:228-238 | 否 |
| 抽卡花錢二次確認 | 逾時重新提示 | 不直接扣（實跑） | core/gacha/GachaSpendConfirmGate.ts:23 | 否 |
| 結算窗 | 只有短 tween，無牆鐘 | 讀碼無問題 | ui/components/ResultPopupComposite.ts:431-583 | 否 |
| 學府上課 | dt 取牆鐘無上限 | 直接跳到課末、只結束一次；動畫等於略過（讀碼） | ui/coreux/AcademyMobileLessonScene.ts:738-756、772 | 否 |
| 年終典禮 | 依引擎 dt，每幀最多進一幕 | 若引擎給超大 dt 會一幀跳一幕、該幕音效擠在一起；引擎是否截 dt 未驗 | ui/components/YearEndCeremonyPanel.ts:253-266 | 待真機看 |
| 選擇視窗 | 無計時器 | 原樣等待（讀碼） | ui/components/EventModalView.ts | 否 |
| 按鈕忙碌鎖 | 8 秒過期 | 恢復後不會永遠按不了（實跑） | core/systems/TapGuardCore.ts | 否 |

## ② 關頁重開
| 時點 | 行為 | 結果 | 位置 | 要修 |
|---|---|---|---|---|
| 換季中 | 四步做完才放行寫檔；漏結在下次換季前補 | 既有測試實跑通過 | ui/scenes/LobbyScene.ts:9545-9598 | 否 |
| 抽卡動畫 | 扣款與入冊同一批、動畫在後 | 不會只扣不給（讀碼；GachaAsyncWindowE2E 等在全測內） | core/services/LocalGachaService.ts:583-600 | 否 |
| 結算窗 | 戰鬥接續已驗，不重做 | — | — | — |
| 學府上課 | 先落盤、後演動畫 | 關頁只少看動畫（讀碼；權威端落盤時機未逐行追） | ui/core/AcademyFlowController.ts:1738-1750 | 否 |
| 年終典禮 | 賞賜在結算時入帳；未看完下次重開 | 既有 YearEndSettlement 測試在全測內 | ui/scenes/lobby/LobbySeasonPanels.ts:324-340 | 否 |
| 選擇視窗（撥款） | 兩次寫檔 | **修掉**（實跑） | GameSession.ts:6743-6781、LobbyScene.ts `_saveGachaState` | **已修** |
| 選擇視窗（提親） | 清提親與入冊同步後才存 | 只會整筆有或整筆無（讀碼） | GameSession.ts:5240-5263 | 否 |
| 放走俘虜頓悟 | 先學（會存）後扣款 | 中間關頁＝玩家賺到、不虧（讀碼） | ui/core/PrisonerEpiphanyAsk.ts:19-21 | 否（需要再說） |

## ③ 50ms 連點 5 次
全域 `TapGuard`（同一節點 300ms 內只收一次，實跑）擋下引擎觸控；六處按鈕名稱都不在「可連點」名單（讀碼）。另有各自旗標：換季 `_advancingSeason`、抽卡 `_gachaPullPending`＋`runExclusive`、典禮 `ceremonyClaiming`、學府 `_busy`＋1.5 秒、事件窗只回呼一次。沒要修的。

## ④ 載入失敗（全部讀碼）
| 處 | 失敗時 | 可重試 | 位置 | 要修 |
|---|---|---|---|---|
| 大廳背景面板（含典禮、事件窗類） | 提示「請重新進入大廳再試一次」 | 要離開大廳再回來；同次不重掛 | ui/core/LobbyMountScheduler.ts:121-135 | 建議另案（直接重掛有重複節點風險） |
| 抽卡卡池／台詞 | 10 秒逾時給空值或提示 | 再點一次 | ui/core/GachaFlowCoordinator.ts:133-188 | 否 |
| 抽卡／武將圖 | 只記警告、圖留空 | 無提示 | — | 小瑕疵，未修 |
| 結算窗 | 15 秒逾時改出緊急卡 | 下次再掛 | ResultPopupComposite.ts:388-405 | 否 |
| 學府課堂素材 | 照樣開演、缺圖 | 不轉圈 | AcademyMobileLessonScene.ts:404 附近 | 否 |
| 整個大廳卡住 | 45 秒出重新載入鈕（背景回來可能立刻出現） | 可 | ui/scenes/LobbyScene.ts:6203-6211 | 否 |

## 驗證
tsc 0、守門 0、全測 23811 過／5 紅（缺圖，環境既有）。新增 `tests/PhoneInterruptDrill.test.ts`。

# DC-57 戰場按鈕與導流清查（wt-57，基底 8dfd9c90e4）

清查方式：grep 列出事件綁定後讀碼追 handler，沒有開遊戲實機或瀏覽器點按。

## 清單
| 入口 | 去處 | 結果 |
|---|---|---|
| 戰鬥準備頁：關閉／確認出戰 | 關窗、進模式流程或戰場 | 正常 |
| 準備頁：換主將／參謀／後勤 | 選人面板或點名面板 | 正常 |
| 準備頁：選虎符、篩選、完成 | 卡組面板 | 正常；卡組存檔失敗只記 log（只列出） |
| 準備頁：一鍵最佳陣容／復原 | 寫入編制，失敗有通知文字 | 正常；存檔丟例外未接（只列出） |
| 準備頁：更多（預設、邀援、總覽、組合、場景戰法） | 對應功能 | 正常（僅讀入口，未逐一追到底） |
| 開戰 `_startBattle` | 切戰場 | 扣攻城壽命等丟例外時沒有提示（只列出） |
| 戰場載入失敗 | 重試／重新整理面板 | 正常 |
| 直拿「先不打」 | 回大廳 | 正常 |
| 結束回合（含二次確認） | 推進回合，擋下時有提示 | 正常 |
| 計謀、出陣／取消放置、單挑彈窗 | 目標選取／放置／單挑 | 正常 |
| 奧義鈕：蓄力中、已用、體力不足 | 提示 | 正常 |
| 奧義鈕：敵方行動中 | 原本靜默 return | 已修 |
| 代打鈕 | 開關代打 | 正常 |
| 跳過演出（沒開代打，灰鈕）：桌機頂欄 | 原本靜默 return | 已修 |
| 跳過演出（沒開代打，灰鈕）：手機選單 | 沒反應 | 只列出（直屏大頭戰場檔） |
| 倍速、戰報開合／展開 | 切換 | 正常 |
| 頂欄設定鈕 | 設定面板 | 已修：載入失敗原本沒提示 |
| HUD 設定／退出、手機退出 | 設定面板（撤退在內） | 正常 |
| 設定：音樂、音效、頓格、減少動態、自動暫停、看整盤、繼續 | 切換／關窗 | 正常 |
| 撤退（按兩次） | 戰敗結算；結算窗關著會重開 | 正常 |
| 手機選單「說明」（沒有提示，灰鈕） | 沒反應 | 只列出（直屏大頭戰場檔） |
| 手機：戰況、部將、回到我方、奧義說明 | 面板／鏡頭 | 正常 |
| 頭像、敵軍師小牌 → 主將快覽 | 快覽小窗 | 已修：小窗載入失敗後點了沒反應 |
| 輔助將領卡：發動 | 施放，失敗有提示 | 正常；冷卻中灰鈕不提示，卡面有狀態（刻意，只列出） |
| 兵力不足面板：改派／詳情／知道了 | 對應動作 | 正常 |
| 自動暫停提示：繼續／我來指揮 | 接續流程 | 正常 |
| 結算：返回大廳（舊卡、勝利版、新戰果頁、保底卡） | 回大廳 | 正常 |
| 結算：戰報／回戰果、展開明細 | 切頁 | 正常 |
| 結算：再打一場 | 重新開戰 | 已修：開戰丟例外時結算窗已收、停在戰場 |
| 結算：阿米免費重打 | 重打 | 已修：沒開始時按了沒反應 |

## 只列出（未改）
### 歸「戰場專家」：`assets/scripts/ui/components/BattlePhoneHud.ts`
判定：檔頭 @spec-source 是手機戰場版面規格-1222，是直拿手機戰場的介面總管，近期改動多為直拿版面。注意它橫拿手機也共用，下面兩處在橫拿同樣沒反應；我原本改了，已用 `git show HEAD:檔` 撤掉。
- `BattlePhoneHud.ts:744` 跳過：現為 `() => { if (auto) this._press('BtnSkip'); }`。建議改 `() => this._press('BtnSkip')`，灰階照留；橋接層（本次已修）會提示「開著代打才能跳過演出」。
- `BattlePhoneHud.ts:748` 說明：現為 `() => { if (hasHint) this._openPanel('help'); }`。建議加 else：`services().event.emit(EVENT_NAMES.ShowToast, { text: battleTr('battle.phone.no_hint', '目前沒有教學提示') })`，要匯入 `EVENT_NAMES`，新鍵 `battle.phone.no_hint`（en: No tutorial tip right now／zh-CN: 目前没有教学提示／ja: 今はチュートリアルのヒントがありません）。

### 其他
- 再打一場不會呼叫 `turnFlowManager.resetAutoPause()`，自動暫停的次數沿用上一場（該函式註解寫「含重打」）。
- 敵方行動中拖兵卡放下，提示是「只能放在底線」，原因不對（`DeployComposite.processDragEnd`）。
- 上表標「只列出」的三項（卡組存檔失敗、一鍵陣容存檔例外、開戰前扣壽命例外）。

## 修改檔案
- `battle/views/BattleUIBridge.ts`、`BattleScene.ts`、`BattleSceneFlow.ts`（移除改完後沒人用的 `onReplay`）
- `ui/components/BattleLogComposite.ts`、`GeneralQuickViewComposite.ts`
- `tests/BattleDeadButtons.test.ts`
- `i18n-requests/dc-57-battle-buttons.json`、`.translations.json`（3 個新鍵）

## 驗證
- BattleDeadButtons：舊碼 1 過 7 紅（過的是「正常開戰不跳視窗」對照組），修後 8 過 0 紅；撤掉手機選單那條後，現為 7 過 0 紅。
- 57 套相關與守門測試全部 0 紅（明細 `../out/dc57-tests.log`）。撤掉 BattlePhoneHud 後重跑了本檔、BattlePhone*、四個守門、四個檢查與型別。
- check-ts-syntax、i18n-requests-check、check-resource-bypass、check-api-bypass 皆 exit 0。
- `tsc -p tsconfig.test.json` 0 錯；全檔型別 356（與基底同），TS2304/2552 = 0。
- 沒跑全套、沒 push。

## 沒驗到
- 沒有實機／引擎畫面：新視窗與提示的位置、是否被結算窗蓋住，未目視。
- 測試中的確認視窗以替身記參數，沒有真的建節點。
- `BattleScene.onReplay` 回傳 Promise 只有型別檢查，沒有直接測試。

## git stash 事故
- 我用了 `git stash push/pop` 做紅燈，stash 清單各工作樹共用。收到停用指示時中止了背景腳本，當時 6 個檔停在 `stash@{0}`。
- 已用 `git diff HEAD f2300416798131d2b9ed9db8d29040b3518b09a5` 套回 wt-57，逐檔比對一致；之後紅綠燈改用複製備份（`../out/dc57-bak`）。
- 沒有 drop：清單裡 `stash@{0}`（f230041679，09:31:35，只含我當時的 6 個檔，含已撤掉的 BattlePhoneHud 改動）是我留下的重複副本。別的工作樹若執行 `git stash pop` 會把它套進去，建議由協調端確認後 drop。
- wt-57 目前只有戰場改動，沒有別人的檔案，所以沒有產生 rescue patch。
- 另外看到 wt-56 與 wt-58 都改著同樣兩個檔（`LifeProtoScene.ts`、`LifeStreetEntry.ts`），可能串樹，我沒有動，請協調端查。

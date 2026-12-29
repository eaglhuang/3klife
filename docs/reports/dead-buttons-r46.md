# r46 「按了沒反應」掃描（只列清單，未改程式）

- 基準：cloud/v66-r46，SHA 2b6fe4e993746470835e1118e2d01dddc5b61fa4
- 範圍：assets/scripts（3411 個 .ts）。依派工單排除 ui/world/*、監獄、學府四類檔（AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout）。
- 方法：關鍵字抓按鈕綁定（onClick、TOUCH_END、addClick、onAction、onTap 等），再用四類訊號篩候選：(1) 空處理函式、(2) 可選呼叫未接（`?.()`）、(3) 只印 log、(4) 條件不符直接 return。
- 候選量：5647 筆（guard_return 3860、optional_call 1504、empty_handler 280、log_only 3）。其中 guard_return 多為噪音，未逐筆判定。
- 本報告只收「經查證確實會按了沒反應」的項目，有作用的不列。

## 一、確認的死按鈕（前 15 個，依嚴重度）

本次查證後，確認的死按鈕只有兩處，皆為季報的同一組動作。

1. **季報「調兵守城」**（中）
   - 渲染：`assets/scripts/ui/world/SeasonShowLayer.ts:744–747`，按鈕 `act_${a.id}`，文字 `season_show.action.defend`（SeasonShowTexts.ts:47，「調兵守城」）。
   - 處理：`SeasonShowLayer.ts:747` 的 `this._opts?.onAction?.(a, h)`，生產端沒有傳入，無預設處理。
   - 實際：目前不會出現。`SeasonShowLayer` 在生產碼從未被 new（只有 type import），季末演出由 `SeasonParadeLayer` 負責，它沒有頭條按鈕。
   - 玩家路徑：換季 → SeasonCycleMount 自動開季末演出 → 頭條按鈕（按鈕不存在）。自動演出預設開（SeasonAutoShowPref.ts:18）。
   - 建議：未接線的功能，需 T 裁示是否接到出征入口（未驗）。
   - 注意：這是「未完成功能」而非玩家可見的按了沒反應，因按鈕實際不渲染。

2. **季報「求援」**（中）
   - 同上檔案與機制，文字 `season_show.action.askAid`（SeasonShowTexts.ts:48）。
   - 建議：可參考 GameSession.ts:3532–3565（盟軍求援／邀請流程，未驗證對應）。

## 二、低嚴重度（未接線）

3. **編組畫面的「確認／返回」**（低）
   - `assets/scripts/ui/core/AcademySupportDeckController.ts:126／132`（btnDeckBack、btnDeckConfirm）。
   - 查證：`git grep` 在 r46 的 assets/scripts 中只找到定義與型別引用，沒有實例化。現行編組入口是 `AcademyFlowController.ts:675`（supportFormationConfirm）。
   - 玩家：走不到，因此不會發生「按了沒反應」。屬殘留程式碼。
   - 注意：此檔不在學府四類檔之列，但與學府流程相關，請 T 確認是否要排入。

## 三、不確定（待查）

4. `ui/life/cocos/LifeProtoScene.ts:6505`：`b.onTap?.()`。未逐一核對所有按鈕是否都有傳入 onTap。若有按鈕沒傳，會是按了沒反應。
5. `battle/views/BattleUIBridge.ts:2991`：`_showRestartFailed(button, onClick?)`。失敗時若 host 無效則呼叫 onClick；onClick 的呼叫端未追到。低。
6. `ui/core/SeasonChroniclePopupController.ts:246`：`this._deps.onClosed?.()`。接線未查到；只影響回呼，關閉動作本身生效。低。

## 四、查證後判定為誤判（不列為問題）

- `shared/reward/RewardPresentation.ts:75`：預設 log（console.warn），不是按鈕。
- `ui/core/OrientationManager.ts:135`、`PrisonerDisposalController.ts:226`：內部 log，非按鈕。
- `TenYearTrialPage.ts:66`：刻意的空 handler。
- `battle/views/BattleUIBridge.ts:2991` 的 fallback 路徑（見第三節第 5 項）以外的 `_showRestartFailed` 呼叫：有 fallback，不算死。

## 五、覆蓋範圍與限制（請 T 注意）

- ui/core、ui/components、ui/coreux（A 組）：候選 859 筆（空處理 116、可選呼叫 741、log 2）。超過 60 筆上限，只逐筆看了約 30 筆有前後文的按鈕，其餘未逐筆。
- 其他目錄（B 組）：候選約 900 筆；抽查約 12 處，未逐一讀取。主要流程頁（battle/views、ui/scenes、ui/life/cocos）抽樣未發現明顯死按鈕。
- 掃描腳本限制：綁定用關鍵字比對，抓不到動態綁定、資料驅動綁定與 prefab 內綁定；箭頭函式以正則抓標頭，有誤判；if 跨行的 return 不抓。
- 因此本報告**不是完整掃描**。它只能說明：在目前的抽查範圍內，沒有發現玩家常走到的、按了沒反應的按鈕；確認的兩處皆為季報未接線功能。

## 六、方法與可重現性

- 候選清單與腳本在 lite 的 scratchpad（未推送）。需要時可重產。
- 所有查證皆以 `git show 2b6fe4e9:<file>` 或 `git grep 2b6fe4e9` 完成，未 checkout。

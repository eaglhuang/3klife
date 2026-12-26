# 第一年工項 1＋2（wt-fy 本地 commit 5dccaccc78，底 01c750fbdf，未 push）

## 做了什麼
- core/systems/FirstYearFlow.ts＋data/first-year-flow.json：開關預設關，?firstYear=1 只在預覽模式可開。
- GameSession：isReworkSave／isCivilianYear；開關開時開新局只有六少年（youth 版、不登記義子）、趙雲帶隊；
  讀檔對帳看到六少年名冊就不補登義子（只看名冊，舊檔不會符合）。不加存檔欄位、沒有新畫面字。
- 測試 FirstYearSixYouths 4 例（真 GameSession）。

- 追加 commit 76bbd74ece：網址參數僅預覽；開關開不抽開局紅顏（不再顯示「已加入名冊」與通知）。

## 驗證
- tsc 0 錯。新套件 7 例與相關套件全過；全套沒跑。
- 突變：拿掉分支 2 紅、拿掉對帳略過 1 紅、分支恆開 1 紅；追加五種（旗標檢查、門檻、第一年、預覽把關、紅顏）各 1 紅；已還原。

## 切換日要刪
- startNewGameWithStarters 的舊內容（十將、紅顏、includeStarterYouth、幼苗兩段）、StarterRosterOptions 的 include*／youth 選項、
  starter-youth-config 的 candidates／defaultPickId、三選一畫面（youth-pick）、isFirstYearReworkOn 的讀取與開關。
- _reconcileStarterAdoptees 的略過要保留（舊檔仍有開局義子）。

## 沒驗到／開著開關時還不能玩
- 沒實機、沒 Cocos 預覽；新 .meta 的 uuid 是手動產生的。
- 畫面開場仍走六將登場、轉蛋、三選一，結果被忽略（工項 3）。
- 六少年未結業不能出戰；趙雲只是記為主將，進戰場會退回寫死的 zhang-fei（工項 6）。
- 六少年照算俸祿，非主將者欠薪可能下野；沒試過連過幾季。大廳任務、收成等依賴可出戰武將的地方沒查。

## 沒有新欄位做不到的步驟
- 工項 1、2：沒有。整張工單目前只找到工項 16（過一年的進度，pendingAcademyYearSeasons，待 Duet 看格式）。
- 弱點：六少年若走到只剩一位，名冊判定會失效。

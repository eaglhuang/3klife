# 借調自家武將入口：接法說明（底 cloud/v66-r34 a3dc1db14b）

本次只寫說明，沒有改程式。原因：這個入口屬於「城況頁 → 官員分頁」，r34 裡沒有這個畫面（`CityStatusPanel.ts` 只在尚未併入的 `feat/v66-integrate-ui`）。在 r34 自建等於另開新頁，之後也會和該分支撞檔。

## 規則在哪

r34 的程式與文件查不到「借調」二字。依 r34 交付信「借調自家武將、打探，都有規則但沒有按鈕入口」，判定指的是：把已任他職的自家武將調到這一格。此對應是推定，請先確認。

- `GameSession.setOfficerAppointment(cityId, postId, generalId, move)`：已任他職且 `move=false`，回 `{ ok:false, reason:'busy', city, post }`；`move=true` 從舊職拿下再任。
- 介面 `CityScreenApi`（`core/systems/CityContract.ts`），入口物件 `GameSession.cityScreen`。
- 開關：規則端已有 `?cityTribute=1`；畫面端（未併分支）有 `?cityPagesOn=1`。兩個都預設關，不需要再加 `?borrow=1`。

## 接按鈕前要先補的兩處（本次只列，未改）

1. `GameSession.cityScreen` 的 `setOfficerAppointment` 只轉三個參數，`move` 被丟掉。畫面走這個入口永遠調不動。
2. `officerChangeCheck` 沿用選人表的停用判定，他職武將一律回「已任他城」。所以直接呼叫 `GameSession` 帶 `move=true` 也會失敗（r34 實測 `officerChangeCheck`：同一城兩個官位、同一人，回 `ok:false`、`已任他城`）。修法方向：`move=true` 時，檢查前先把此人從任命表拿掉（`removeOfficer`），其他擋下條件（出征、受傷、關押、活教官限文學掾）照舊。
   現有測試 `CityDevelopment.test.ts` 的 move 段落在名冊只有一人時整段跳過，沒有蓋到；補修時請固定放兩位武將。

## 畫面接法（併入 v66 整合線之後）

- `CityStatusPanel` 官員分頁的 `onPickSlot(officeId)` 目前只回傳事件，沒有選人清單；資料也還是 `CityOfficialsFake`。先改接 `officerPostsView`、`officerCandidates`、`setOfficerAppointment`。
- 選人清單沿用 `ui/kit` 彈窗與按鈕，不另開頁。`officerCandidates` 會把他職者標成不可選，清單需能分辨這一種並顯示「借調」鈕。
- 流程：按「借調」→ 不帶 `move` 呼叫 → 收到 `busy` 就用確認窗寫出舊城與舊官職 → 確定後帶 `move=true` → 重讀官員資料。開關關著時不建任何節點。
- 建議翻譯鍵（接的時候再開 i18n-requests）：`city.officials.borrow`＝借調；`city.officials.borrow_confirm`＝{0}目前任{1}{2}，要借調過來嗎？

## 存檔

不需要新欄位。任命沿用 r34 的城記錄（`cityExtra`）。

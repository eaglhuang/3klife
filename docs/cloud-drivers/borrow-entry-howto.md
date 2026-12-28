# 借調自家武將入口：接法說明（底 cloud/v66-r35 ab96c46db1）

畫面按鈕尚未接；規則端缺口已由 `docs/patches/borrow-retake-r35.patch` 補上。未接原因：這個入口屬於「城況頁 → 官員分頁」，r35 裡仍沒有這個畫面（`CityStatusPanel.ts` 只在尚未併入的 `feat/v66-integrate-ui`）。在 r35 自建等於另開新頁，之後也會和該分支撞檔。

## 規則在哪

r34 的程式與文件查不到「借調」二字。依 r34 交付信「借調自家武將、打探，都有規則但沒有按鈕入口」，判定指的是：把已任他職的自家武將調到這一格。此對應是推定，請先確認。

- `GameSession.setOfficerAppointment(cityId, postId, generalId, move)`：已任他職且 `move=false`，回 `{ ok:false, reason:'busy', city, post }`；`move=true` 從舊職拿下再任。
- 介面 `CityScreenApi`（`core/systems/CityContract.ts`），入口物件 `GameSession.cityScreen`。
- 開關：規則端已有 `?cityTribute=1`；畫面端（未併分支）有 `?cityPagesOn=1`。兩個都預設關，不需要再加 `?borrow=1`。

## 規則端（已補）

1. `GameSession.cityScreen.setOfficerAppointment` 現在會轉 `move`。
2. `officerChangeCheck` 多一個最後參數 `move`：`true` 時檢查當此人沒有舊職，舊職由 `appointOfficer` 清掉；沒帶照舊回「已任他城」。出征、受傷、關押、活教官限文學掾等擋下條件不變。
3. 測試：`tests/OfficerAppointModel.test.ts`「借調」（兩城兩將）。

## 畫面接法（併入 v66 整合線之後）

- `CityStatusPanel` 官員分頁的 `onPickSlot(officeId)` 目前只回傳事件，沒有選人清單；資料也還是 `CityOfficialsFake`。先改接 `officerPostsView`、`officerCandidates`、`setOfficerAppointment`。
- 選人清單沿用 `ui/kit` 彈窗與按鈕，不另開頁。`officerCandidates` 會把他職者標成不可選，清單需能分辨這一種並顯示「借調」鈕。
- 流程：按「借調」→ 不帶 `move` 呼叫 → 收到 `busy` 就用確認窗寫出舊城與舊官職 → 確定後帶 `move=true` → 重讀官員資料。開關關著時不建任何節點。
- 建議翻譯鍵（接的時候再開 i18n-requests）：`city.officials.borrow`＝借調；`city.officials.borrow_confirm`＝{0}目前任{1}{2}，要借調過來嗎？

## 存檔

不需要新欄位。任命沿用 r34 的城記錄（`cityExtra`）。

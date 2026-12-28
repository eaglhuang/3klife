# dc-77：活教官接線（?powFour=1）

套用順序：`cloud/v66-r33`（824d55e312）→ D 線 `fields-base-r32-v3.patch` → `docs/patches/dc-77-live-tutor.patch`。名單用 `_saveExtra.livingInstructors`，沒開新欄位。沒跑整套、沒看畫面、沒上真機。

- 勸降成功（處置彈窗、監獄招降）跳窗選「當武將／當教官」；只有成年（年齡不明不問）、非帶隊主將才問。
- 教官：不能出征（含非上場不可的關）、支援位、守城、派遣、大廳任務、閒置提案；學府教官清單多一張臨時卡（`tutor-{id}`，不寫進教官卡庫）。婚配沒改，照原規則。
- 名單清理：讀檔、月俸離隊、戰死時；平常讀取時也只認名冊裡活著的人。開關關著完全不生效、名單原樣保留。
- 借調：找不到「自家武將被借出」的入口，沒做。
- **請隊長整合**：任官那行把 `officerChangeCheck` 的 `isTeacher` 接 `(id) => session.isLivingInstructor(id)`。沒接之前教官仍可任別的官職。
- 四類學府版面檔、localserver／shared／nurture 沒動；`rule-ver-fingerprint` 通過。
- 新文字鍵在 `i18n-requests/PROG-dc-77-live-tutor*.json`（檔名用 PROG- 開頭，SortieLoadoutWindow 守門才認）。
- 未做：俸祿、再勸上陣（等總PM）；名單上的「教官」小籤。

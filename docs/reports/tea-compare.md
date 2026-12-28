# 泡茶比對結論與 dc-31（02:53 UTC）

- `feat/life-tea-panel-1212`（9046dffdc）比我的 dc-28 完整（多了請在場武將喝茶、好感、反應台詞）。以它為主。**dc-28 作廢，不要套。**
- `dc-31-tea-panel-entry.patch`（底 r5）：舊分支的 LifeTeaPanel／Model／InviteModel＋測試、資料檔 `invite` 區塊（數值照舊分支，暫定）、20 個文字鍵走 `i18n-requests/tea-panel-1212.json`（3 個和既有鍵同字，可改重用）、LifeProtoScene 茶館入口（預設關，預覽版 `?teaBrew=1`）。dc-28 只留開關與次數記錄（lifeStreetDay）。
- 驗證：tsc 0；LifeTeaInviteModel 6、LifeTeaPanelModel 3、TeaEntryFlag 1、TeaBrewing 11 全過。**沒跑全套、沒在引擎看過畫面。**
- 沒搬、送裁：舊分支的存檔欄位 `lifeSkills.__teaBrew`（LifeTeaBrewSave、LifeWorks、EconomySaveGuard、GameSession）。現在用當季次數代替，新手保底只認第 0 季第一杯。
- 下午可接：好感請喝茶沒有次數上限（靠 dc-26 每季 20 擋）；`feat/life-teahouse-opening-1212` 的茶館開場畫面（底上已有 TeahouseOpeningFlow 規則，畫面未搬、未細比）。
- `docs/prototypes/cloud/e12-tea.html` 是照 dc-28 規則做的原型，沒有請喝茶。

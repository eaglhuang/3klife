# 連按兩次查核：三個未驗項目結案（底 cloud/v66-r43 1a919dde5＋四個補丁）

| 項目 | 結論 | 依據 |
|---|---|---|
| 送禮 LifeProtoScene.ts:2792（作品送禮） | 不會做兩次 | 確認框先 await，但 GameSession.giftLifeWork 在 :3847 同步 take 作品；第二次找不到作品回 null |
| 獄中勸降 PrisonCellController.ts:158 | 不會做兩次 | recruit() 以 _recruiting 同步旗標擋連按（:143-144）；唯一呼叫端 |
| 出征前偵查確定鈕 | 不會做兩次，且不扣款 | btnScoutSortie／btnScoutQuick → ScoutPanelController.sortie／quickSortie；_finish 同步清 _resolve，第二次 isOpen 為 false |
| 斬首確認窗（順手修） | 會開出第二個窗 → 已修 | 新增 _beheadConfirmOpen：窗開著時再呼叫回 false，關窗後才能再開 |

注意：送禮與勸降仍有一個非按鈕的入口風險（session 層未防重入），但目前唯一的按鈕路徑都被擋住，未改。

補丁：docs/patches/ui-behead-single-r44.patch（只含斬首窗與其測試；不含升級確認框的改動）。
驗證：補丁在 1a919dde5＋四個補丁的暫存索引上 git apply --check 通過。
測試：BeheadConfirmSingle 紅 → 綠；與監獄相關測試＋三支守門共 47/47 綠；tsc 0 錯誤。

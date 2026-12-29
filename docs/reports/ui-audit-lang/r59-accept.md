# r59 換存檔驗收（T 裁示）

## SHA
- 底 r59：c1282c30f80061fa4745c001a8025c6c51ad5afd（cloud/v66-r59）
- r58：447e590adcbc683c59f3b6e4c69f3d27c75580a8
- r57：17e50a1d1b69837603b3484789927bc5703b5293
- B2 樣本來源：288f7151cf5f3a8846fd6656441051407c82f4a8:docs/reports/unseen-screens-b2/y3-spring-save.json（已重取到 /dev/shm/b2y3.json；原檔不存在）

## 工作樹
- 新開 detached：r87-wt-r57、r87-wt-r58、r87-wt-r59（node_modules 以 cp -al 硬連結自 cs-onoff-wt）
- 腳本 r59-b2-roundtrip-svc.ts 未改，以 R_ROOT／R_IN／R_RAW_OUT 指定

## 結果（B2 樣本，每組 3 輪，雙向）
- r58 讀存（樣本→r58）：綠。第1輪僅 pristine 新增，其餘 0。
- r59 讀存（樣本→r59）：綠。同上。
- r58 存 → r59 讀：綠。差異 0。
- r59 存 → r58 讀：綠。差異 0。
- r57 讀存：綠。
- r57 存 → r59 讀：綠。差異 0。
- 最終狀態逐鍵比對（扣 savedAt、rev、progressSeq.at/n、bak*）：r58 與 r59 皆 782 鍵，差異 0。
- commandOutbox：樣本 394 筆（seq 1..394 連續），各組讀存前後皆 394，不變。
- nurture.sessions：皆 []，不變。nurture.admission：皆 {"season":-1,"used":0}，不變。
- bak 三條：每組每輪皆綠（bak 等於存前主檔、可解析、份數 ≤ 1）。

## 結果（服務層樣本 r59-sample.json，雙向）
- r58 讀存、r59 讀存、r58↔r59 雙向：皆綠，差異 0，bak 三條綠。
- 樣本本身沒有 commandOutbox 與 nurture 欄位（kv["player.save"] 無此兩鍵），故「commandOutbox 不變」與「admission 不變」只是 undefined = undefined，驗證力弱。
- 樣本計數（以 r58 建置時的檔案為準，未重建）：卡組 0（deck: []，建置腳本自己也記為不符，期望 4）；兵符 18；虎符 2；roster 14。
- 未重建：r59-sample-build.ts 走 GameSession + PlayerSaveService（直連 MemoryStorageAdapter），不是 ServiceLoader store；且卡組 0 的根因（normalizeDeck 過濾）未查明。故不強行重建，也不手改樣本。

## r59 欄位異動
- 無。r59 相對 r58 的存檔欄位：0 筆（扣除上述排除項）。

## 未完成
- 服務層樣本的卡組 0 與結緣（lifeBonds 未進存檔）未解。
- 服務層樣本缺 commandOutbox、nurture，無法驗該兩項。
- 未以 ServiceLoader store 重建服務層樣本。
- B2 樣本的出戰（出戰鈕、阻擋理由）仍在 UI 層，headless 不能驗。
- 腳本檔頭與輸出的樣本文字寫死為 B2，服務層輸出標題仍寫 B2（以 R_IN 為準）。

## 產物（ui-audit-lang 內，只新增）
- r59-accept-b2-r58-r59.out.txt
- r59-accept-b2-r57-r59.out.txt
- r59-accept-svc-r58-r59.out.txt
- r59-accept.md（本檔）
- 未新增腳本（沿用 r59-b2-roundtrip-svc.ts）。

## 限制（主筆補記）
- 三份 out.txt 的「工作樹：…r86-wt-r58」字樣是腳本寫死的字串（r59-b2-roundtrip-svc.ts 的 R58 常數），不是實際 ROOT。r57 段的 ROOT 以環境變數 R_ROOT 指定，但 log 本身無法證明它真的跑在 r57 工作樹上，這段只靠 lite 自述。
- 服務層樣本（r59-sample.json）缺 commandOutbox 與 nurture，卡組 0；只能說「讀存不丟」，不能說「已驗卡組與結緣」。
- B2 樣本（288f7151）的 commandOutbox 394 筆、admission、roster 讀存前後一致，這一項是實證。

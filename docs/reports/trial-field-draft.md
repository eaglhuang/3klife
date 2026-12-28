# 歷練存檔欄位草稿（未核准、未接線；底版 1330590caa）
「歷練」＝子嗣十歲歷練四路大富翁（doc_spec_1180，`docs/遊戲規格文件/系統規格書/子嗣十歲歷練四路大富翁與職業屬性規格書-shards/`）。
依據：shard-h.md:131-169（§11.2 欄位）、shard-c.md:110-128（一子一次、暫離、固定種子）、`TenYearTrialEngine.ts`（TrialState）。
欄位（皆選填）：roster 項目 `careerAttr`／`trialResult`／`trialFlags`；快照根層 `trial`＝childId、status、abnormalExitCount、worldClockAtStart、state（整份 TrialState）。
假設：status 用 running／settling／done；completedSeason 為絕對季數；`trial` 同時只有一筆；careerAttr 限整數 0~100。
缺口：§11.2 沒列心願路線（§5.4 要求先存後顯示，shard-d.md:54-58），本草稿未加；track、道具庫存等還原必需欄位表中未列，故存整份 state；settling 語意、多子佇列未定。
缺口：雲端同步白名單無 `trial`／（roster 內欄位不受根層白名單限制），接線時要加，否則只留本機。
舊版互讀：以現行未接線版當舊版，重存兩次不丟（靠 `unknownSaveFields`，PlayerSaveService.ts:865）；更早、無此機制的版本未測，根層 `trial` 可能被丟。
大小（UTF-8 bytes，martial 路、16 組種子抽樣，非上限）：`trial` 開局 1828、最大 2352；孩子結果欄位最大 231。
驗證：新測試 5/5；相關存檔與歷練測試 203 過、1 略過；tsc -p tsconfig.test.json 0 錯；全套沒跑。新檔不附 `.meta`（依規矩，已自補丁移除）。

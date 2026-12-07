# 舊存檔遷移盤點（1207） — 二、存檔頂層欄位（PlayerSaveService）

> 這是 `舊存檔遷移盤點_1207.md` 的「二、存檔頂層欄位（PlayerSaveService）」分片。完整索引見 `../舊存檔遷移盤點_1207.md`。

## 二、存檔頂層欄位（PlayerSaveService）

存檔讀回採逐欄明確映射，未列入 `validatePlayerSaveSnapshot` 回傳物件的頂層欄位會被丟棄。

| 欄位 | 舊檔缺欄預設 | 需遷移步驟 | 測試現況 |
| --- | --- | --- | --- |
| `academy`（學府修業紀錄） | 無進行中修業（`normalizeAcademyRecord` 回 null） | 否（選填，版號不升） | 有：`GameAcademySaveStore.test.ts`（舊檔無 academy、往返、壞資料） |
| `academy.frozenGameTime` | 以存檔當下時鐘補 | 否 | 有：`GameAcademySaveStore.test.ts` 的 normalize 案例 |
| `occupancy`（人員占用） | 空表；學府占用由學府紀錄對帳重建 | 否 | 部分：22 個測試檔提及 occupancy，未逐項確認對帳重建案例 |
| `legacyCount` | 0 | 否 | 有（2 檔） |
| `legendaryMentoringUsedIds` | 空陣列 | 否 | 有（2 檔） |
| `familyState` | 空表 | 否 | 有（2 檔） |
| `infusionRecords` | 空陣列 | 否 | 有（1 檔） |
| `clanPrestige` | 0 | 否 | 有（`ClanPrestigeSave.test.ts` 等 12 檔） |
| `familySystemUnlocked` | 未解鎖 | 否 | 有（1 檔） |
| roster 武將血緣欄位（`fatherId`／`motherId`／`parentIds` 轉 `mentorIds`；`clanId`／`clanName`／`nobleHouse` 轉 `shimenId`／`shimenName`；`originalSurname` 回填 `surname`） | 1.0.0→1.1.0 遷移處理 | 已有（`PLAYER_SAVE_MIGRATIONS`） | 有：`PlayerSaveLineageMigration.test.ts` 4 案 |
| `nurture` 會話與畢業紀錄內的舊血緣欄位 | 同上 | 已有 | 有：同上（含 nurture 案例） |
| 1.1.0 但殘留舊血緣欄位（#2898 漏轉） | 每次讀檔掃一次，冪等 | 已有 | 有：同上第 135 行案例 |

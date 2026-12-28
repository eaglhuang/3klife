# 城市待裁兩份（不併）
底：cloud/v66-r39（e47c5b75）＋city-fix-1＋city-fix-2；套序 city-hold-1-season-xp-r39.patch → city-hold-2-empty-slot-r39.patch（2 也可單獨套）。皆只影響 ?cityTribute=1。
開法 1：city-exp.provisional.json 的 playerSeasonExp 改正整數（預設 0＝行為與存檔不變）；換季給一次、讀檔不重給、失去的城不給；無新存檔欄位。
開法 2：city-officials.provisional.json 的 numbers.keepUpgradeIncome 改 true（預設 false）；金、糧各取「起始規模～現在規模」各組官職中最高的平均。
實測（單一太守，殘破→小城）年金／糧、季末金：關 281/164/57 → 232/136/51；開 281/164/57 → 281/164/57。
待裁注意：開關 2 打開後，已升過級的城立即受惠；起始規模依城的預設值推定，舊檔治所若原推定高於殘破，加成會偏寬。
驗證：tsc 0 錯；City*／Officer*／I18nMissingKeys／UiSelfDrawGuard 355 過 0 敗；resource／api bypass 通過、無新增。

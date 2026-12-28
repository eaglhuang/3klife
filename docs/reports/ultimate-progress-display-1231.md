# 奧義進度顯示統一（1231）

- 新增共用函式 `ultimateProgressOfGeneral`（core/systems/UltimateProgress.ts），舊武將頁、新詳情頁、GameSession 覺醒判定都改呼叫它。
- 舊頁原本把 cfg 丟給 ultimateProgressOf，讀不到戰績；現在改讀名冊戰績。舊頁覺醒後以名冊重讀，cfg 即名冊武將。
- 規則統一為覺醒判定的讀法（只看 wins 與 milestones，不要求 losses）。新頁原用 battleRecordOf（要求 losses 為數字），缺 losses 的戰績進度會由 0 變為實際值。
- 名聲來源仍為勝場，門檻與規則未改。
- 新增 tests/UltimateProgressSharedRule.test.ts：沒戰績、剛好達標、差一勝、缺事蹟、缺 losses 五組，比對兩頁按鈕與覺醒判定。
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 相關 45 條全綠（UltimateProgress 系列、GeneralDetail 模型、I18nMissingKeys、UiSelfDrawGuard）。
- 全套 test:unit 未跑完（協調者指示中止），總條數未取得。
- 未在基準上反向驗證新測試會紅。
- patch 已在索引上驗證：r13 之後可乾淨套用，只含 5 個檔案。

# pm1940：勸教官固定種子、退役虎符收回（基準 cloud/v66-r37 e2b6ae75ec，依序套用兩個補丁）
- mentor-seed：成敗＝存檔擁有者 id＋累計季數＋武將代號；好感門檻不變；PowFour 新測試修前紅。
- tally-retire：退役與讀檔時收回並提示（鍵 ui.tally.retire.reclaimed）；隊伍只存兵種卡代號，無需另拆；新測試修前紅。
- 驗證：tsc 0 錯；虎符／退役／俘虜／教官相關 1015 過；I18nMissingKeys＋UiSelfDrawGuard 8 過；兩支 bypass 檢查無新增。
- 只列不改：GameSession.ts:6343（關押勸降）、PrisonerOfWar.ts:259（待處置勸降）用存檔共用亂數流。
- 重現：留一份舊存檔，甲乙兩俘虜；先勸甲記結果，讀回舊檔改先勸乙再勸甲，甲拿到另一個骰值。失敗會立刻存檔，一般重開擋得住。
- 送禮（giftPrisoner、giftCaptive）只改機率不擲骰。另見：equipTally 仍可把虎符裝給已退役者（下次讀檔會收回），未改。

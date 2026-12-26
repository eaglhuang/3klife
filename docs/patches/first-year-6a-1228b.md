# 第一年改造工項 6 前半（1228a）

> 1228-b 重出版：不改主翻譯檔，改用內建中文後備＋i18n-requests/PROG-first-year-6a-1228b.json；套用順序 6a → 5（12 已在 1228-b）。

底：origin/cloud/stack-1228-a + first-year-12-1228a.patch（獨立 commit）。

做了什麼
- 關卡資料加標記 `firstYearStory: true`（EncounterConfig，非存檔欄位）。黃巾關（工項 5）加上即生效。
- FirstYearFlow：firstYearStoryExemptIds／firstYearStoryLeadId（可測純函式）；設定加 martialLeadIds（趙雲、孫尚香）。
- GameSession.setStoryStage（只在記憶體）；特許只在出戰路徑（getSortieGenerals／checkSortieDeployable），大廳任務、選主將、年終判定不受影響。
- 劇情關：六少年特許；只有武力型能帶隊；隨行＝參謀官／後勤官（最多 2），兩格都空自動帶一位。
- 新流程主將解析不再回關卡指定主將（含無關卡、戰前編制的固定主將）。開關關時行為不變。
- 新翻譯鍵 sortie.firstYear.martialLead（四語）。

限制（未實機）
- 工項 5 必須讓舊存檔看不到標記關（本次沒有做關卡過濾）。
- 隨行照現有規則只給加成與戰友紀錄，戰場上只有主將一人出戰。
- 新流程打「非劇情關」：少年仍被擋，戰場讀檔器會改用 generals.json 的成年版同名武將（原本是 zhang-fei）；工項 6 後半應讓秋季只回黃巾關。
- 交情算法未定，帶隊固定預設趙雲。

驗證
- tsc 通過；FirstYearSixYouths 14 項；出戰、翻譯、大廳相關套件通過；追加五項突變都會紅。
- I18nPermission 有 1 項失敗，拿掉本次改動後同樣失敗（疊層既有的 battle.* 鍵）。

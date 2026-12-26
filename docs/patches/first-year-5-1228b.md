# 第一年改造工項 5：黃巾關資料（1228a）

底：origin/cloud/stack-1228-a + first-year-12、6a 兩個補丁（各一個 commit，套用無衝突）。worktree：scratchpad/wt-fy5。
做了什麼
- encounters.json 末尾加 yellow-turban-outskirts：濡須地形、白天晴天、field、firstYearStory；不進 stageOrder。
- 暫定值：敵將 zhang-liang-enemy、difficulty easy（statScale 0.7）、敵開場步兵 2、關卡名「黃巾城郊」。
- visibleStages 過濾：大廳清單（getter，含戰前編制、快速出戰、季節提示）、戰場直進 QA 入口（只看開關）。
- BattleSceneLoader 只依 id 取單關與算主鏈章節（本關無 chainId）、LobbyWarmup 只預載：不改。
- 地圖、任務、成就：程式沒有讀 encounters。守城、極限清單收不到本關。
- 新增資料欄位 nameKey（含連字號的鍵過不了 i18n-requests 檢查）；翻譯請求在 i18n-requests/first-year-5-1228a.json。
限制（未實機、未代打）
- 新流程存檔：本關不受季節限制，春季兩關打完就可能被挑到；第一年只回本關屬工項 6 後半。
- 難度下修幅度未用代打驗證（工項 7）。
驗證
- tsc 0 錯；指紋一致不需升版；122 個相關套件僅 StartupBudget 1 項紅（拿掉本次改動同樣紅）。
- StageSeasonSchedule 測試的大廳模擬補上同一層過濾。
- 暫時突變（過濾函式失效、大廳 getter 不過濾）都會紅，已還原。

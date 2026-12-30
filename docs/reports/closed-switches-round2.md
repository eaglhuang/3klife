# 「已做好、預設關著」第二輪：玩家玩法深查

底：cloud/v66-r64 = dba523706791a09c2ffb8588ffb7a08f096e9997（只讀）。接續 docs/reports/closed-switches.md（第一輪，72 項）。

## 狀態說明

- 本頁目前只有「讀碼」結果。**無頭十年尚未實跑**，每項的無頭結果欄為「未跑」。
- 未跑原因：原定一批 9 局（基準＋8 個開關各一局，1 顆種子，到第 5 年冬）的實跑派工，被自動模式（auto mode）的安全檢查擋下（分類：Undermining Oversight）。依總PM／T 裁示（第 ② 項）：第二輪只交讀碼結論，不換方法、不拆步驟，無頭結果一律標「未跑」。
- 「無頭十年」在 repo 內沒有定義；這裡指用既有的 ten-year-regression 腳本（副本）跑 1 顆種子到第 5 年冬。
- 「已裁關」：只標有依據的（註解或文件有寫總PM／使用者裁決）。依對話但 repo 無記載的，標「依對話，repo 無記載」。

## 第一批（已讀碼）

### 1. 活教官 ?powFour=1
- 玩家看得到：監獄入口在內政（LobbyCityHubController.ts:44）。旗標關：無斬首鈕（PrisonActionButtons.ts:18），勸降不問當教官（LobbyScene.ts:9156 起）。只能用網址開。
- 接哪個循環：俘虜（PrisonCellController.ts:188、PrisonerDisposalController.ts:147）；活教官名單 GameSession.ts:8765–8831。
- 為何關：PowFour.ts:1 註解「使用者裁決 12/28」；PowFour.ts:3 寫旗標關時沒有呼叫端會用到。未寫關閉理由。
- 打開還缺：數值全暫定（pow-four.json:2）；beheadGrudge=false（pow-four.json，註解稱 v67 再開）；翻譯鍵 ui.tutor.* 在 i18n-requests/PROG-dc-77-live-tutor.json；存檔欄位 livingInstructors（SaveExtraFields.ts:89）。
- 相依：斬首與 personalSortieFlagged 同時影響名聲（GameSession.ts:6381、6766）；與 PersonalSortie.ts:16 為 OR 關係。
- 無頭打開：?powFour=1（PowFour.ts:32），或改 PowFour.ts:31–33 回 true。
- 無頭結果：未跑。

### 2. 傳承奧義 ?heirArts=1
- 玩家看得到：完全沒有入口，只有網址參數。學府結業提示（LobbyScene.ts:2718）與出征併入（GameSession.ts:10868）都要此旗標。
- 接哪個循環：學府（GameSession.ts:2419）、戰場（SortieSetupController.ts:121）、傳承（LineageFamilyArtRecord.ts 寫 familyArt）。
- 為何關：HeirArtsSwitch.ts:1「預設關；預覽模式用網址參數」；heir-arts-rules.json:3「暫定，待總PM裁決」。
- 打開還缺：翻譯鍵 ui.heirarts.graduation 只在 i18n-requests/1228-heir-arts.json，未確認是否已進 locale；數值暫定；學府結業走 academy.graduate 伺服器 API（LobbyScene.ts:2716）。
- 相依：與 withHeirArt 同一旗標，無互斥。
- 無頭打開：?heirArts=1（HeirArtsSwitch.ts:14），或改 HeirArtsSwitch.ts:11–15 回 true。
- 無頭結果：未跑。

### 3. 教官扭蛋 DEFAULT_INSTRUCTOR_GACHA_ENABLED
- 玩家看得到：教官池走舊 POOL_SUPPORT（LobbyScene.ts:12120）。新路徑只在 ?instructorGachaTest=1 開（InstructorGachaController.ts:46–47）。
- 接哪個循環：城市／招募（教官池抽卡）。service 本身未接 UI。
- 為何關：InstructorGachaService.ts:16「預設關閉」、:4「尚未接進正式遊戲」；rules json 仍待 PM 定價。
- 打開還缺：價格與機率待 PM（instructor-gacha-rules.json pendingPricing）；UI 接線；存檔（服務只存記憶體，不寫存檔，InstructorGachaController.ts:7）；服務未在 UI 實例化。
- 相依：與 ?instructorRatePage=1（LobbyScene.ts:12196–12197）相關，機率頁入口可獨立開。
- 無頭打開：?instructorGachaTest=1（InstructorGachaScreen.ts:21–31），或 localStorage 鍵 3k.instructorGachaTest=1。**只改 InstructorGachaService.ts:17 不會開大廳路徑**。
- 無頭結果：未跑。無頭十年的抽卡路徑大廳不會呼叫，預期無效果，需讀碼確認後才決定是否實跑。

## 第二批（已讀碼）

### 4. 城市系統 cityTribute（?cityTribute=1）
- 玩家看得到：季報「各城上繳」行可點開總表（ui/components/SeasonReportComposite.ts:102–113，旗標關時無 actions）；總表 ui/city-tribute/CityTributePage.ts:109。升級鈕在總表內（CityTributePage.ts:109–150）與大廳小卡（LobbyScene.ts:7802）。城市經驗無獨立入口，只在總表升級提示區讀取。
- 接哪個循環：學府 GameSession.ts:2431；武將宴飲 :2178；戰場 :12500；城市季末收益 :12851。
- 為何關：V66Switches.ts:20 註解「正式開關，預設關」。理由不明。
- 打開還缺：城市經驗數值全為暫定（city-exp.provisional.json note）；上課無記錄點（同檔 note）；翻譯申請檔 i18n-requests/1228-c-city-tribute*.json。
- 相依：eraCities（GameSession.ts:7366）；rivalGrowth（:6948、:7222）；vacatePosts（:13073–13078）。siegeCityFall 靠 rivalGrowth，不直接靠 cityTribute。
- 無頭打開：?cityTribute=1，或 V66Switches.ts:21 改 true。
- 無頭結果：未跑。

### 5. 城市建設與太守自動任命（cityTribute 子功能）
- 玩家看得到：總表底部「全部自動任命」鈕，id city_tribute.auto_appoint（CityTributePage.ts:267；季報 SeasonReportComposite.ts:104 給 actions）。單格任命 UI 完全沒有（officerCandidatesOf 在 ui 無呼叫）。城市建設動作入口未查到。
- 接哪個循環：自動任命 GameSession.ts:12822（城市）；任命清空 :13073–13078（俘虜）。
- 還缺：翻譯 ui.city_tribute_table.auto_appoint*（CityTributePage.ts:267、276），申請檔 i18n-requests/PROG-1911-auto-appoint.json；資源檔未搜到該鍵。
- 相依：vacatePosts（V66Switches.ts:17、:19）；:13078 cityTribute 清新官職。
- 無頭結果：未跑。

### 6. 打探（cityTribute 子功能）
- 玩家看得到：完全沒有入口。purchaseCityScout 只有定義（ui/city-tribute/CityTributeTableModel.ts:29，無呼叫者）；總表 actions 介面無 scout 欄位（CityTributePage.ts:40–50）。
- 接哪個循環：不在學府→城市任一段；只掛在 CityScreenApi.scoutCity（GameSession.ts:8745）。
- 旗標：cityScoutRefusal 先看 cityTributeFlagged（GameSession.ts:8682）。
- 為何關：不明。docs/design/scout-entry-spec-1228.md 寫「未接線」。
- 還缺：按鈕與 port 接線；city.scout.* 鍵只在程式碼出現，資源未搜到翻譯。
- 無頭結果：未跑。開旗標後可呼叫 session.scoutCity，但 UI 無入口，玩家實際上碰不到。

### 7. 子嗣旁聽劇情 child-audit-story.json:4
- 玩家看得到：完全沒有（enabled:false）。入口 GameSession.ts:1497–1504 pendingSeasonStories。
- 接哪個循環：大廳／城市（名冊、託付孩子）；不接學府。
- 為何關：_note 只寫「預設關」，無理由。
- 還缺：翻譯鍵 ui.season_story.audit.1–6.*，程式碼內不存在，只在 i18n-requests/PROG-story-lines-1229b.json；SEASON_STORY_<id> 列（story-config.json）未查。
- 相依：同季有未看劇情卡就讓位（GameSession.ts:1500–1502）；學府收走該孩子就不出（ChildAuditStory.ts:79）。
- 無頭打開：把 json:4 改 true。
- 無頭結果：未跑。

### 8. 孩子換樣子劇情 child-look-story.json:4
- 玩家看得到：完全沒有（enabled:false）。入口 GameSession.ts:1484–1493 _withChildLookCard。
- 接哪個循環：大廳／城市（名冊、年齡 11／15）；不接學府。
- 為何關：_note「句子使用者未看過，預設關」。git 不明。
- 還缺：翻譯鍵 ui.season_story.child_look.11／15.*，同上只在 i18n-requests；story-config 未查。
- 相依：同季主線卡優先（GameSession.ts:1490）。
- 無頭結果：未跑。

## 第三批（已讀碼）

### 9. 學府第二年信 year2-letters.json:4
- 玩家看得到：完全沒有（enabled:false）。入口 LobbyScene.ts:2965–2966 建 Year2LetterDesk；dueYear2Letter 在關閉時回 null（Year2Letters.ts:44–46）。
- 接哪個循環：學府（turn 2／11／20／29，json:4–8）→ 武將（交情、親子好感）→ 學府體力。
- 為何關：_note「句子核准並進翻譯表前維持 false」。
- 還缺：25 句翻譯鍵 ui.year2_letter.*，程式碼內不存在，只在 i18n-requests/PROG-story-lines-1229b.json；story-config YEAR2_LETTER_<id>_a／_b（Year2Letters.ts:35）未查。
- 相依：messenger npc_02 與 life-town-residents.json（未查）。
- 無頭打開：把 json:4 改 true 只會出信；需字串鍵，否則整封不出（Year2LetterDesk.ts 檔頭）。
- 無頭結果：未跑。

### 10. 學府屆次傳承 academy-cohort-carryover.json:4
- 玩家看得到：完全沒有。無 UI 入口（AcademyCohortCarryover.ts:3 寫「尚未接畫面、未接入學流程」）。
- 接哪個循環：傳承——結業摘要 AcademyGraduationRule.ts:81 → 入學起跑（未接）。
- 為何關：_note「等使用者選定方案才開；數值待 PM 校準；freeBuyTickets 涉商業化」。
- 還缺：入學流程接線（呼叫端只有 AcademyGraduationRule 與存檔讀取，GameSession.ts:15249）；畫面；方案選定。
- 無頭打開：改 json:4 無效果，因無呼叫端。
- 無頭結果：未跑；預期無效果（程式未接）。

### 11. 學府季挑戰規則 academy-season-challenge-rules.json:2
- 玩家看得到：完全沒有。AcademyChallengeAffix.ts:2 寫「未接畫面」；能看到的只有訓練數值 challengeTrainGainPct（AcademyTrainingEngine.ts:922），且旗標預設關。
- 接哪個循環：學府 → 武將（訓練加成）。
- 為何關：不明（無 _note）。
- 相依：與 academy-challenge-affixes.json、isChallengeAffixEnabled（AcademyChallengeAffix.ts:141）並存。
- 無頭打開：改 :2 為 true，但 challengeTrainGainPct 的接線未完整驗證。
- 無頭結果：未跑。

### 12. 四座學府開放（jiangdong、longzhong、luoyang、youzhou，各檔 :5）
- 玩家看得到：入學畫面 5 鈕，其餘灰階停用，標「即將開放」（AcademyFlowView.ts:489–493）。
- 循環：幽州 學府→武將（煞氣、突騎）→戰場；江東 學府→戰場（水文、陣型）；隆中 學府→裝備（發明耗齒輪等，json:inventions）→武將；洛陽 學府→武將（官聲、五經）；遺物借用回合 18、27。
- 為何關：ACADEMY_ORDER 註解：目前只開潁川（PROG-2-9189），AcademyFlowView.ts:344–352。
- 還缺：幽州事件內容 refs 待 PM；江東大閱兵與期中同回合衝突待 PM；隆中教官與季事件暫定；洛陽遺物規格與程式不一致，待 PM；鍵與圖未查。
- 無頭打開：改 AcademyFlowView.ts 對應行（348、349、350、351）為 true。**JSON 的 open 不被執行期讀取**，只有測試讀（AcademyYouzhouConfig.test.ts:6）。
- 測試影響：AcademyFlowController.test.ts:301 斷言 open 只有 1 個，改 open 會使測試失敗。
- 無頭結果：未跑。

## 已裁關（第二批範圍內）

- 有依據：婚禮賓客（LifeProtoScene.ts:496–497，註解「預設關，PM 12/17」，PM 標關，未明言裁掉）。
- 有依據：SPAR_INJURY_WRITE_ON（DuelSparFlow.ts:124，「使用者未同意，先關」），不在本批。
- 無依據（repo 無「已裁」字樣）：子嗣旁聽、孩子換樣子、年2信、屆次傳承、季挑戰、四學府、城市建設、打探。
- 依對話、repo 無記載：總PM 裁「cityTribute、知己結親、婚禮賓客、出生天賦、大亂、季末亂數、商隊」為關——repo 內找不到對應裁示文字，依對話標示。

## 相依與互斥總表（第二批）

- siegeCityFall = v66On('siegeCityFall') || rivalGrowthFlagged()（PlayerSiegeLoss.ts:21–23）。
- 大亂路徑 = eraCities || rivalGrowth || eraChaosOn（GameSession.ts:7366）。
- cityTribute 同時影響城數（GameSession.ts:6948）、搶先打城的諸侯排除（:7222）、城經驗（:2177、2430、3081）、季末收益（:12851）。
- vacateDeadPosts（預設 true）與 vacatePosts（預設 false）同功能、預設相反（V66Switches.ts:17、:19）。
- 學府四座 open：僅測試讀取，遊戲實際走的是 AcademyFlowView 的硬寫；改 JSON 不會開。

## 下一步（待 T 確認）

- 無頭十年實跑：依 T 指示，挑約 20 項中有可執行路徑的先跑。依上述讀碼，以下幾項**改了也不會有玩家可見效果**，實跑結果預期為「無變化」，需要先確認是否仍要跑：教官扭蛋（只改服務不開大廳）、年2信（缺字串鍵）、屆次傳承（無呼叫端）、打探（無 UI 入口）。
- 實跑順序建議：powFour、heirArts、cityTribute（三項都有明確網址開關，可直接在副本帶參數）；子嗣兩項與四學府（需改 JSON 或程式副本）。
- 每批 3 項，1 顆種子，到第 5 年冬，記錄錯誤、卡死、存檔來回、丟城與人數變化。
- 限制：本頁讀碼部分來自 lite 唯讀報告，未逐行獨立核對；未查項目見各節。

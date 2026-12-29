# 畫面審核 1～36 issue 逐點狀態

資料底版：cloud/v66-r56（535ec419d21bd3915925f233129f67abbd2dff79）。origin 沒有 r53 分支，其內容含在 r54 範圍。

## 計數（共 152 點、36 張）

| 狀態 | 點數 |
|---|---|
| 已修 | 26 |
| 已備補丁未進 | 0 |
| 還沒人做 | 27 |
| 要美術或要裁 | 22 |
| 疑似 | 50 |
| 疑似（需看畫面） | 27 |

## 讀表前先看

- 只讀程式與提交，沒有開畫面實看。「已修」＝看到提交改到該點；實機效果未驗。
- 「疑似」不可當已修；多數版面、字級、留白類要看畫面才能定。
- 「還沒人做」＝依列出的關鍵字／檔案查 r51..r56 沒有相關改動，不保證其他寫法沒改到。
- issue 只讀內文拆點，留言沒讀。
- 「已備補丁未進」0 點：有未進的補丁，但沒有能確認對到某一點的。

## 逐點

| 審核 | issue | 點 | 問題 | 狀態 | 證據 |
|---|---|---|---|---|---|
| 1 | 5431 | 1 | ☰ 選單鈕被「出去逛逛」蓋住 | 已修 | r56 b980b1b23 fix(lobby): the street button leaves room for the more button in landscape；HallLandscapeChrome.ts hallStreetRightInset 不分放大門檻，一律讓出 ☰ 寬度（HallMoreButtonClear1280 測試）。依標題判定，實機未驗。 |
| 1 | 5431 | 2 | 「出去逛逛」文字偏右、左側空白 | 疑似 | C-resource hall-landscape-1227c.patch 動到出去逛逛位置，未在 r55 確認；r56 b980b1b23 同改逛逛鈕右側讓位，對「文字偏右」的影響未確認。待確認，需看畫面。 |
| 1 | 5431 | 3 | 教學提示字疊在「推進一季」字上 | 疑似 | C-resource docs/patches/hall-landscape-1227c.patch 有「推進一季」位置改動（up('推進一季',…)），與 r55 衝突，未確認是否解掉疊字。 |
| 2 | 5432 | 1 | 許願祭壇整頁黑底紅塊，不套大廳風 | 要美術或要裁 | 風格問題；wish-altar-main.json 在 r55 未見改動。 |
| 2 | 5432 | 2 | 開祭壇時底下「武將」子選單仍開著 | 疑似 | r55 LobbyScene.ts 已有 _syncSubpage（3 處）；C-resource docs/patches/hall-hide-on-subpage-1228b.patch 針對子頁收合，與 r55 衝突，未確認是否涵蓋許願祭壇。 |
| 2 | 5432 | 3 | 補貼行「黃金」拆成「黃／金 600」 | 還沒人做 | 查過 wish-altar-main.json（r55 仍是同一行文案）與 r51..r55 提交，無換行處理。 |
| 2 | 5432 | 4 | 五個「空位」占大半畫面、沒有說明 | 要裁 | 需決定空位要做什麼或隱藏；r55 未改。 |
| 3 | 5433 | 1 | 榮譽牆整頁黑底、下半頁空白 | 要美術或要裁 | 風格與留白問題；r55 未見改動。 |
| 3 | 5433 | 2 | 「進行中：第 1 年（目前第 1 名・0 分）」重複兩次 | 疑似 | HonorWallCollectionController.ts:110-136：detailHeader 與 yearCard0Label 都用同一 current_year_preview 文字，程式上會重複；r51..r55 無榮譽牆提交。待確認，需看畫面。 |
| 3 | 5433 | 3 | 「本屆前三名」下只有一個「-」 | 還沒人做 | 查過 ui.honor_wall.top_three_label（zh-TW.json:4556）與 r51..r55 提交，空狀態無改動。 |
| 4 | 5434 | 1 | 「武將」子選單 7 顆，「名冊」「總覽」被拆成兩行 | 疑似 | C-resource docs/patches/family-card-menu-1228a.patch 改 lobby-hall-screen 版面與 DojoTitleRename 測試，與 r55 衝突，未確認是否含武將子選單換行。 |
| 4 | 5434 | 2 | 未開放鈕「名稱／官階／開放」擠成三行小字 | 疑似 | LobbyCityHubController.ts:149 只見官職鎖定 API；「🔒開放」三行排版屬版面；r51..r55 無大廳子選單提交。待確認，需看畫面。 |
| 4 | 5434 | 3 | 子選單蓋住「任務」紅點數字 | 疑似 | 子選單蓋住任務紅點屬版面；r55 無「任務紅點」相關字串，r51..r55 無大廳提交。待確認，需看畫面。 |
| 5 | 5435 | 1 | 學府「明年春天見！」與「明年春天開放」氣泡重疊 | 已修 | r54 796b73677 fix(nurture): only one speech bubble shows at a time；NurtureHubModel.ts 鎖定時不帶 NPC 氣泡，「明年春天見！」已移除。 |
| 5 | 5435 | 2 | 「先祖在上……」氣泡被底列「任務」鈕蓋住 | 疑似 | NurtureHubModel.ts 只改氣泡顯示（796b73677），未見與底列「任務」位置的處理。待確認，需看畫面。 |
| 5 | 5435 | 3 | 頂端資源列上方留一塊黑 | 疑似 | 頂端黑帶屬版面；r51..r55 無培育院版面提交。待確認，需看畫面。 |
| 5 | 5435 | 4 | 底列五顆分開的鈕，與大廳底列不同 | 疑似 | 底列五顆鈕與大廳底列不同屬版面；r51..r55 無大廳底列提交。待確認，需看畫面。 |
| 6 | 5436 | 1 | 春末相遇咖啡底黃平面鈕，不套大廳風 | 要美術或要裁 | 風格問題。 |
| 6 | 5436 | 2 | 頭像下到按鈕之間大片空白、沒有對白 | 疑似 | F-conquest docs/patches/first-year-popup-queue-1228b.patch 改 YouthMeetLayout／FirstYearMeetPage（春末相遇合併頁）；r55 已有 YouthMeetLayout.ts，衝突，未確認空白是否解。 |
| 6 | 5436 | 3 | 六張頭像位置與大小不一（趙雲偏左下） | 疑似 | 同上 first-year-popup-queue-1228b.patch（直式每列三位排版），未在 r55 確認。 |
| 7 | 5437 | 1 | 結緣配置整頁白底青綠鈕，不套美術 | 要美術或要裁 | 風格問題；bonding-setup-main layouts 在 r55 未見改動。 |
| 7 | 5437 | 2 | 按鈕大小、位置散落，中間空一大片 | 疑似 | 按鈕位置散落屬版面；bonding-setup-main.json 與 BondingSetupController.ts 在 r51..r55 無提交。待確認，需看畫面。 |
| 7 | 5437 | 3 | 停用的「路線：不限」「譜牒密考」字色太淡 | 疑似 | 停用字（譜牒密考等）字串在 bonding-setup-main.json 有；r51..r55 無結緣頁提交；字色對比需看畫面。待確認，需看畫面。 |
| 8 | 5438 | 1 | 右上「返回」蓋住排序列最右邊那顆 | 已修 | r54 7d53cb21a fix(roster): the back button no longer covers the list header；GeneralListLayout.ts 直屏欄頭 16→138、返回鈕貼右上。依 commit 標題判定，建議實機確認排序鈕。 |
| 8 | 5438 | 2 | 深藍底加金框，不套大廳風 | 要美術或要裁 | 風格問題。 |
| 8 | 5438 | 3 | 武將少時下方三分之一空白 | 疑似 | 武將少時下方空白屬 GeneralListLayout 版面；7d53cb21a 只動頂部位置。待確認，需看畫面。 |
| 9 | 5439 | 1 | 按「極限」後任務榜關閉，跳出「天下征鋒」小視窗 | 還沒人做 | 查過 r51..r55 提交（無相關）；grep「天下征鋒」只見 extreme-task-main.json、hall-board-main.json；「極限」相關 GameSession.ts 無跳轉修改。 |
| 9 | 5439 | 2 | 小視窗羊皮底、咖啡鈕，不套風 | 要美術或要裁 | 風格問題。 |
| 9 | 5439 | 3 | 字太小；深色字放深咖啡底幾乎看不到 | 疑似 | 字小與深字在深底屬版面對比；extreme-task-main.json 與 r51..r55 無相關提交。待確認，需看畫面。 |
| 10 | 5440 | 1 | 戰報中央一塊黑框配暗紅鈕，不套風 | 要美術或要裁 | 風格問題；JournalTexts／OfflineBattleSnapshot 戰況摘要相關檔在 r55 未見改動。 |
| 10 | 5440 | 2 | 戰報字極小，手機讀不到 | 疑似 | 戰報字級屬版面；battle-review-main.json 與 JournalTexts 在 r51..r55 無提交。待確認，需看畫面。 |
| 10 | 5440 | 3 | 無戰報時關閉鈕浮中間、下方全黑，0 筆仍顯示翻頁鈕 | 疑似 | 無戰報時的關閉鈕與 0 筆翻頁屬版面；battle-review-main.json 有「上一頁」字串，r51..r55 無提交。待確認，需看畫面。 |
| 11 | 5441 | 1 | 風雲榜標題與關閉鈕疊在大廳頂列上 | 疑似 | C-resource docs/patches/hall-landscape-1227c.patch 含風雲榜相關改動，與 r55 衝突，未確認；lobby-ranking-board-main.json 在 r55 仍有該標題。 |
| 11 | 5441 | 2 | 風雲榜深藍底、無名次時整頁空白 | 要美術或要裁 | 風格為主；空白狀態未查。 |
| 11 | 5441 | 3 | 三國日報第一天只有「今天沒有新消息」一行 | 要裁 | 內容多寡屬設計決定；DailyReading.ts 仍用 ui.daily.none，r55 未改。 |
| 12 | 5442 | 1 | 深灰底配紅、綠、藍純色塊鈕 | 要美術或要裁 | 風格問題。 |
| 12 | 5442 | 2 | 鈕字未置中；「去看生活技能」字極小 | 疑似 | 「去看生活技能」字級與置中屬版面；範圍內改過的 LifeProtoScene.ts 提交都不是此鈕。待確認，需看畫面。 |
| 12 | 5442 | 3 | 「找人」鈕浮在視窗上面、沒收起來 | 已修 | r54 a04de543b fix(street): the back button always works and closes the open window first；LifeVenueCardLayout.ts findLayerTarget 把找人鈕放在第一個開著頁面正下方。 |
| 12 | 5442 | 4 | 視窗蓋住大街標題，只露上半截字 | 疑似 | 視窗蓋住大街標題屬版面；a04de543b 只調返回鈕與找人鈕層級，未見標題處理。待確認，需看畫面。 |
| 13 | 5443 | 1 | 茶館直屏字小，說明與鈕字看不見 | 疑似 | 茶館直屏字小屬版面；r51..r55 無茶館版面提交。待確認，需看畫面。 |
| 13 | 5443 | 2 | 整頁藍綠底、下三分之二空白 | 疑似 | 藍綠底大片空白屬版面；r51..r55 無茶館提交。待確認，需看畫面。 |
| 13 | 5443 | 3 | 粉紅、綠色小鈕不成套、不好按 | 要美術或要裁 | 配色屬美術；點擊區大小未查。 |
| 14 | 5444 | 1 | 右上「信箱」蓋住「返回」，只剩箭頭 | 已修 | r54 a04de543b fix(street): the back button always works and closes the open window first；LifeVenueCardLayout.ts backButtonBox，信封改落在返回鈕正下方（venueEnvelopeClearOfBack）。 |
| 14 | 5444 | 2 | 小狗站在二樓窗邊半空，沒踩地板 | 疑似 | r55 的 ui-spec 與 scripts 查無「小狗」字串，位置屬版面。待確認，需看畫面。 |
| 14 | 5444 | 3 | 「店裡暫時沒人，等會兒再來看看。」全寬白橫幅切過畫面中央 | 還沒人做 | 查過 life.shop.empty_hint（LifeShopSceneZh.ts）與 r51..r55 提交；原字串與版面未改。02c5109ed 只改標頭文字。 |
| 15 | 5445 | 1 | 路人泡泡比店面大，蓋住鐵匠鋪，「陳伯餅攤」疊在泡泡上 | 疑似 | r55 3d65ab073（泡泡避讓按鈕、高上限 45%）與 3e6378155（一次一句）有改；未見縮小泡泡寬度，「陳伯餅」疊字未查。 |
| 15 | 5445 | 2 | 「已找到 0/3」黑條蓋住標題下的季節字 | 疑似 | r55 bc56bc726 讓任務條避開店名牌（chipClearOfPlates），不是避季節字；r56 83c4defb1 fix(street): the find-people bar no longer covers the date（任務條頂緣至少在頂欄底緣下，LifeStreetChipBelowTopBar 測試）。待確認：季節字是否即頂欄日期行，未實測。 |
| 15 | 5445 | 3 | 平板「信箱」變成大方塊、字很小 | 疑似 | 平板信箱大小屬版面；a04de543b 改的是店內信封，未見平板信箱處理。待確認，需看畫面。 |
| 16 | 5446 | 1 | 客棧咖啡底、純色塊、藍色關閉鈕，不套風 | 要美術或要裁 | 風格問題。 |
| 16 | 5446 | 2 | 規則說明與「客人要安靜的房」字太小 | 疑似 | 規則字級屬版面；LifeShopGameLogic.ts 有「客人要」字串，r51..r55 無相關提交。待確認，需看畫面。 |
| 16 | 5446 | 3 | 沒有客人與房間圖，像表格 | 要美術或要裁 | 缺插圖屬美術。 |
| 17 | 5447 | 1 | 祠堂整頁白底、青綠與粉紅鈕 | 要美術或要裁 | 風格問題。 |
| 17 | 5447 | 2 | 停用的「親子談話」等字色太淡 | 疑似 | 停用字色屬樣式；clan-shrine-main.json 有「親子談話」字串，r51..r55 無祠堂提交。待確認，需看畫面。 |
| 17 | 5447 | 3 | 大街的「找人」鈕浮在祠堂上 | 疑似 | a04de543b 的找人鈕層級改在大街 LifeVenueCardLayout；祠堂是否同源未確認。待確認，需看畫面。 |
| 17 | 5447 | 4 | 中間大片空白，沒有祠堂感 | 要美術或要裁 | 留白與美術問題。 |
| 18 | 5448 | 1 | 出陣第四張「鐵戟死士」灰掉、效果待補、不能出陣 | 已修 | r52 d7117038d fix(sortie): the suggested lineup never picks a card that cannot be used（推薦過濾 pendingEffect、編制頁換下舊殼卡）；r54 e7b5378d3 fix(sortie): replacement tally cards come from what the player owns。 |
| 18 | 5448 | 2 | 「效果待補」是給開發者看的字 | 還沒人做 | r55 zh-TW ui.tally.card.pending_effect 仍為「效果待補」（TallyCardStyle.ts:114）；A-sim docs/reports/tally-active-skill-1230.md 只描述標籤位，建議段未改文字。 |
| 18 | 5448 | 3 | 系統推薦編制沒避開不能用的卡（理由字串「稀有度高且兵種不重複」） | 已修 | r52 d7117038d：recommendTally 不挑殼。理由字串在 r55 grep 未找到，文字是否仍在未確認。 |
| 19 | 5449 | 1 | 兵卡名稱與「兵／糧」數字壓在框線上 | 疑似（待確認，需看畫面） | TallyCardPainter.ts 在 r51..r55 無提交；C-resource tally-list-shared-art-1231r.patch 已在 r55 樹內，未核對版面 |
| 19 | 5449 | 2 | 四張兵卡同一張暗色圖，編制頁每張不同 | 疑似（待確認，需看畫面） | 同上；tally-list-shared-art-1231r 為共用卡圖，是否涵蓋編制頁每張不同圖未核對 |
| 19 | 5449 | 3 | 頂列「代打」「加速」間深色鈕用途不明 | 還沒人做 | 查 ui-spec/layouts/battle-log-main.json（含「代打」）、BattleController.ts：r51..r55 無提交 |
| 19 | 5449 | 4 | 「撐過 10 回合也算守住」小字跑出天氣框外 | 還沒人做 | zh-TW.json:10469 battle.hud.hold_win 原字未改；r51..r55 無天氣框／HUD 版面提交 |
| 20 | 5450 | 1 | 「晴天：無額外戰場效果」在敵將欄下緣被切 | 疑似 | E-proto sortie-weather-label-1228b.patch 已在 r55 樹（SortieWeatherLine 測試存在，引入版本未追）；未核對切字位置 |
| 20 | 5450 | 2 | 敵將張寧只有黑剪影 | 要美術或要裁 | generals.json 有張寧條目；r51..r55 無頭像相關提交 |
| 20 | 5450 | 3 | 教學戰「一鍵最佳陣容」只跳提示、陣容未變 | 還沒人做 | SortieSetupController.ts:908-914 仍顯示 sortie.best.disabled.tutorial；zh-TW.json:6744 文案未改；d7117038d 改了 SortieBestLineup.ts 但未動此分支 |
| 21 | 5451 | 1 | 大廳 Missions／Generals／Sortie 為英文 | 疑似 | zh-TW.json:1827、1829、11008 已有 ui.hall.btn.* 中文鍵；英文字來源未找到（en.json:1824-1826 有英文） |
| 21 | 5451 | 2 | 每季引導句「到公會打工／免費練習」 | 還沒人做 | FirstYearGoals.ts 原句仍在；r51..r55 無該檔提交 |
| 21 | 5451 | 3 | 開場教學標題英文、內文中文 | 疑似（待確認，需看畫面） | OnboardingCardSkin.ts、OnboardingFlowController.ts 中文字串已在；英文標題來源未找到 |
| 21 | 5451 | 4 | 商城／武將／出征子選單中文（含🔒開放） | 疑似（待確認，需看畫面） | zh-TW.json 有 ui.hall.btn.* 中文鍵；子選單字串未逐一比對 |
| 21 | 5451 | 5 | 許願祭壇整頁中文 | 還沒人做 | 查 wish-altar-main*.json、journal-hub-main.json、GameSession.ts：r51..r55 無許願頁相關提交 |
| 21 | 5451 | 6 | 背包物品名中文、說明英文 | 還沒人做 | 查 ItemDef.ts：r51..r55 無提交 |
| 21 | 5451 | 7 | 武將名中文、諸侯地圖名英文 | 還沒人做 | 查 LordLineService.ts、LifeLocalResidents.ts：r51..r55 無提交 |
| 21 | 5451 | 8 | 左側圓鈕「祭」「圖」為中文字 | 疑似（待確認，需看畫面） | git grep 無「祭」「圖」獨立字串常數；左側圓鈕來源未找到 |
| 22 | 5452 | 1 | 武將經驗只有趙雲，參謀、後勤未列 | 已修 | e90b66a79（r54）fix(result): the victory screen lists the commander, strategist and deputy |
| 22 | 5452 | 2 | 「功業 77」無說明、無進度條 | 疑似 | 78952177b（r54）feat(general): the ability tab shows career merit 只加一行「功業 n／max」，無說明與進度 |
| 22 | 5452 | 3 | 沒顯示兵種熟練、戰法、等級變化 | 還沒人做 | r51..r55 無相關提交 |
| 22 | 5452 | 4 | 戰利品「軍令狀×1」無圖、無用途 | 還沒人做 | r51..r55 無戰利品圖示提交；ItemDef.ts 未動 |
| 22 | 5452 | 5 | 戰報文字條蓋住主將「趙雲」 | 疑似 | C-resource result-veil-battle-1230c.patch 已在 r55（ResultVeilBeneath 測試存在，引入版本未追）；未核對是否同一元素 |
| 22 | 5452 | 6 | 戰報按鈕字過長、「首功」貼標題 | 疑似（待確認，需看畫面） | ResultPopupComposite.ts 無 r51..r55 提交；VictoryResultPresenter.ts 僅 e90b66a79 動三人區段，按鈕字未改 |
| 23 | 5453 | 1 | 新頁藍底、按「更多」換到深褐舊頁 | 要美術或要裁 | 兩頁並存屬版面決策；r51..r55 未合併 |
| 23 | 5453 | 2 | 同一武將運氣新頁「未知」、舊頁 80 | 已修 | 09e09a122（r54）fix(general): hidden luck stays hidden on the older detail page；0be316bfa（r55）fix(general): hidden luck reads the same everywhere；r56 dcdbbf66c fix(general): the ability radar leaves out hidden luck（CharacterDs3StatsChild.ts 雷達不列未揭曉運氣） |
| 23 | 5453 | 3 | 舊頁字小又暗 | 還沒人做 | 查 character-ds3 相關 fragment json：r51..r55 無提交；CharacterDs3StatsChild.ts 只 09e09a122 動 LUK 列 |
| 23 | 5453 | 4 | 舊頁「送禮」蓋在切換箭頭上 | 疑似（待確認，需看畫面） | 「送禮」字樣未在深褐頁 layout 找到；切換箭頭位置需看畫面 |
| 23 | 5453 | 5 | 舊頁名聲「名將」數字「—」 | 疑似（待確認，需看畫面） | 「名將」未在深褐頁 layout 找到；需看畫面確認「—」來源 |
| 23 | 5453 | 6 | 新頁將階標籤與頭髮、槍尖疊 | 疑似（待確認，需看畫面） | 藍底頁將階標籤位置未核對；r51..r55 無相關提交 |
| 23 | 5453 | 7 | 兩頁都沒有功業 | 疑似 | 78952177b（r54）只改藍底頁 GeneralDetailScreen.ts；深褐頁 CharacterDs3 未見功業行 |
| 24 | 5454 | 1 | 北邊被標題列切掉，幽州看不到 | 還沒人做 | 查 ui-spec/content/sandtable-territory-states-v1.json（含幽州、豫州）：r51..r55 無提交 |
| 24 | 5454 | 2 | 豫州大片米黃底、部分未上色 | 疑似 | C-resource lobby-map-base-1228b.patch 未進 r55（tests/LobbyMapBaseFallback.test.ts 不存在）；但該補丁改大廳底圖，與世界地圖對應不明 |
| 24 | 5454 | 3 | 右上返回貼螢幕右邊、邊框被切 | 疑似 | E-proto dc-33-back-top-right.patch 已在 r55（BackButtonTopRight1228 測試存在）；未核對地圖頁 |
| 24 | 5454 | 4 | 標題列深褐扁平風與大廳不同 | 要美術或要裁 | — |
| 24 | 5454 | 5 | 找不到「我」的城 | 疑似（待確認，需看畫面） | 「我」的城標示未在 git grep 找到明確字樣；需看畫面 |
| 25 | 5457 | 1 | 道場頁七空框，趙雲也只有名字 | 疑似 | E-proto dojo-owner-avatar-1227b.patch 已在 r55（DojoRowHead 測試、LineagePagesView.ts）；未核對趙雲頭像 |
| 25 | 5457 | 2 | 前輩／師父／徒弟間無連線 | 還沒人做 | 查 LineageTreePageModel.ts、LineagePagesView.ts：r51..r55 無連線相關提交 |
| 25 | 5457 | 3 | 四張「前輩未知」撐到頁外 | 疑似（待確認，需看畫面） | LineageTreePageModel.ts 有「前輩未知」字樣；r51..r55 無版面提交，溢出需看畫面 |
| 25 | 5457 | 4 | 右上說話框黑底小字，與白玉框不同 | 要美術或要裁 | — |
| 25 | 5457 | 5 | 最下三顆鈕擠，字頂到鈕邊 | 疑似 | E-proto r17-dc-59-dojo-buttons.patch 已在 r55（LineagePagesView.ts、LobbyScene.ts）；未核對此排版 |
| 26 | 5458 | 1 | 圍城視窗扁平灰藍、字小、兩鈕不分主次 | 疑似（待確認，需看畫面） | scripts/ui 未找到獨立圍城視窗；zh-TW 僅任務文案；需看畫面 |
| 26 | 5458 | 2 | 圍城視窗缺敵軍／守軍數與剩餘季數 | 疑似（待確認，需看畫面） | 圍城視窗欄位未在程式找到；SiegeText.ts、GameSession.ts 之 r51..r55 提交未涉及視窗內容 |
| 26 | 5458 | 3 | 大廳無被圍城警示 | 疑似（待確認，需看畫面） | LobbyScene.ts 在 r51..r55 無提交；F-conquest siege-notice-2-mark-r42.patch 未核對是否已進 r55 |
| 26 | 5458 | 4 | 編制頁「晴天」字被敵將框壓住 | 疑似 | 同 20.1：E-proto sortie-weather-label-1228b.patch 已在 r55 |
| 26 | 5458 | 5 | 第一年推薦三張 UR，未檢查是否持有 | 已修 | r52 d7117038d 只排除殼卡；r56 8c860d1a9 fix(sortie): 進編制頁自動移出未持有的卡（選卡池看不到即移出）與 8e90b52a0 fix(sortie): recommend only cards and generals the player owns（推薦只取持有的卡與武將）。依標題與程式判定，實機未驗。 |
| 27 | 5459 | 1 | 醫館對白條壓「進去」鈕；頭像圈空 | 已修 | 3d65ab073（r55）fix(street): the speech bubble keeps clear of the shop buttons（對白條避讓）；頭像圈空未查 |
| 27 | 5459 | 2 | 店內人物列與按鈕間露出縮小店內背景 | 已修 | 49ab5a986（r55）fix(street): the shop panel has a solid backing（ShopRosterLayout.ts 加底板） |
| 27 | 5459 | 3 | 「店裡沒人」與「店主：正在搗藥」矛盾 | 疑似 | 02c5109ed（r55）改店內標題副字（no acquaintance）；店主行 LifeShopKeeperText.ts 未在 r51..r55 改動 |
| 27 | 5459 | 4 | 賭坊「打烊」仍可進去 | 還沒人做 | 查 LifeGrabDrop.ts、GeneralShift.ts 等含「賭坊」的檔：r51..r55 無提交 |
| 27 | 5459 | 5 | 店內無右上返回、關閉／離開不統一 | 疑似 | a04de543b（r54）fix(street): the back button always works；文字「關閉／離開」未見改動 |
| 27 | 5459 | 6 | 店內深褐平面風與大街不同 | 要美術或要裁 | — |
| 28 | 5460 | 1 | 上排店面被標題列切掉 | 疑似（待確認，需看畫面） | 店面房屋被標題列切：LifeProtoScene.ts 有 r51..r55 提交但未涉及上排店面版面；需看畫面 |
| 28 | 5460 | 2 | 「已找到 0/3」黑條蓋住布莊招牌 | 已修 | bc56bc726（r55）fix(street): the find-people bar no longer covers shop signs |
| 28 | 5460 | 3 | 人物聚攏時對白框、名牌、好感+1 疊在一起 | 疑似 | 3e6378155（r55）fix(street): one street speech bubble at a time 只排隊大對白；名牌與「好感+1」浮字疊未驗。r56 0d08f5816 改走動間距（人與人不互蓋），未涉對白框與浮字。待確認，需看畫面。 |
| 28 | 5460 | 4 | 打烊店招牌字太小 | 已修 | b610e0ac3（r55）fix(street): closed signs are easier to read（打烊字放大、加外框） |
| 28 | 5460 | 5 | 右側「陳伯餅攤」「信箱」常駐蓋街景 | 疑似（待確認，需看畫面） | FirstYearPancakeEntry.ts 無 r51..r55 提交；a04de543b 只處理返回鈕避讓，未涉及陳伯餅攤與信箱常駐位置 |
| 29 | 5462 | 1 | 開場五塊黑框互疊 | 還沒人做 | zh-TW.json 與 DefenseGuide.ts、NeedDeployHintComposite.ts 有對應字串；r51..r55 無這些檔提交 |
| 29 | 5462 | 2 | 左邊第四張兵卡整張空白（鐵戟死士） | 已修 | d7117038d（r52）殼卡不推薦、編制頁開啟時換掉殼卡；e7b5378d3（r54）替補卡取自持有卡 |
| 29 | 5462 | 3 | 標題「年終守城・初」與季節不符 | 疑似 | r55 的 zh-TW 與 scripts 找不到此字面；實機未驗 |
| 29 | 5462 | 4 | 敗北結算沒寫糧草、城守、敵退 | 疑似 | SiegeText.ts 已有「被掠走」字樣（F-conquest siege-text-chaos-r32.patch 已在 r55）；敗北結算頁未核對 |
| 29 | 5462 | 5 | 「返回首頁」實為回大廳 | 還沒人做 | 「返回首頁」字串：git log -S 在 r51..r55 無增刪；BattleUIBridge.ts 的提交未改此字 |
| 30 | 5463 | 1 | 列表直接寫出每人運氣數值 | 已修 | 7fee89ef8（r55）fix(roster): hidden luck is not listed or sortable |
| 30 | 5463 | 2 | 「運」字飄在卡片外 | 疑似 | 7fee89ef8 清空未揭曉的 Luk 標籤；飄字來源未核對 |
| 30 | 5463 | 3 | 卡片只佔約八成寬 | 疑似 | C-resource roster-chip-layout-1231z.patch 已在 r55（GeneralRosterLayoutBounds 測試）；未實測寬度 |
| 30 | 5463 | 4 | 「武將列表」標題未置中 | 疑似（待確認，需看畫面） | general-list-main.portrait.json 只 7d53cb21a 動位置；標題對齊需看畫面 |
| 30 | 5463 | 5 | 返回鍵小、字看不清 | 還沒人做 | 7d53cb21a（r54）只改返回鈕與欄頭位置（top 16→138），未改尺寸 |
| 31 | 5464 | 1 | 求籤令數字被提親機率鈕蓋住 | 已修 | r56 8ae497b5b fix: 求籤令重排（bonding-setup-main.json 底列由右到左排列，求籤令字靠右、緊貼提親機率左邊；BondingOracleBottomRow 測試）。依標題與測試判定，實機未驗。 |
| 31 | 5464 | 2 | 大廳找人鈕浮在視窗外、蓋住出去逛逛 | 疑似 | a04de543b（r54）只處理大街找人鈕層級；大廳未核對 |
| 31 | 5464 | 3 | 無對象時中間大片白 | 疑似（待確認，需看畫面） | 「沒有對象」空狀態字樣在 KaimengFlowController 等處；求籤頁版面需看畫面 |
| 31 | 5464 | 4 | 白底、綠鈕、藍關閉 | 要美術或要裁 | — |
| 31 | 5464 | 5 | 不可按的鈕字太淡、無說明 | 還沒人做 | 「路線：不限」在 bonding-setup-main*.json；r51..r55 無提交 |
| 32 | 5465 | 1 | 針灸找穴整頁像沒做完 | 還沒人做 | AcupuncturePlay.ts、LifeVenueSpotLayout.ts 在 r51..r55 無提交 |
| 32 | 5465 | 2 | 「這裡能做什麼」大鈕小字、無關閉鈕 | 已修 | r56 471f910c5 fix(street): larger text and a close button in the shop action popup（LifeProtoScene.ts 項目字放大到至少 18 css px、加右上關閉鈕；LifeVenueSpotPopup 測試）。依標題與程式判定，實機未驗。 |
| 32 | 5465 | 3 | 日期被「已找到 0/3」條蓋住 | 已修 | r56 83c4defb1 fix(street): the find-people bar no longer covers the date（LifeStreetFigure.ts 任務條頂緣至少在頂欄底緣下）；bc56bc726（r55）先避店名牌。依標題判定，實機未驗。 |
| 32 | 5465 | 4 | 武將站一起時頭像與名字互蓋 | 已修 | r56 0d08f5816 fix(street): people on the street no longer cover each other（LifeStreetMotion.ts portraitHeadField：直拿大頭身寬改用頭寬、兩排都算擠；LifeStreetPortraitOverlap 測試）。依標題判定，實機未驗。 |
| 32 | 5465 | 5 | 打工條件沒到只說「店裡暫時沒人」 | 已修 | r56 fa8a0a330 fix(street): the work button says what is missing（LifeWorkButtonPlan.ts 改用 need_hand 文案「要先派一位家臣進店」，店裡無自家家臣時打工鈕灰階；LifeWorkEnterHand 測試）。 |
| 32 | 5465 | 6 | 布莊兩張縮圖一樣 | 還沒人做 | 查 LifeShopGamePanel.ts、LifeShopGameLogic.ts：r51..r55 無提交 |
| 33 | 5466 | 1 | 商店整頁近全黑 | 疑似（待確認，需看畫面） | 49ab5a986 只改街上店內人物面板底板（ShopRosterLayout.ts）；「商店整頁近全黑」來源需看畫面 |
| 33 | 5466 | 2 | 手機橫屏「詳情」太小 | 已修 | r56 178369590 fix: 召喚詳情橫屏字級（GachaListModalSize.ts；GachaInfoLandscapeFont 測試）。依標題判定，實機未驗。 |
| 33 | 5466 | 3 | 召喚頁多處字超框 | 已修 | r56 1cda1fdcc fix(gacha): pity, balance and price texts stay inside their frames（GachaFrameFit.ts、GachaTextFit.ts；GachaTextInFrame 測試）。依標題判定，實機未驗。 |
| 33 | 5466 | 4 | 傭兵面板透出底字、蓋人物 | 已修 | r56 ac9aa5ad6 fix: 傭兵面板不透底（GachaScreenExtras.ts；GachaMercenaryPanelOpaque 測試）。依標題判定，實機未驗。 |
| 34 | 5467 | 1 | 推薦進來的卡在選卡視窗找不到 | 已修 | r56 8c860d1a9 進編制頁自動移出選卡視窗看不到的卡（SortieSetupController.ts；SortieUnownedDeck 測試）；8e90b52a0 推薦只取持有的卡（SortieRecommendOwnedPool 測試）。依程式與標題判定，實機未驗。 |
| 34 | 5467 | 2 | 敵將欄下方一行字被蓋 | 疑似 | 同 20.1：E-proto sortie-weather-label-1228b.patch 已在 r55 |
| 34 | 5467 | 3 | 後勤官奧義與戰法字太小 | 還沒人做 | 查 character-ds3-tactics-content.json、ultimate-select-popup-content.schema.json：r51..r55 無提交 |
| 34 | 5467 | 4 | 開戰載入畫面整片灰 | 疑似（待確認，需看畫面） | 開戰載入畫面未找到對應提交；sortie-load-fail-1228a 補丁與載入無直接關係，需看畫面 |
| 35 | 5468 | 1 | 店裡「信箱」壓在「返回」鈕上 | 已修 | a04de543b（r54）fix(street): the back button always works（店內信封避開返回鈕） |
| 35 | 5468 | 2 | 店裡人物下半身深灰方塊、無名字 | 疑似（待確認，需看畫面） | 3d65ab073 與 a04de543b 未涉及店內人物繪製；需看畫面 |
| 35 | 5468 | 3 | 車夫內容擠右邊、左半空白 | 疑似（待確認，需看畫面） | 車夫相關資料在 street-encounters.json；UI 版面 r51..r55 無提交，需看畫面 |
| 35 | 5468 | 4 | 木工小遊戲沒說要拖 | 疑似（待確認，需看畫面） | 木工小遊戲 UI 程式未找到；需看畫面確認是否有拖曳提示 |
| 35 | 5468 | 5 | 任務「已找到 0/3」找到人也不動 | 還沒人做 | 查 StreetFirstVisit.ts：r51..r55 無提交；StreetFirstVisitHud.ts 只 bc56bc726 改位置 |
| 36 | 5469 | 1 | 城區地圖仍是色塊示意圖 | 疑似（待確認，需看畫面） | 城區地圖資料在 generals.json 等；UI 無 r51..r55 提交，需看畫面 |
| 36 | 5469 | 2 | 「這一季的正事」要的免費練習找不到 | 還沒人做 | FirstYearGoals.ts、LifeWorkButtonPlan.ts 在 r51..r55 無提交；LifeProtoScene.ts 仍有「免費練習」字樣 |
| 36 | 5469 | 3 | 地圖與店裡名字不一致 | 疑似（待確認，需看畫面） | life-city-map.*.json 與店名資料未逐一比對；需看畫面 |
| 36 | 5469 | 4 | 事件對白露出武將代號 | 疑似（待確認，需看畫面） | 事件對白資料在 events-1217-6 等；未找到 UI 代號顯示程式，需看對白 |
| 36 | 5469 | 5 | 大街橫屏疊字 | 疑似 | a04de543b（r54）橫屏頂右版面；疊字未實測 |
| 36 | 5469 | 6 | 外交頁提示框蓋住外交分頁鈕 | 疑似（待確認，需看畫面） | E-proto r16-dc-56-map-buttons.patch 已在 r55 樹內（DiplomacyPage.ts），未核對外交分頁提示框 |

# 畫面審核 1～39 issue 逐點狀態

資料底版：cloud/v66-r56（535ec419d）。已讀 issue 留言、r46～r56 提交、尚未進 r56 的 r57 候選補丁；審核 38、39（issue 5471、5472）內文已讀，留言 0 則。

## 計數（共 185 列、39 張；含留言新增的點）

| 狀態 | 列數 |
|---|---|
| 已修 | 29 |
| 已備補丁未進 | 8 |
| 製作中 | 7 |
| 還沒人做 | 35 |
| 要美術或要裁 | 30 |
| 疑似 | 76 |

## 讀表前先看

- 只讀程式、提交與留言，沒有開畫面實看；「已修」實機效果未驗。
- 「疑似」不可當已修。證據欄「看：…」寫要看的畫面、尺寸或直橫屏、看什麼算好，下個測試包照表核對。
- 「已備補丁未進」的補丁未進 r56，進版前仍算沒修到玩家手上。

## 逐點

| 審核 | issue | 點 | 問題 | 狀態 | 證據 |
|---|---|---|---|---|---|
| 1 | 5431 | 1 | 橫屏「出去逛逛」蓋住☰選單鈕 | 已修（r56 b980b1b23 fix(lobby): the street button leaves room for the more button in landscape） | diff：HallLandscapeChrome.ts hallStreetRightInset 改為不分放大門檻一律讓出☰寬（原本只在縮小時才讓）；留言 12:26 UTC 指 1280×720 壓住。實機未驗。 |
| 1 | 5431 | 2 | 「出去逛逛」文字偏右、左側空白 | 疑似 | 看：大廳橫屏右下「出去逛逛」鈕／1280×720 橫屏／文字在鈕內左右留白接近。b980b1b23 同改此鈕右側讓位，會連帶影響文字位置，未核。 |
| 1 | 5431 | 3 | 教學提示字疊在「推進一季」字上 | 疑似 | 看：大廳橫屏底部教學提示與「推進一季」鈕／1280×720 橫屏／提示字與鈕字不重疊。r46–r56 無改推進一季版面的提交；C-resource hall-landscape-1227c.patch 不在 pending，未核。 |
| 2 | 5432 | 1 | 許願祭壇整頁黑底紅格，不套大廳風 | 要美術或要裁 | 風格問題。留言 11:45 UTC 平板 820×1180 截圖同見；wish-altar-main.json 在 r46–r56 無提交。 |
| 2 | 5432 | 2 | 開祭壇時底下「武將」子選單仍開著 | 疑似 | 看：大廳底列「武將」子選單展開後點許願祭壇／1280×720 橫屏與 820×1180 平板直屏／開祭壇後子選單應收起。r46–r56 無大廳子選單提交；C-resource hall-hide-on-subpage-1228b.patch 不在 pending，未核。 |
| 2 | 5432 | 3 | 補貼行「黃金」拆成「黃／金 600」 | 還沒人做 | wish-altar-main.json 同一行文案，r46–r56 無許願頁提交，無換行處理。 |
| 2 | 5432 | 4 | 五個「空位」占大半畫面、沒有說明 | 要美術或要裁 | 需決定空位要做什麼或隱藏；r46–r56 無改許願頁。 |
| 3 | 5433 | 1 | 榮譽牆整頁黑底、下半頁空白 | 要美術或要裁 | 風格與留白問題；HonorWallCollectionController.ts 在 r46–r56 無改動。 |
| 3 | 5433 | 2 | 「進行中：第 1 年」重複兩次 | 還沒人做 | 程式確認：HonorWallCollectionController.ts detailHeader（:110 起）與 yearCard0Label 都用 ui.honor_wall.current_year_preview 同一文字，會重複；r46–r56 無該檔提交。 |
| 3 | 5433 | 3 | 「本屆前三名」下只有一個「-」 | 還沒人做 | 程式確認：topThreeBody 無資料時回 '-'（HonorWallCollectionController.ts 約 :115）；r46–r56 無改。 |
| 3 | 5433 | 留1 | 榮譽牆太早點沒反應（大廳未掛好時無提示） | 已修（留言＋r56 bf610c91c test(lobby): the honor wall says the hall is getting ready when opened early） | 留言 12:35 UTC稱 v66-r54 程式已跳「大廳還在準備」，只有公開第 65 版沒有；bf610c91c 測試鎖住 LobbyRecordsPanels.openHonorWall 走 showNotOpenYet。實機未驗。 |
| 4 | 5434 | 1 | 「武將」子選單 7 顆，「名冊」「總覽」被拆成兩行，季報信箱壓到鈕字 | 還沒人做 | 留言 12:10 UTC 實測公開第 65 版 1280×720 仍換行、季報信箱壓道場總覽與榮譽牆一帶；r46–r56 無大廳子選單提交（b980b1b23 只動逛逛鈕）。C-resource family-card-menu-1228a.patch 不在 pending，未核。 |
| 4 | 5434 | 2 | 未開放鈕「名稱／官階／開放」擠成三行小字 | 疑似 | 看：大廳底列「武將」子選單內未開放鈕／1280×720 橫屏與 390×844 直屏／三段字各成一行、可讀。LobbyCityHubController.ts:149 只見官職鎖定 API；r46–r56 無大廳子選單提交。 |
| 4 | 5434 | 3 | 子選單蓋住「任務」紅點數字 | 疑似 | 看：大廳底列「任務」紅點與「武將」子選單展開時／1280×720 橫屏／紅點數字完整可見。留言只提季報信箱壓道場總覽與榮譽牆，未提任務紅點；r46–r56 無相關提交。 |
| 5 | 5435 | 1 | 學府「明年春天見！」與「明年春天開放」氣泡重疊 | 已修（r54 796b73677 fix(nurture): only one speech bubble shows at a time） | diff：NurtureHubModel.ts 段上有狀態條或鎖定說明時不帶 NPC 氣泡；留言 11:51 UTC 稱「雲端已修，排在 r53（併入 r54）」。留言 11:05 列的支援卡與敬請期待疊字，同一條件也涵蓋，未實機。 |
| 5 | 5435 | 2 | 「先祖在上……」氣泡被底列「任務」鈕蓋住 | 疑似 | 看：培育院／390×844 直屏／「先祖在上」氣泡完整、不被底列「任務」鈕蓋。796b73677 只改氣泡顯示條件，未動位置；3d65ab073 的避讓屬街上泡泡，培育院是否共用未核。 |
| 5 | 5435 | 3 | 頂端資源列上方留一塊黑 | 疑似 | 看：培育院／360×800 與 390×844 直屏／頂端資源列貼頂、上方無黑帶。r46–r56 無培育院版面提交。 |
| 5 | 5435 | 4 | 底列五顆分開的鈕，與大廳底列不同 | 疑似 | 看：培育院底列與大廳底列並排／390×844 直屏／同一套鈕樣式與間距。r46–r56 無大廳底列或培育院版面提交。 |
| 5 | 5435 | 留1 | 資源列最右「700」被選單鈕蓋住一部分 | 還沒人做 | 留言 11:51 UTC（360×800）明載「還沒修」；r46–r56 無培育院頂列提交。 |
| 6 | 5436 | 1 | 春末相遇咖啡底黃平面鈕，不套大廳風 | 要美術或要裁 | 風格問題；r46–r56 無 YouthMeetLayout／FirstYearMeetPage 提交。 |
| 6 | 5436 | 2 | 頭像下到按鈕之間大片空白、沒有對白 | 疑似 | 看：春末相遇合併頁／直屏 390×844／頭像與按鈕之間有對白框、空白明顯縮小。r46–r56 無該頁提交；F-conquest first-year-popup-queue-1228b.patch 不在 pending，未核。 |
| 6 | 5436 | 3 | 六張頭像位置與大小不一（趙雲偏左下） | 疑似 | 看：春末相遇六張頭像／直屏 390×844／每列大小一致、位置對齊。同上，r46–r56 無提交，1228b 補丁未核。 |
| 7 | 5437 | 1 | 結緣配置整頁白底青綠鈕，不套美術 | 要美術或要裁 | 風格問題；bonding-setup-main 的 r56 8ae497b5b 只動求籤令底列，未換整頁風格。 |
| 7 | 5437 | 2 | 按鈕大小、位置散落，中間空一大片 | 疑似 | 看：大廳底列「武將」→「結緣」／390×844 直屏／五顆鈕（前往延攬、名士占卜、隱藏血脈、找人、提親機率）對齊、中間空白縮小。8ae497b5b「求籤令重排」只調其中一列（bottom 6→60、label 寬 180→130、right 220→408），其餘鈕未見改動。 |
| 7 | 5437 | 3 | 停用的「路線：不限」「譜牒密考」字色太淡 | 疑似 | 看：結緣配置停用鈕／390×844 直屏／停用字在底色上清楚可讀。8ae497b5b 新增的 bonding.label.oracle 是求籤令樣式，不是停用色；停用字色未改。 |
| 8 | 5438 | 1 | 右上「返回」蓋住排序列最右邊那顆 | 已修（r54 7d53cb21a fix(roster): the back button no longer covers the list header） | diff：general-list-main.portrait.json 欄頭 top 16→138，GeneralListLayout.ts 直屏 header 改為 138；留言 12:10 UTC 所測為 v65，早於該提交（12:17 UTC）。實機排序鈕未驗。 |
| 8 | 5438 | 2 | 深藍底加金框，不套大廳風 | 要美術或要裁 | 風格問題；r46–r56 無改武將名冊風格。 |
| 8 | 5438 | 3 | 武將少時下方三分之一空白 | 疑似 | 看：武將名冊／390×844 直屏／武將 3～5 位時下方空白可接受或已收。7d53cb21a 只動頂部位置（欄頭與列表 top），未見少項時的版面處理。 |
| 9 | 5439 | 1 | 按「極限」後任務榜關閉，跳出「天下征鋒」小視窗 | 還沒人做 | r46–r56 無極限任務／任務榜相關提交；「天下征鋒」字串只見 extreme-task-main.json、hall-board-main.json；GameSession.ts 無跳轉改動。 |
| 9 | 5439 | 2 | 小視窗羊皮底、咖啡鈕，不套風 | 要美術或要裁 | 風格問題。 |
| 9 | 5439 | 3 | 字太小；深色字放深咖啡底幾乎看不到 | 疑似 | 看：極限任務榜與「天下征鋒」小視窗／390×844 直屏與 1280×720 橫屏／字可讀、深字在深底對比足夠。extreme-task-main.json 與 r46–r56 無相關提交。 |
| 10 | 5440 | 1 | 戰報中央一塊黑框配暗紅鈕，不套風 | 要美術或要裁 | 風格問題；JournalTexts、OfflineBattleSnapshot 在 r46–r56 未改。 |
| 10 | 5440 | 2 | 戰報字極小，手機讀不到 | 疑似 | 看：戰報頁／390×844 直屏／內文字級手機上可讀。battle-review-main.json 與 JournalTexts 在 r46–r56 無提交。 |
| 10 | 5440 | 3 | 無戰報時關閉鈕浮中間、下方全黑，0 筆仍顯示翻頁鈕 | 疑似 | 看：戰報頁無紀錄狀態／390×844 直屏／關閉鈕位置正常、0 筆時不顯示翻頁鈕。battle-review-main.json 有「上一頁」字串，r46–r56 無提交。 |
| 11 | 5441 | 1 | 風雲榜標題與關閉鈕疊在大廳頂列上 | 疑似 | 看：大廳→風雲榜／1280×720 橫屏（對照直屏）／標題與關閉鈕在頂列下方、不重疊。r46–r56 無風雲榜提交；C-resource hall-landscape-1227c.patch 不在 pending，未核。 |
| 11 | 5441 | 2 | 風雲榜深藍底、無名次時整頁空白 | 要美術或要裁 | 風格為主；空白狀態未查。 |
| 11 | 5441 | 3 | 三國日報第一天只有「今天沒有新消息」一行 | 要美術或要裁 | 內容多寡屬設計決定；DailyReading.ts 仍用 ui.daily.none，r46–r56 未改。 |
| 12 | 5442 | 1 | 深灰底配紅、綠、藍純色塊鈕，不套正式畫風 | 要美術或要裁 | 風格問題；雜貨鋪「收購」與市集掛單看板（issue 5442 內文）。 |
| 12 | 5442 | 2 | 鈕上的字未置中；「去看生活技能」字極小 | 疑似 | 看：雜貨鋪→收購或市集掛單看板／1280×720 橫屏／鈕字置中、「去看生活技能」字可讀。r46–r56 無改 GroceryShopPanel 鈕字；a04de543b 只動返回與找人層級。 |
| 12 | 5442 | 3 | 「找人」鈕浮在視窗上面、沒收起來 | 已修（r54 a04de543b fix(street): the back button always works and closes the open window first） | diff：LifeProtoScene.ts placeFindLayer 用 findLayerTarget 把找人鈕放在第一個開著頁面正下方；FIND_BUTTON_SHOW_PAGES 含 GroceryShopPanel、LifeListingBoard。實機未驗。 |
| 12 | 5442 | 4 | 視窗蓋住大街標題，只露上半截字 | 疑似 | 看：大街開啟收購或掛單視窗時的頂部標題／1280×720 橫屏／標題完整可見。a04de543b 只調返回鈕與找人鈕層級，標題未見處理。 |
| 12 | 5442 | 留1 | 掛單看板開著時，右上「返回」按了沒反應（留言 11:14 UTC，真滑鼠） | 已修（r54 a04de543b fix(street): the back button always works and closes the open window first） | diff：onStreetTopBack→closeTopPage→topPageToClose 先關最上層「開著且有關閉函式」的頁；市集掛單看板 LISTING_BOARD_PANEL 有 pageClosers 登錄（LifeProtoScene.ts openListingBoard）。留言早於提交。實機未驗。 |
| 13 | 5443 | 1 | 茶館直屏字小，說明與鈕字看不見 | 疑似 | 看：茶館／390×844 直屏／說明與鈕字清楚可讀。r46–r56 無茶館版面提交。 |
| 13 | 5443 | 2 | 整頁藍綠底、下三分之二空白 | 疑似 | 看：茶館／390×844 直屏／版面比例與留白合理、無大片空白。r46–r56 無茶館提交。 |
| 13 | 5443 | 3 | 粉紅、綠色小鈕不成套、不好按 | 要美術或要裁 | 配色屬美術；點擊區大小未查。 |
| 14 | 5444 | 1 | 直屏室內右上「返回」被「信箱」蓋住，只剩箭頭 | 已修（r54 a04de543b fix(street): the back button always works and closes the open window first） | diff：LifeVenueCardLayout.ts venueEnvelopeClearOfBack 讓信封落在返回鈕正下方、避開返回鈕；留言 11:14 UTC 指直屏返回開成信箱，早於提交。實機未驗。 |
| 14 | 5444 | 2 | 小狗站在二樓窗邊半空，沒踩地板 | 疑似 | 看：生活圈店內二樓窗邊小狗／390×844 直屏與 1280×720 橫屏／小狗腳落在地板上。r55 ui-spec 與 scripts 查無「小狗」字串，r46–r56 無相關版面提交。 |
| 14 | 5444 | 3 | 「店裡暫時沒人，等會兒再來看看。」全寬白橫幅切過畫面中央 | 還沒人做 | life.shop.empty_hint 原字未改（zh-TW.json:8032、LifeShopSceneZh.ts:8）；02c5109ed 只改標頭文字；49ab5a986 只加清單底板，不是此橫幅。r46–r56 無橫幅版面提交。 |
| 15 | 5445 | 1 | 路人泡泡比店面大，蓋住鐵匠鋪，「陳伯餅攤」疊在泡泡上 | 疑似 | 看：大街→路人泡泡／390×844 直屏／泡泡不蓋店招、與「陳伯餅攤」字不疊。3d65ab073 只改避讓上限（寬不設限、高不超過 45%），未縮泡泡寬；3e6378155 只管一次一句。 |
| 15 | 5445 | 2 | 「已找到 0/3」黑條蓋住標題下的季節字 | 已修（r56 83c4defb1 fix(street): the find-people bar no longer covers the date） | diff：LifeStreetFigure.ts 任務條頂緣至少在頂欄（標題＋日期）底緣下方，直式頂欄變高時不再蓋到日期行；季節字即頂欄日期行。實機未驗。 |
| 15 | 5445 | 3 | 平板「信箱」變成大方塊、字很小 | 疑似 | 看：大街→信箱／平板 820×1180 直屏與橫屏／信箱大小與字級與手機一致。a04de543b 改的是店內信封，未見大街平板信箱處理。 |
| 16 | 5446 | 1 | 客棧咖啡底、純色塊、藍色關閉鈕，不套風 | 要美術或要裁 | 風格問題。 |
| 16 | 5446 | 2 | 規則說明與「客人要安靜的房」字太小 | 疑似 | 看：客棧店內規則說明／平板或 390×844／字級可讀。471f910c5 r56 放大店內 venue 彈窗項目字到 18 css px，是否含規則說明未核；LifeShopGameLogic.ts 的「客人要」字串在 r46–r56 無改。 |
| 16 | 5446 | 3 | 沒有客人與房間圖，像表格 | 要美術或要裁 | 缺插圖屬美術。 |
| 17 | 5447 | 1 | 祠堂整頁白底、青綠與粉紅鈕，不套正式畫風 | 要美術或要裁 | 風格問題；與結緣配置同一套舊樣式。 |
| 17 | 5447 | 2 | 停用的「親子談話」等字色太淡 | 疑似 | 看：大廳培育→祠堂的停用鈕／390×844 直屏／停用字在底色上可讀。clan-shrine-main.json 有「親子談話」字串，r46–r56 無祠堂提交。 |
| 17 | 5447 | 3 | 大街的「找人」鈕浮在祠堂上 | 疑似 | 看：大廳培育→祠堂（開著時）／390×844 直屏／找人鈕不浮在祠堂之上。a04de543b 的 placeFindLayer 只對 FIND_BUTTON_SHOW_PAGES 內的大街頁面生效；祠堂是否屬該節點結構未核。 |
| 17 | 5447 | 4 | 中間大片空白，沒有祠堂感 | 要美術或要裁 | 留白與美術問題（牌位、香案等）。 |
| 18 | 5448 | 1 | 出陣第四張「鐵戟死士」灰掉、效果待補、不能出陣 | 已備補丁未進（cloud/E-proto docs/patches/r56-tally-passive-unblock.patch，184927d0e） | 推薦不再選這張卡已修（d7117038d、8e90b52a0）；卡本身仍灰。鐵戟死士＝惡來符（elite-troop-codex-v1.json index 26），推定模板 tiger-tally-e-lai-fu 在補丁 PASSIVE_16 內，補丁未進 r56。 |
| 18 | 5448 | 2 | 「效果待補」是給開發者看的字 | 還沒人做 | zh-TW.json:2520 與 TallyCardStyle.ts:114 的 ui.tally.card.pending_effect 原字未改；184927d0e 只放行 16 張，南蠻 3 張仍顯示待補字。 |
| 18 | 5448 | 3 | 系統推薦編制沒避開不能用的卡（理由「稀有度高且兵種不重複」） | 已修（r52 d7117038d fix(sortie): the suggested lineup never picks a card that cannot be used） | diff：推薦（PreBattleRecommend/SortieBestLineup）排除殼戰法；r54 e7b5378d3、r56 8e90b52a0 再限擁有範圍。理由字串 prebattle.reason.tally.rarityDiversity（zh-TW.json:2009）仍在，文字未改。 |
| 19 | 5449 | 1 | 兵卡名稱與「兵／糧」數字壓在框線上 | 疑似 | 看：戰場兵卡列（左側兵卡）／橫屏 1280×720／名稱與兵糧數字完整在框內、不壓框線。TallyCardPainter.ts 在 r51..r56 無提交（commits.tsv 無）；tally-list-shared-art-1231r 版面未核。 |
| 19 | 5449 | 2 | 四張兵卡都是同一張暗色士兵圖，編制頁每張圖不同 | 疑似 | 看：編制頁兵卡列／橫屏 1280×720／四張兵卡圖是否各不相同。r51..r56 無兵卡圖提交；tally-list-shared-art-1231r（共用卡圖）是否涵蓋未核。 |
| 19 | 5449 | 3 | 頂列「代打」「加速」之間深色鈕用途不明 | 還沒人做 | 查 ui-spec/layouts/battle-log-main.json（含「代打」）、BattleController.ts：r51..r56 無提交。 |
| 19 | 5449 | 4 | 「撐過 10 回合也算守住」小字跑出天氣框外 | 還沒人做 | zh-TW.json:10469 battle.hud.hold_win 仍為「撐過 {0} 回合也算守住」，未改；r51..r56 無天氣框／HUD 版面提交。 |
| 20 | 5450 | 1 | 「晴天：無額外戰場效果」在敵將欄下緣被切 | 疑似 | 看：編制頁敵將欄／橫屏 1280×720／晴天字整行可見、不被敵將框切。E-proto sortie-weather-label-1228b.patch 是否已進未核；r51..r56 無此版面提交。 |
| 20 | 5450 | 2 | 敵將張寧只有黑色剪影，像缺圖 | 要美術或要裁 | 缺頭像屬美術；generals.json 有張寧條目，r51..r56 無頭像提交。 |
| 20 | 5450 | 3 | 教學戰「一鍵最佳陣容」只跳提示、陣容不變 | 還沒人做 | 535ec419d SortieSetupController.ts:918 仍 t('sortie.best.disabled.tutorial')；文案未改；d7117038d 只改推薦過濾（PreBattleRecommend.ts、SortieBestLineup.ts），未動此分支。 |
| 21 | 5451 | 1 | 大廳「推進一季」「商城」「培育」同列的 Missions、Generals、Sortie 為英文 | 製作中 | 留言 2026-12-29T11:17:38Z：版面文字只有 text、沒有 textKey 時 UILabelText.ts:14-24 不查翻譯，全版面 473 筆；「雲端正在準備補鍵的補丁」（cloud/D-quality a0ee7c3d 說明），補丁未進 repo。11:12:37Z 留言：63 條中 40 條其實已有英文譯文。 |
| 21 | 5451 | 2 | 每季引導句「到公會打工，或到店裡按『免費練習』練一次」英文模式仍是中文 | 已備補丁未進 | cloud/C-resource e5e9e1cec docs/patches/r57-first-year-free-practice.patch：新鍵 year1.first.learn.errand_guild_v3、work.summer_guild_v3 四語，FirstYearGoals 由 v2 換 v3；底 535ec419d 仍是 v2 鍵（補丁 - 行可見）。PROG 譯名待總PM 過目。 |
| 21 | 5451 | 3 | 開場教學標題英文、內文中文 | 疑似 | 看：開場教學（第一次進遊戲）／橫屏 1280×720／標題與內文同語言。OnboardingCardSkin.ts、OnboardingFlowController.ts 中文字串在，英文標題來源未找到。 |
| 21 | 5451 | 4 | 商城、武將、出征三個子選單中文（含🔒開放） | 製作中 | 留言 2026-12-29T11:17:38Z 同根因（商城等鈕只有 text、無 textKey，補鍵補丁製作中）；子選單逐字未比對。 |
| 21 | 5451 | 5 | 許願祭壇整頁中文 | 製作中 | 留言 2026-12-29T11:17:38Z 同根因（全版面 473 筆無 textKey）；wish-altar-main.json 內 textKey 與 text 各 16 行，未逐條比對是否在清單內。 |
| 21 | 5451 | 6 | 背包物品名中文、說明英文 | 還沒人做 | 查 ItemDef.ts：r51..r56 無提交（commits.tsv 無）。 |
| 21 | 5451 | 7 | 武將名中文、諸侯地圖名英文 | 還沒人做 | 查 LordLineService.ts、LifeLocalResidents.ts：r51..r56 無提交。 |
| 21 | 5451 | 8 | 左側圓鈕「祭」「圖」為中文字 | 疑似 | 看：大廳左側圓鈕／橫屏 1280×720／英文模式下圓鈕字為英文。git grep 無「祭」「圖」獨立字串常數，來源未找到。 |
| 22 | 5452 | 1 | 武將經驗只列趙雲，參謀、後勤未列 | 已修 | e90b66a79（r54）fix(result): the victory screen lists the commander, strategist and deputy；BattleUIBridge.ts、VictoryResultPresenter.ts（+68 行）、VictoryResultComposite.ts 有 diff。實機未驗。 |
| 22 | 5452 | 2 | 「功業 77」無說明、無進度條 | 還沒人做 | 78952177b（r54）只在藍底頁 GeneralDetailScreen.ts 加一行 careerEpLineText（「功業 n/max」），沒有說明文字與進度條；深褐頁無功業字。 |
| 22 | 5452 | 3 | 沒顯示兵種熟練、戰法、等級等變化 | 還沒人做 | 留言 2026-12-29T11:21:42Z（v65 實測）：四頁無兵種熟練數值、等級無數字；r51..r56 無相關提交。 |
| 22 | 5452 | 4 | 戰利品「軍令狀×1」無圖、無用途 | 還沒人做 | r51..r56 無戰利品圖示提交；ItemDef.ts 未動（commits.tsv 無）。 |
| 22 | 5452 | 5 | 戰報文字條蓋住主將「趙雲」 | 疑似 | 看：戰報結算（勝利）／橫屏 1280×720／趙雲名字完整可見、不被文字條蓋。result-veil-battle-1230c.patch 是否為同一元素未核；e90b66a79 同區也改了三人區段，未實測。 |
| 22 | 5452 | 6 | 戰報按鈕字過長拆兩行、「首功」貼標題 | 疑似 | 看：戰報結算按鈕區／橫屏 1280×720／按鈕字一行、「首功」與「武將經驗」標題有間距。ResultPopupComposite.ts 在 r51..r56 無提交。 |
| 23 | 5453 | 1 | 新頁藍底清楚，按「更多」跳到深褐舊頁，像換了另一個遊戲 | 要美術或要裁 | 兩頁並存屬版面決策；r51..r56 未合併。 |
| 23 | 5453 | 2 | 同一武將運氣：新頁「未知」、舊頁 80 | 已修 | 09e09a122（r54）fix(general): hidden luck stays hidden on the older detail page：CharacterDs3StatsChild.ts 新增 buildDs3LukView，未揭曉時列文字為「未知」、條長歸零；0be316bfa（r55）藍底與各處統一；dcdbbf66c（r56）雷達不列未揭曉運氣。留言 11:35:09Z：揭曉方式待總PM 決定（不影響「不露 80」）。 |
| 23 | 5453 | 3 | 舊頁很多字又小又暗，橫屏幾乎看不見 | 還沒人做 | r51..r56 只 09e09a122、dcdbbf66c 動 CharacterDs3StatsChild.ts 的運氣列與雷達；字級、字色未動。 |
| 23 | 5453 | 4 | 舊頁左邊「送禮」蓋在切換上一位的箭頭上 | 疑似 | 看：深褐舊頁（武將詳情）／橫屏 1280×720／送禮鈕與切換箭頭不重疊。「送禮」字樣未在深褐頁 layout 找到，位置需看畫面。 |
| 23 | 5453 | 5 | 舊頁名聲寫「名將」，數字卻是「—」；帶兵列兩個「—」 | 疑似 | 看：深褐舊頁名聲格與帶兵列／橫屏 1280×720／名聲有數字或合理說明，不是孤立「—」。「名將」未在深褐頁 layout 找到，「—」來源未追。 |
| 23 | 5453 | 6 | 新頁「將階」標籤和頭髮、槍尖疊在一起 | 疑似 | 看：新頁（藍底）武將頭像區／橫屏 1280×720／將階標籤與頭髮、槍尖不重疊。藍底頁將階標籤位置未核；r51..r56 只 78952177b 動該頁功業行。 |
| 23 | 5453 | 7 | 兩頁都沒有「功業」，結算 +1 找不到 | 還沒人做 | 藍底頁已由 78952177b（r54）加「功業 n/max」一行；深褐頁 CharacterDs3 相關檔無功業字樣，r51..r56 未動。 |
| 23 | 5453 | 新1 | 舊頁左上「武將日誌」「逸事」看得到、點了畫面無變化 | 疑似 | 留言新增 2026-12-29T11:25:05Z：點了兩次無反應，建議先收起。535ec419d 有「武將日誌」字串（zh-TW UI_JOURNAL_TITLE），但 r51..r56 無此鈕提交。看：深褐舊頁左上／橫屏 1280×720／點了有開啟或已收起。 |
| 24 | 5454 | 1 | 北邊被標題列切掉，幽州看不到 | 還沒人做 | 查 ui-spec/content/sandtable-territory-states-v1.json（含幽州、豫州）：r51..r56 無提交。 |
| 24 | 5454 | 2 | 豫州大片米黃底、部分未上色，像沒畫完 | 要美術或要裁 | 留言 2026-12-29T11:45:36Z（平板 820×1180）：米黃色是玩家地盤，不是未上色；建議換成金色等醒目色。配色屬美術／裁決；cloud/B-intel lobby-map-base-1228b.patch 未進 r56。 |
| 24 | 5454 | 3 | 右上「返回」貼螢幕右邊，邊框被切 | 疑似 | 看：大地圖／橫屏 1280×720 與平板直屏 820×1180／返回鈕完整在右上內側。E-proto dc-33-back-top-right.patch 是否已進未核。 |
| 24 | 5454 | 4 | 標題列深褐扁平風，與大廳藍白玉石不同 | 要美術或要裁 | 風格問題。 |
| 24 | 5454 | 5 | 找不到「我」的城，玩家的城沒有明顯標示 | 疑似 | 看：大地圖／平板 820×1180 第 1 年秋（橫屏同場景）／玩家城有城名與金框。留言 11:45:36Z：橫屏沒有城名和金框；是否要放大到某程度才出現，留言未確認。 |
| 24 | 5454 | 新1 | 洛陽被徐昌附近的框蓋一半；鄴、建業與圓點疊在一起 | 疑似 | 留言新增 2026-12-29T11:45:36Z（平板 820×1180 大地圖，截圖 tab-03-map-820.svg）。看：大地圖／平板 820×1180／城名與框、圓點不互疊。 |
| 24 | 5454 | 新2 | 平板「返回」在左下、橫屏在右上；專案規則要求一律右上 | 疑似 | 留言新增 2026-12-29T11:45:36Z：要求統一。看：大地圖／平板直屏 820×1180 與橫屏 1280×720／返回鈕位置一致在右上。 |
| 25 | 5457 | 1 | 道場頁七個空框，趙雲也只有名字 | 疑似 | 看：道場頁／橫屏 1280×720／空框與趙雲頭像是否顯示。E-proto dojo-owner-avatar-1227b.patch 是否已進未核（LineagePagesView.ts、DojoRowHead 測試）。 |
| 25 | 5457 | 2 | 前輩、師父、徒弟之間沒有連線 | 還沒人做 | 查 LineageTreePageModel.ts、LineagePagesView.ts：r51..r56 無連線相關提交。 |
| 25 | 5457 | 3 | 四張「前輩未知」撐到頁外，最外側兩張壓到外框 | 疑似 | 看：道場頁前輩列／橫屏 1280×720／四張卡都在頁框內。LineageTreePageModel.ts 有「前輩未知」字樣；版面溢出未核。 |
| 25 | 5457 | 4 | 右上說話框黑底小字，與其他白玉對話框不同 | 要美術或要裁 | 風格問題。 |
| 25 | 5457 | 5 | 最下面三顆鈕擠，「看其他道場」字頂到鈕邊 | 疑似 | 看：道場頁底列三鈕／橫屏 1280×720／字與鈕邊有間距。E-proto r17-dc-59-dojo-buttons.patch 是否已進未核。 |
| 26 | 5458 | 1 | 圍城視窗扁平灰藍、字小、兩鈕不分主次 | 疑似 | 看：圍城視窗（換季或出征時跳出）／橫屏 1280×720／字可讀、主次鈕可分辨。scripts/ui 未找到獨立圍城視窗，需看畫面。 |
| 26 | 5458 | 2 | 圍城視窗缺敵軍數、守軍數與剩餘季數 | 疑似 | 看：圍城視窗／橫屏 1280×720／有敵軍數、守軍數、剩餘季數三項。圍城視窗欄位未在程式找到；r51..r56 的 SiegeText.ts 與 GameSession 提交未涉視窗內容。 |
| 26 | 5458 | 3 | 大廳無被圍城警示（原句：要按出征才看得到） | 疑似 | 留言更正 2026-12-29T11:52:55Z：換季時也會自動跳圍城視窗（LobbyScene.ts:10601–10607），不只出征才見。看：大廳／橫屏 1280×720／按「先不理」後大廳是否仍留被圍城提示（未驗，實際換季未走過）。 |
| 26 | 5458 | 4 | 編制頁「晴天」字被敵將框壓住一半 | 疑似 | 看：編制頁／橫屏 1280×720／晴天字完整可見。同 20.1；E-proto sortie-weather-label-1228b.patch 是否已進未核。 |
| 26 | 5458 | 5 | 第一年推薦三張 UR，未檢查玩家是否持有 | 已修 | 8e90b52a0（r56）fix(sortie): recommend only cards and generals the player owns（推薦 tallies 改用 _deckPool）與 8c860d1a9（r56）fix: 進編制頁自動移出未持有的卡（_refreshDeckOnOpen 加未持有判定）；SortieSetupController.ts 兩個 diff 已確認。實機未驗。 |
| 27 | 5459 | 1 | 醫館：趙雲對白條壓在「進去」鈕上；頭像圈是空的 | 已修 | 3d65ab073（r55）fix(street): the speech bubble keeps clear of the shop buttons（AvatarTalk.ts、AvatarTalkBubble.ts 避讓店內按鈕）確認對白條部分。頭像圈空未查，需另看：看：醫館對白條／橫屏 1280×720／頭像圈有頭像。 |
| 27 | 5459 | 2 | 醫館、藥鋪：人物列與按鈕之間露出縮小的店內背景 | 已修 | 49ab5a986（r55）fix(street): the shop panel has a solid backing（ShopRosterLayout.ts 加底板；ShopRosterBackdrop 測試）。實機未驗。 |
| 27 | 5459 | 3 | 「店裡沒人」與「店主：正在搗藥」互相矛盾 | 已修 | 02c5109ed（r55）fix(street): the shop header says no acquaintance is here：無人時副字由「店裡沒人」改為「沒有熟人在店裡」（LifeProtoScene.ts diff 確認）。店主行 keeper_busy 未改，矛盾字面已消。實機未驗。 |
| 27 | 5459 | 4 | 賭坊「打烊」招牌仍可進去 | 疑似 | 留言撤回 2026-12-29T12:30:49Z：真滑鼠點名牌、建築、門口、人物都進不去，規則正常，原截圖為測試腳本繞過，「不用修」。狀態欄無「撤回」選項，暫列疑似，建議總審核刪此點。 |
| 27 | 5459 | 5 | 店內無右上返回鍵，「關閉／離開」寫法不統一 | 疑似 | 看：醫館店內／橫屏 1280×720／右上有返回鈕，下方文字統一。a04de543b（r54）動大街返回鈕與店內信封位置；店內「關閉／離開」字串未見改動提交。 |
| 27 | 5459 | 6 | 店內深褐平面風，與大街白玉風格不同 | 要美術或要裁 | 風格問題。 |
| 28 | 5460 | 1 | 上排店面（布莊、鐵匠鋪、雜貨鋪、藥鋪…）的房子被標題列切掉，只剩招牌 | 疑似 | 看：大街／橫屏 1280×720 與直屏 390×844／上排店面屋頂與招牌完整、不被頂欄切。LifeProtoScene.ts 有 r51..r56 提交但未涉店面版面；bc56bc726 只動任務條。 |
| 28 | 5460 | 2 | 「已找到 0/3」黑底條蓋住布莊招牌 | 已修 | bc56bc726（r55）fix(street): the find-people bar no longer covers shop signs（LifeStreetFigure.ts、StreetFirstVisitHud.ts 避開店名牌；LifeStreetChipAvoidPlates 測試）；r56 83c4defb1 再讓任務條在頂欄底緣之下。實機未驗。 |
| 28 | 5460 | 3 | 人物聚在一起時，對白框、名牌、「好感 +1」疊在一起 | 疑似 | 看：大街人物聚集處／橫屏 1280×720／對白框、名牌、好感 +1 不互疊。3e6378155（r55）一次只排一句大對白、0d08f5816（r56）人與人不互蓋；名牌與浮字未涉，未實測。 |
| 28 | 5460 | 4 | 「賭坊・打烊」「澡堂・打烊」灰底淡字太小、看不清 | 已修 | b610e0ac3（r55）fix(street): closed signs are easier to read（LifeStreetLongArt.ts 打烊字放大、加外框；LifeStreetClosedSignStyle 測試）。實機未驗。 |
| 28 | 5460 | 5 | 右側「陳伯餅攤」「信箱」常駐浮在畫面上，字小、蓋街景 | 疑似 | 看：大街／橫屏 1280×720／右側兩鈕不蓋主要街景、字可讀。FirstYearPancakeEntry.ts 在 r51..r56 無提交；a04de543b 只處理返回鈕避讓。 |
| 29 | 5462 | 1 | 開場同時出現五塊黑框（增兵、拖卡、戰功、戰功清單、守城提示）互相重疊 | 還沒人做 | 查 DefenseGuide.ts、NeedDeployHintComposite.ts 與相關字串：r51..r56 無這些檔提交（commits.tsv 無）。 |
| 29 | 5462 | 2 | 左邊第四張兵卡整張空白，只剩兵種圖示（編制時選的是鐵戟死士） | 已修 | d7117038d（r52）fix(sortie): the suggested lineup never picks a card that cannot be used（殼卡不推薦、編制頁換掉殼卡）；e7b5378d3（r54）替補取自持有卡；8c860d1a9（r56）進編制頁移出未持有卡。遮罩太黑的留言建議未做，見新1。 |
| 29 | 5462 | 3 | 標題「年終守城・初」與季節不符（現在是秋天） | 要美術或要裁 | 535ec419d assets/resources/data/encounters.json:278 仍是「年終守城・初」（中、終同）；命名需總PM 裁，未改。 |
| 29 | 5462 | 4 | 敗北結算只列戰功，沒寫被掠走多少糧、城守不守得住、敵軍退不退 | 疑似 | 看：敗北結算／橫屏 1280×720／有寫糧草損失、城守與否、敵退與否。SiegeText.ts 有「被掠走」字樣（F-conquest siege-text-chaos-r32 在 r55 樹內）；敗北結算頁 r51..r56 無提交。 |
| 29 | 5462 | 5 | 「返回首頁」實際是回大廳，字容易誤會成回標題 | 還沒人做 | 「返回首頁」字串在 r51..r56 無增刪；BattleUIBridge.ts 的 r54 提交（c66396b94、e90b66a79）改的是勝利頁，未改此字。 |
| 29 | 5462 | 新1 | 鐵戟死士的遮罩太黑，卡名與「效果待補」都看不到，玩家不知道為何不能用 | 還沒人做 | 留言新增 2026-12-29T12:23:43Z：建議調淡到看得到卡名與原因。TigerTallyComposite.ts 與 DisabledMask 在 r51..r56 無提交；cloud/D-quality 0806b360d r57-battle-grey-drag-wip.patch 同檔但為未完成 WIP，未進。 |
| 29 | 5462 | 新2 | 鐵戟死士的卡面效果其實已接進戰鬥，能否開放上場待總PM 決定 | 要美術或要裁 | 留言新增 2026-12-29T12:23:43Z（同 5448 第 2 點）：裁決事項，非程式缺口。 |
| 30 | 5463 | 1 | 列表直接寫出每個人的運氣數值，運氣在詳情是「未知」 | 已修 | 7fee89ef8（r55）fix(roster): hidden luck is not listed or sortable（GeneralListComposite.ts：未揭曉不輸出 Luk 值；橫屏運氣欄頭無人揭曉時隱藏、不可排序）。實機未驗。 |
| 30 | 5463 | 2 | 「運」字飄在卡片外面的空白處，像漏出來的字 | 疑似 | 看：名冊／橫屏 1280×720／卡片右側空白處沒有孤立「運」字。7fee89ef8 清空未揭曉列的 Luk 標籤並隱藏欄頭；飄字來源未實測。 |
| 30 | 5463 | 3 | 卡片只佔左邊約八成寬，右邊空一條；排序按鈕也沒撐滿 | 疑似 | 看：名冊／橫屏 1280×720／卡片與排序列撐滿寬。C-resource roster-chip-layout-1231z.patch 在 r55 樹內（GeneralRosterLayoutBounds 測試），是否已進未核、寬度未實測。 |
| 30 | 5463 | 4 | 「武將列表」標題沒置中也沒靠左，與下面卡片對不齊 | 疑似 | 看：名冊直屏 390×844／標題與卡片左緣或中線對齊。general-list-main.portrait.json 只 7d53cb21a（r54）動欄頭位置。 |
| 30 | 5463 | 5 | 返回鍵很小，「返回」兩字幾乎看不清 | 還沒人做 | 7d53cb21a（r54）只改返回鈕與欄頭位置（top 16→138），返回鈕尺寸與字級未見改動。 |
| 31 | 5464 | 1 | 右下「求籤令 ×0」字被「提親機率」綠鈕蓋住一半 | 已修 | 8ae497b5b（r56）fix: 求籤令重排（bonding-setup-main.json：求籤令標籤改 right 408、寬 130，提親機率行 bottom 6→60；skin 同檔）；diff 已確認。實機未驗。 |
| 31 | 5464 | 2 | 大廳綠色「找人」鈕浮在視窗外，視窗開著也沒收起，還蓋住「出去逛逛」 | 疑似 | 看：大廳／橫屏 1280×720／視窗開著時找人鈕收起，不蓋出去逛逛。a04de543b（r54）只處理大街找人鈕層級（LifeVenueCardLayout findLayerTarget）；大廳未見提交。 |
| 31 | 5464 | 3 | 沒有對象時中間一大片全白，只有一行字和一顆鈕 | 疑似 | 看：求籤頁（提親）／橫屏 1280×720／空狀態留白合理。「沒有對象」字樣在 KaimengFlowController 等處；8ae497b5b 只動底列。 |
| 31 | 5464 | 4 | 白底、綠鈕、藍色關閉，和大廳玉石風格完全不同 | 要美術或要裁 | 風格問題。 |
| 31 | 5464 | 5 | 「路線：不限」「提親密考」等不能按的鈕字太淡，也沒說為何不能按 | 還沒人做 | 8ae497b5b 只動求籤令與底列位置，未動字色；r51..r56 無停用鈕說明提交。 |
| 32 | 5465 | 1 | 針灸找穴整頁像沒做完 | 還沒人做 | AcupuncturePlay.ts、LifeVenueSpotLayout.ts 在 r51..r56 無提交（commits.tsv 無）。 |
| 32 | 5465 | 2 | 「這裡能做什麼」按鈕很大、字極小，也沒有關閉鈕 | 已修 | 471f910c5（r56）fix(street): larger text and a close button in the shop action popup（LifeProtoScene.ts：項目字放大到至少 18 css px、加右上關閉鈕 life.venue_spot.close；LifeVenueSpotPopup 測試）。實機未驗。 |
| 32 | 5465 | 3 | 日期被「已找到 0/3」條蓋住 | 已修 | 83c4defb1（r56）fix(street): the find-people bar no longer covers the date（LifeStreetFigure.ts：任務條頂緣至少在頂欄底緣下）；前置 bc56bc726（r55）先避店名牌。實機未驗。 |
| 32 | 5465 | 4 | 武將站在一起時頭像與名字互相蓋住 | 已修 | 0d08f5816（r56）fix(street): people on the street no longer cover each other（LifeStreetMotion.ts portraitHeadField：直拿大頭身改用頭寬計算，兩排都算擠）。實機未驗。 |
| 32 | 5465 | 5 | 打工條件沒到，按下去只說「店裡暫時沒人」 | 已修 | fa8a0a330（r56）fix(street): the work button says what is missing（LifeWorkButtonPlan.ts 改用 need_hand 文案「要先派一位家臣進店」，無自家家臣時打工鈕灰階）。實機未驗。 |
| 32 | 5465 | 6 | 布莊兩張縮圖一模一樣 | 還沒人做 | 查 LifeShopGamePanel.ts、LifeShopGameLogic.ts：r51..r56 無提交。 |
| 33 | 5466 | 1 | 商店整頁近全黑 | 疑似 | 看：街上商店（店內）／橫屏 1280×720／店內背景可辨、不是近全黑。49ab5a986（r55）只加店內人物面板底板；整頁黑的來源未定。 |
| 33 | 5466 | 2 | 手機橫屏的「詳情」字太小，讀不到 | 已修 | 178369590（r56）fix: 召喚詳情橫屏字級（GachaListModalSize.ts、GachaDevOverlay.ts；GachaInfoLandscapeFont 測試）。實機未驗。 |
| 33 | 5466 | 3 | 召喚頁多處字超出框 | 已修 | 1cda1fdcc（r56）fix(gacha): pity, balance and price texts stay inside their frames（GachaFrameFit.ts、GachaTextFit.ts；GachaTextInFrame 測試）。實機未驗。 |
| 33 | 5466 | 4 | 傭兵面板透出底下的字，還蓋住人物 | 已修 | ac9aa5ad6（r56）fix: 傭兵面板不透底（GachaScreenExtras.ts 改 1 行；GachaMercenaryPanelOpaque 測試）。「蓋住人物」部分未另核。實機未驗。 |
| 34 | 5467 | 1 | 推薦進來的卡，在選卡視窗找不到 | 已修 | 8e90b52a0（r56）fix(sortie): recommend only cards and generals the player owns（推薦只取玩家池，SortieRecommendOwnedPool 測試）＋8c860d1a9（r56）fix: 進編制頁自動移出未持有的卡（SortieUnownedDeck 測試）。留言 2026-12-29T13:16:44Z 把後者寫成製作中，但該提交晚於留言，以 diff 為準。實機未驗。 |
| 34 | 5467 | 2 | 敵將欄下方一行字被蓋住 | 疑似 | 看：編制頁敵將欄／橫屏 1280×720／敵將欄下方字完整。同 20.1；E-proto sortie-weather-label-1228b.patch 是否已進未核。 |
| 34 | 5467 | 3 | 後勤官的奧義與戰法字太小 | 還沒人做 | 查 character-ds3-tactics-content.json、ultimate-select-popup-content.schema.json：r51..r56 無提交。 |
| 34 | 5467 | 4 | 開戰載入畫面整片灰 | 疑似 | 看：開戰載入畫面／橫屏 1280×720／載入畫面有內容、非整片灰。未找到對應提交；sortie-load-fail-1228a 補丁與載入無直接關係。 |
| 35 | 5468 | 1 | 店裡「信箱」壓在「返回」鈕上，只剩箭頭 | 已修 | a04de543b（r54）fix(street): the back button always works（LifeVenueCardLayout.ts venueEnvelopeClearOfBack：店內信封落在返回鈕正下方）。實機未驗。 |
| 35 | 5468 | 2 | 店裡人物下半身是深灰色方塊，也沒有名字 | 已備補丁未進 | cloud/F-conquest badfeb1fb docs/reports/ui-audit-street/patches/f2-35-3-nametag.patch（店內人物名牌、標示要找的人；改 LifeVenueSlots.ts、LifeStreetBigHead.ts、LifeVenueFigureLayer.ts）。只涵蓋「沒有名字」；深灰方塊未涵蓋。補丁標題註「audit 35 item 3」與本表點次不同，需 T 確認對應。 |
| 35 | 5468 | 3 | 路上遇到車夫：內容擠在右邊，左半邊整片空白 | 製作中 | T 說車夫置中製作中。street-encounters.json 有車夫資料；UI 版面 r51..r56 無提交（commits.tsv 無）。 |
| 35 | 5468 | 4 | 木工小遊戲沒說要用拖的 | 疑似 | 看：木工小遊戲（大街）／橫屏 1280×720／開場有「拖」的提示字。木工小遊戲 UI 程式未找到，需看畫面。 |
| 35 | 5468 | 5 | 任務「已找到 0/3」，照「找人」去店裡找到了也不會動 | 還沒人做 | 查 StreetFirstVisit.ts：r51..r56 無提交；StreetFirstVisitHud.ts 只 bc56bc726（r55）改位置。 |
| 36 | 5469 | 1 | 城區地圖仍是色塊示意圖 | 要美術或要裁 | 留言 2026-12-29T13:29:15Z（公開第 65 版橫屏）：只有市井區是正式插畫，其餘 6 區（文教廟宇、住宅區、官署區、軍營、郊外、深山秘境）是色塊草圖；需 6 張城區底圖美術。建議完成前先隱藏草圖、改列地點清單。 |
| 36 | 5469 | 2 | 「這一季的正事」要的「免費練習」找不到 | 已備補丁未進 | cloud/C-resource e5e9e1cec docs/patches/r57-first-year-free-practice.patch（任務改寫為鐵匠鋪）＋ cf7aa903b docs/patches/r57-shop-free-practice-button.patch（店內「這裡能做什麼」加免費練習鈕）。留言 2026-12-29T13:20:00Z 讀碼查得原因（未實機）：免費練習鈕只在大街點招牌才出現，與同留言同方向。新鍵待總PM 過目；未驗實機。 |
| 36 | 5469 | 3 | 地圖和店裡的名字不一樣 | 已備補丁未進 | cloud/C-resource 0affc0225 docs/patches/r57-citymap-all.patch（城市地圖景點名＝進店標題 shopTitleOf；分區名走翻譯鍵；取代 2750493a7 那張）。mil_range、mil_arena 兩個既有值待 PROG 改值（c8ef94c94 docs/patches/r57-PROG-city-map-names.patch）。未驗實機、直橫屏。 |
| 36 | 5469 | 4 | 事件對白直接露出武將代號 | 已備補丁未進 | cloud/C-resource 044ffebfb docs/patches/r57-dialogue-name-locale.patch（對白名走 battleGeneralDisplayName，缺鍵退「未知」不露 id）；前版 59525375a docs/patches/r56-dialogue-no-id-leak.patch。留言 13:20:00Z 查得 ServiceLoader.ts:333 只查玩家名冊，同此補丁方向。13 位武將英文鍵未補（翻譯檔範圍）。 |
| 36 | 5469 | 5 | 大街橫屏的疊字 | 疑似 | 看：大街／橫屏 1280×720／疊字消失。a04de543b（r54）動橫屏頂右版面；疊字未實測。 |
| 36 | 5469 | 6 | 外交頁：提示框蓋住「外交」分頁鈕 | 疑似 | 看：外交頁／橫屏 1280×720／分頁鈕可點、提示框不蓋。E-proto r16-dc-56-map-buttons.patch（DiplomacyPage.ts）是否已進未核。 |
| 36 | 5469 | 新1 | 鐵匠鋪招牌小卡為深青平面底加粉紅、綠色方鈕，與大街不同套 | 要美術或要裁 | 留言新增 2026-12-29T13:29:15Z（截圖 docs/reports/first-year/img/L-check-smith.svg）：招牌小卡只有前往／關閉／返回，店內只有鍛造與派人打工。美術風格問題。 |
| 37 | 5470 | 1 | 第 1 年秋黃巾後，「前往」「推進一季」點不動（第 4／9 步） | 製作中 | issue 5470 內文（2026-12-29T13:44:48Z 建立，留言 0 則）：「雲端正在查 cloud/v66-r56 是否也有，並製作補丁：錦囊視窗固定在最上層；大廳若因看不見的視窗擋住按鈕，就把那個視窗重新顯示出來。」補丁未在 repo 或 pending.tsv。 |
| 37 | 5470 | 2 | 重開遊戲、等約 110 秒後仍點不動；底列任務、出征可以按 | 製作中 | 同 37.1（issue 內文症狀；內文寫「製作補丁」）。「是否每次都發生」與直屏是否也有，內文標為未確認。 |
| 37 | 5470 | 3 | 錦囊視窗 UiPopup:ami_bag 開著，但畫在大廳後面 | 疑似 | 看：重開存檔後大廳／橫屏 1280×720／收下「城郊守住了」後，錦囊視窗在大廳之上、看得見。issue 內文標為可疑、未證實；AmiLetterBag.ts 存在，未追到開啟與層級程式。 |
| 37 | 5470 | 4 | 「推進一季」上方蓋著全螢幕的 Year1GoalsRoot | 疑似 | 看：大廳「推進一季」／橫屏 1280×720／推進一季可點、Year1GoalsRoot 不擋點擊。year1-goals-main.json:14 有 Year1GoalsRoot 節點；Year1GoalsPanel.ts 存在；是否全螢幕擋點未核。 |
| 37 | 5470 | 5 | 點「前往」時紀錄出現 ui.lobby.hint.window_open，此鍵缺翻譯 | 還沒人做 | 535ec419d 全樹 git grep 無「lobby.hint.window_open」字串（zh-TW、en 皆無），缺鍵屬實；補鍵未見提交。 |
| 38 | 5471 | 1 | 換季提醒是深灰小黑框、灰藍平面鈕，字小，與大廳玉石風不同 | 要美術或要裁 | 風格問題。共用確認框（issue 指 LobbyScene.ts:10305 起呼叫 showConfirmModal）；換季標題字串在 LobbyScene.ts:10319–10320。535ec419d 無確認框樣式提交。 |
| 38 | 5471 | 2 | 戰前偵查沒情報時整段只剩兩次「尚未偵查…」，「建議對策槽」「本關未指定推薦對策」看不懂 | 還沒人做 | ScoutPanelController.ts:86–92 與 zh-TW.json:2425–2430 有這些字串；r46–r56 無 ScoutPanel 相關提交。 |
| 38 | 5471 | 3 | 戰前偵查敵首寫成「張寧・【張寧】」，名字重複 | 疑似 | 看：戰前偵查敵首欄／直屏 390×844／敵首名字只出現一次。組名程式未追到。 |
| 38 | 5471 | 4 | 紅字「敵軍兵力約是我方 2.0 倍，仍可出征」沒說該不該補兵 | 還沒人做 | zh-TW.json:15597 scout.troopsShort 只寫「仍可出征」，無補兵建議；未見提交。 |
| 38 | 5471 | 5 | 結算「三顆星怎麼拿」一段左右頂到螢幕邊 | 疑似 | 看：戰鬥結算／直屏 390×844／該段文字左右留邊。BattleResultLayout.ts:341 有此區塊；邊距未核。 |
| 38 | 5471 | 6 | 結算戰利品只有文字方塊，沒有圖示 | 要美術或要裁 | 缺圖示屬美術；戰利品區 r46–r56 無提交。 |
| 38 | 5471 | 7 | 編制頁寫「出征軍勢上限 3000・城市兵源 3000」，進場後左上「兵 5000」，新手第一仗補兵沒說明 | 還沒人做 | zh-TW.json:2034 sortie.summary 仍是原字串；535ec419d 無「新手支援」字樣，說明句未見提交。 |
| 38 | 5471 | 8 | 編制頁後勤官奧義、戰法字太小，擠成一行（同審核 34 第 3 點） | 還沒人做 | 同 34.3。查 character-ds3-tactics-content.json、ultimate-select-popup-content.schema.json：r51..r56 無提交。 |
| 38 | 5471 | 9 | 編制頁敵將列下方一行字被面板蓋住，只露上緣（同審核 34 第 2 點） | 疑似 | 看：編制頁敵將欄下方／直屏 390×844／下方字整行可見。同 20.1；E-proto sortie-weather-label-1228b.patch 是否已進未核。 |
| 39 | 5472 | 1 | 木工小遊戲開場沒說怎麼操作（抓哪裡、拖到哪），倒數已在跑 | 疑似 | 看：大街車夫請幫忙→木工開場／直屏 390×844／開場先有「怎麼玩」、倒數不先跑。同 35.4；開場字串 life.play.carpentry.line.start（LIFEPLAY.zh-TW.json:430）只寫「墨線彈好了」。 |
| 39 | 5472 | 2 | 木工視窗是舊深藍底，「關閉」字沒置中 | 疑似 | 看：木工視窗底部「關閉」鈕／直屏 390×844／「關閉」字置中；深藍底是否改玉石風需美術定。木工視窗程式未追。 |
| 39 | 5472 | 3 | 打鐵說明只有「照畫面提示點按或拖曳」，連敲 8 次失敗，看不出何時是橘紅 | 還沒人做 | 通用句 life.howto.op（zh-TW.json:8017）在 535ec419d；打鐵專屬提示與「可敲瞬間發亮」未見提交。 |
| 39 | 5472 | 4 | 換季時天下大地圖正中央蓋紅「勝利」章，下寫「董卓圍城：安定」，玩家誤以為贏 | 疑似 | 看：大地圖換季時中央紅章／直屏 390×844／章字不是「勝利」，或寫明是誰贏。535ec419d 未搜到「董卓圍城」字串；蓋章程式未追到。 |
| 39 | 5472 | 5 | 諫言卡【預修水利】上方人像是土黃空白方框，整張卡為舊土黃風格 | 要美術或要裁 | 缺頭像與風格屬美術。535ec419d 未搜到「諫言」字串，卡片程式未追。 |
| 39 | 5472 | 6 | 車夫頁左半邊空白，人像沒出來，按鈕字頂邊 | 製作中 | issue 內文「雲端已在處理置中與版面」；同 35.3。UI 版面 r46–r56 無提交。 |
| 39 | 5472 | 7 | 從店返回後蔡琰與趙雲自動吵架，「好感 -2」疊在頭像上，玩家不能勸架 | 疑似 | 看：從店返回大街後等待／直屏 390×844／吵架不自動開始、好感字不疊頭像。535ec419d zh-TW.json:8647 有 life.event.quarrel 字串；自動觸發程式未追。 |
| 39 | 5472 | 8 | 「找人」清單每次左右位置會換，點錯會直接關清單 | 疑似 | 看：大街「找人」清單開兩次／直屏 390×844／同一人位置固定，點錯不關清單。清單排序程式未追。 |
| 39 | 5472 | 9 | 鐵匠鋪人物沒名牌（issue「已在 v66-r57 處理」段） | 已備補丁未進 | cloud/F-conquest badfeb1fb docs/reports/ui-audit-street/patches/f2-35-3-nametag.patch（店內人物名牌；pending.tsv 列；未進 r56）。同 35.2。 |
| 39 | 5472 | 10 | 免費練習的說明寫「到鐵匠鋪」（issue「已在 v66-r57 處理」段） | 已備補丁未進 | cloud/C-resource e5e9e1cec docs/patches/r57-first-year-free-practice.patch（pending.tsv 列；未進 r56；改 FirstYearGoals.ts）。535ec419d 的 FirstYearGoals.ts:92、98 無「到鐵匠鋪」字樣。 |

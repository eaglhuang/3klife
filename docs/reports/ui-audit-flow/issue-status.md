# 畫面審核 1～43 issue 逐點狀態

資料底版：cloud/v66-r56（535ec419d）；r60（4285f195cd）補審核 40～43。已讀 issue 留言、r46～r56 提交、尚未進 r56 的 r57 候選補丁；審核 38、39（issue 5471、5472）內文已讀，留言 0 則。

## 計數（共 192 列、43 張；含留言新增的點，腳本統計）

| 狀態 | 列數 |
|---|---|
| 疑似 | 76 |
| 還沒人做 | 39 |
| 要美術或要裁 | 30 |
| 已修 | 22 |
| 已備補丁未進 | 8 |
| 製作中 | 7 |
| 已修（r54 a04de543b fix(street): the back button always works and closes the open window first） | 3 |
| 已修（r56 b980b1b23 fix(lobby): the street button leaves room for the more button in landscape） | 1 |
| 已修（留言＋r56 bf610c91c test(lobby): the honor wall says the hall is getting ready when opened early） | 1 |
| 已修（r54 796b73677 fix(nurture): only one speech bubble shows at a time） | 1 |
| 已修（r54 7d53cb21a fix(roster): the back button no longer covers the list header） | 1 |
| 已修（r56 83c4defb1 fix(street): the find-people bar no longer covers the date） | 1 |
| 已備補丁未進（cloud/E-proto docs/patches/r56-tally-passive-unblock.patch，184927d0e） | 1 |
| 已修（r52 d7117038d fix(sortie): the suggested lineup never picks a card that cannot be used） | 1 |

## 讀表前先看

- 只讀程式、提交與留言，沒有開畫面實看；「已修」實機效果未驗。
- 逐點表審核 1～39 底版是 r56（40～43 是 r60）；和上面 r60 逐張盤點不一致時，以逐張盤點為準。
- 「疑似」不可當已修。證據欄「看：…」寫要看的畫面、尺寸或直橫屏、看什麼算好，下個測試包照表核對。
- 「已備補丁未進」的補丁未進 r56，進版前仍算沒修到玩家手上。

## r60（4285f195cd）逐張盤點 5431～5476

底版 4285f195cd（repo /home/user/3klife，只用 git show／git grep 4285f195cd）。一張一列，狀態只用已修／部分修／未修／進行中。進行中：5469 泡泡、5468 第②點桌子（F2）；5442 不可賣提示（D2）。

| issue｜標題短 | 狀態 | 證據 | 剩下什麼 | 誰改 | 最小修法 | 檔數 |
|---|---|---|---|---|---|---|
| 5431｜大廳右下出去逛逛蓋☰、字偏右、教學提示壓推進一季 | 部分修 | pt1 已修：b980b1b23(r56) HallLandscapeChrome.ts hallStreetRightInset 不分門檻讓出☰寬（需 1280×720 橫屏看畫面確認）；pt2 文字偏右：同鈕，未核（看 1280×720 橫屏）；pt3 教學提示壓字：無提交，FirstYearOnboardingCard.ts:18 未動 | pt3 提示移到按鈕上方或左側；pt2 文字置中；1280×720 確認☰可點 | 雲端可修 | pt3 調 LobbyEntryLayout.ts 位置數值把提示移上方；pt2 鈕內文字 align 置中 | 2 |
| 5432｜許願祭壇黑底紅格、子選單未收、補貼拆行、空位 | 未修 | r46–r60 無許願頁或大廳子選單提交；wish-altar-main.json 未動 | pt1 風格重做；pt2 開祭壇時收子選單；pt3 補貼「黃金」換行；pt4 空位去留 | UIUX（pt3 雲端可修：wish-altar-main.json:12） | pt3 補貼改固定兩行「今日已補」「地窖保底」；pt2 開頁前收子選單 | 3 |
| 5433｜歷年榮譽牆黑底、狀態重複、前三名只有「-」 | 部分修 | 留1 早點沒反應已修：bf610c91c 測試鎖住 LobbyScene.openHonorWall 經 LobbyRecordsPanels 走「大廳還在準備」；pt2 重複未改：HonorWallCollectionController.ts detailHeader 與 yearCard0Label 同用 current_year_preview；pt3 未改：topThreeBody 無資料回 '-'；pt1 風格未動（看 390×844 直屏） | pt2 狀態列只留一處；pt3 空狀態說明句；pt1 版面重做 | 雲端可修（pt2、pt3）；pt1 UIUX | pt2 detailHeader 或 yearCard0Label 其一改空；pt3 無資料時回說明句 | 2 |
| 5434｜大廳武將子選單擠行、未開放鈕三行字、紅點被蓋 | 未修 | 留言 12:10 UTC 於 v65 實測 1280×720 仍換行、季報信箱壓道場總覽；r46–r60 無子選單提交（b980b1b23 只動逛逛鈕）；LobbyCityHubController.ts 未動；季報信箱在 LobbyOverlayRules.ts（非 LobbyScene.ts） | pt1 超 5 顆排兩列；pt2 未開放鈕留名稱加鎖；pt3 紅點層級；信箱位置 | 雲端可修 | 超過 5 顆分兩列（LobbyCityHubController.ts:42 排版）；未開放鈕只留名稱加🔒 | 2 |
| 5435｜培育院氣泡疊、底列蓋氣泡、頂黑、底列不同 | 部分修 | pt1 已修：796b73677(r54) NurtureHubModel.ts 段上有狀態條時不帶 NPC 氣泡（留言 11:51 UTC 360×800 確認已修）；pt2 先祖氣泡被底列蓋：796b73677 只改顯示條件，未改位置（看 390×844 培育院）；pt3 頂黑、pt4 底列不同：無培育院版面提交；留言補充「700」被選單鈕蓋：未修 | pt2 氣泡避開底列；pt3 頂端背景補滿；pt4 底列與大廳共用；資源列 700 被蓋 | 學府組 | 氣泡位置上移避開底列高度（NurtureHubModel.ts:112 附近）；頂端背景補滿 | 3 |
| 5436｜春末相遇畫風、頭像列空白、頭像不齊 | 未修 | r46–r60 無 YouthMeet／FirstYearMeetPage 提交；F-conquest first-year-popup-queue-1228b.patch 不在 repo | pt1 風格（UIUX）；pt2 頭像與按鈕間對白框（看 390×844）；pt3 六張頭像大小與位置 | UIUX | 六張頭像統一 cell 大小與基線（版面 json）；對白框填空白 | 2 |
| 5437｜結緣配置白底青綠鈕、按鈕散落、停用字淡 | 部分修 | 8ae497b5b(r56) 只調求籤令一列（bottom 6→60、label 寬 180→130、right 220→408）；其餘鈕未動；停用字色未動（看 390×844 結緣配置） | pt1 整頁風格；pt2 其餘鈕對齊；pt3 停用字色 | UIUX | 停用鈕字色改對比色（bonding-setup-main 版面 json）；其餘鈕依同一 row 規格對齊 | 2 |
| 5438｜武將列表返回蓋排序鈕、風格、少項留白 | 部分修 | pt1 已修：7d53cb21a(r54) general-list-main.portrait.json 欄頭 top 16→138、GeneralListLayout.ts 直屏 header 改 138；測試 GeneralListBackSortOverlap.test.ts；pt2 風格未改（UIUX）；pt3 少項留白無提交（看 390×844 武將 3～5 位） | pt2 風格；pt3 少項版面（看 390×844） | UIUX（pt3 雲端可修） | 少項時列表區域收縮或置頂（GeneralListLayout.ts） | 2 |
| 5439｜極限任務榜消失跳天下征鋒小視窗、羊皮風、字小 | 未修 | r46–r60 無極限任務／任務榜提交；「天下征鋒」只見 extreme-task-main.json、hall-board-main.json；GameSession.ts 無跳轉改動 | pt1 關閉任務榜的跳轉來源未查；pt2 風格（UIUX）；pt3 字級與深字對比（看 390×844） | pt1 雲端可修（先查跳轉呼叫點）；pt2 UIUX | 關極限後保留任務榜不跳小視窗（找出 close 呼叫點後改） | 2 |
| 5440｜戰報黑框暗紅鈕、字極小、無紀錄時翻頁鈕 | 未修 | battle-review-main.json、JournalTexts、OfflineBattleSnapshot 在 r46–r60 無提交 | pt1 風格（UIUX）；pt2 字級（看 390×844 戰報頁）；pt3 0 筆仍顯示翻頁鈕 | UIUX（pt3 雲端可修） | 0 筆時隱藏翻頁鈕（battle-review-main.json「上一頁」節點） | 2 |
| 5441｜風雲榜標題壓頂列、深藍風格、無內容整頁空白 | 未修 | r46–r60 無風雲榜、三國日報提交；DailyReading.ts 仍用 ui.daily.none | pt1 標題與關閉鈕位置（看 1280×720 橫屏）；pt2 風格（UIUX）；pt3 無名次／無新消息的空狀態設計（UIUX 決定內容） | pt1 雲端可修；pt2、pt3 UIUX | pt1 面板頂距避開頂列高度（橫屏版面 json）；pt3 空狀態補一句說明 | 2 |
| 5442｜雜貨鋪收購與掛單看板像測試畫面、字未置中、找人浮上、視窗蓋標題 | 進行中 | pt3 找人浮上已修：a04de543b(r54) LifeProtoScene.ts placeFindLayer 與 FIND_BUTTON_SHOW_PAGES 含 GroceryShopPanel、LifeListingBoard；留1 返回沒反應已修：a04de543b closeTopPage 先關最上層；pt1 風格、pt2 鈕字置中、pt4 視窗蓋大街標題：無提交（看 1280×720 橫屏）；「不可賣提示」由 D2 製作中 | （D2） pt1 風格（UIUX）；pt2 鈕字置中；pt4 標題露出；「不可賣提示」D2 完成後驗收 | D2（進行中）；pt2、pt4 雲端可修 | pt2 鈕字 align 置中（GroceryShopPanel 鈕 json）；pt4 視窗頂距避開大街標題 | 3 |
| 5443｜茶館直屏字小、藍綠底留白、粉紅綠鈕不成套 | 未修 | r46–r60 無茶館版面提交；pt3 配色屬美術 | pt1 字級（看 390×844 茶館）；pt2 版面比例與留白（看 390×844）；pt3 配色與按鈕大小（UIUX／美術） | pt1、pt2 雲端可修；pt3 UIUX | pt1 說明與鈕字級提到可讀下限；pt2 版面高度縮減留白（茶館 ui-spec json） | 2 |
| 5444｜客棧室內信箱蓋返回、小狗浮空、空店白橫幅 | 部分修 | pt1 已修：a04de543b(r54) LifeVenueCardLayout.ts:188 venueEnvelopeClearOfBack 讓信封避開返回鈕（實機未驗，看 390×844 直屏客棧室內）；pt2 小狗浮空：無提交，StreetCrowdPlacement 與 LifeBubblePlace 在 r46–r60 未動（看 390×844、1280×720 店內二樓窗邊）；pt3 白橫幅：LifeProtoScene.ts:5208 仍 showHint(life.shop.empty_hint)，文字與版面未改 | pt2 小狗腳落地；pt3 空店提示改小條或移到底部 | 雲端可修 | pt3 空店提示改用不跨中央的小條（LifeProtoScene.ts:5208 showHint 參數）；pt2 狗的落點檔 StreetCrowdPlacement.ts 補店內二樓條件 | 3 |
| 5445｜大街平板路人泡泡超大、找人條蓋日期、信箱變大方塊 | 部分修 | pt2 已修：83c4defb1(r56) LifeStreetFigure.ts 任務條頂緣至少在頂欄底緣下；測試 LifeStreetChipBelowTopBar.test.ts；pt1 泡泡蓋店招：3d65ab073(r56) AvatarTalk.ts 避讓上限，泡泡寬未縮（看 390×844 大街路人泡泡與店招）；pt3 平板信箱大方塊：無提交（看 820×1180 大街信箱） | pt1 泡泡寬縮或避讓店招；pt3 平板信箱尺寸與字級 | 雲端可修（pt1、pt3） | pt3 信箱尺寸用直屏同一縮放係數（大街信箱版面 json）；pt1 AvatarTalk.ts 寬上限加 cap | 3 |
| 5446｜客棧排房間小遊戲咖啡色塊、規則字小、無客人插圖 | 部分修 | pt2 部分修：471f910c5(r56) LifeProtoScene.ts 店內動作彈窗字放大到 18css 並加關閉鈕（測試 LifeVenueSpotPopup.test.ts；看 390×844 或平板客棧規則說明字級）；pt1 風格與 pt3 插圖：無提交（美術） | pt1 風格（UIUX）；pt3 客人與房間圖（美術）；pt2 字級實機確認 | pt2 雲端可修；pt1、pt3 UIUX／美術 | pt2 規則說明字級另加到 18css 下限（LifeProtoScene.ts 店內說明段） | 1 |
| 5447｜祠堂整頁白底青綠粉紅鈕、停用字淡、找人浮在祠堂上、中間空白 | 未修 | clan-shrine-main.json 與 r46–r60 無祠堂提交；pt3：a04de543b(r54) placeFindLayer 只對 LifeFindButtonPages.ts:28 清單內頁生效，祠堂頁不在清單內（看 390×844 培育→祠堂開啟時找人鈕） | pt1 風格、pt4 留白與祠堂感（UIUX／美術）；pt2 停用字色；pt3 找人鈕蓋祠堂 | pt2、pt3 雲端可修；pt1、pt4 UIUX | pt3 在 LifeFindButtonPages.ts:28 加祠堂頁名（需先確認頁名字串）；pt2 停用字色（clan-shrine-main.json） | 2 |
| 5448｜第一場教學戰鐵戟死士灰掉不能出陣、效果待補、推薦選灰卡 | 部分修 | pt1 已修：93f0045b6 TallyPendingEffect.ts:14-27 有被動的虎符放行（TallyPassive.ts:154 tiger-tally-e-lai-fu 有被動）；6f1578c83 TigerTallyComposite.ts:930 灰卡不發拖曳、改開說明（測試 BattleGreyCardDrag.test.ts）；pt3 已修：d7117038d 推薦排除不能用的卡（測試 SortieTallyPending.test.ts）；pt2 效果待補未改：TallyCardStyle.ts:114、zh-TW.json:2520 仍在，南蠻三張仍擋（看 1280×720 教學戰編制頁） | pt2 效果待補字的去向與南蠻三張規格（UIUX 與使用者裁定） | pt2 UIUX（主翻譯檔由總PM） | pt2 TallyCardStyle.ts:114 文字改玩家看得懂的說明；不改規則 | 2 |
| 5449｜戰場橫屏兵卡字壓框、四卡同圖、頂列空鈕、守住字跑框外 | 未修 | TallyCardPainter.ts、battle-log-main.json、BattleController.ts、battle.hud.hold_win（zh-TW.json:10469 未改）在 r46–r60 無提交；tally-list-shared-art-1231r 未核 | pt1 字壓框、pt2 同圖、pt3 空白鈕用途、pt4 守住字框外（看 1280×720 戰場橫屏） | pt1、pt4 雲端可修（版面）；pt2 美術；pt3 UIUX 查用途 | pt4 hold_win 字串改短或字級縮（主翻譯檔由總PM）；pt1 兵卡字位上移（TallyCardPainter 版面數值） | 3 |
| 5450｜出征編制天氣說明被切、敵將黑影、教學戰一鍵最佳只出提示 | 未修 | pt1 無提交（看 1280×720 編制頁敵將欄）；pt2 張寧頭像無提交（美術）；pt3 SortieSetupController.ts:918 仍 t(sortie.best.disabled.tutorial)，d7117038d 只動推薦過濾，未動此分支 | pt1 天氣字整行可見；pt2 敵將頭像（美術）；pt3 教學戰一鍵說明看不懂 | pt1 雲端可修；pt2 美術；pt3 UIUX（文案） | pt1 天氣 label 高度加到整行（編制版面數值）；pt3 改教學戰專用說明句（需主翻譯檔） | 3 |
| 5451｜英文版大廳中英混雜（主鈕、子選單、教學、背包、武將名） | 進行中 | pt1、pt4、pt5 製作中：留言 11:17:38Z 指版面文字只有 text 無 textKey（UILabelText.ts:14-24 不查翻譯）；補鍵補丁（cloud/D-quality a0ee7c3d）未進 repo；pt2 部分修：繁中 year1.first.learn.errand_guild_v3 已換（FirstYearGoals.ts:50、:92；b49bfd489 r57），英文 v3 譯文在 assets 與 i18n-requests 內無（只有 v2）；pt6、pt7、pt8 未修（ItemDef.ts、LordLineService.ts、LifeLocalResidents.ts 無提交）；pt3 開場教學標題英文未找到來源 | 補 textKey 與四語譯文（主翻譯檔由總PM）；pt2 補 v3 英文譯文；pt6、pt7 物品與地名譯名 | UIUX（主翻譯檔由總PM） | 補 textKey 進 UILabelText 查譯路徑或把 473 筆 text 改 textKey（分批）；英文譯文 PROG 申請 v3 鍵 | 8+ |
| 5452｜勝利結算看不出武將成長、功業無說明、戰報蓋主將名 | 部分修 | pt1 已修：e90b66a79(r54) VictoryResultPresenter.ts +68 行，參謀與後勤列入（測試 VictoryResultTrio.test.ts）；pt2 部分：78952177b(r54) GeneralDetailUxText.ts 與藍底頁加「功業 n/max」一行，無說明與進度條（測試 GeneralDetailCareerEpLine.test.ts）；pt3 兵種熟練與等級變化未做（留言 v65 實測）；pt4 軍令狀無圖無用途：ItemDef.ts 未動；pt5 文字條蓋主將名、pt6 按鈕字過長：疑似未修（看 1280×720 戰報結算） | pt2 進度條與說明；pt3 成長數值列（規則設計）；pt4 道具圖與用途；pt5、pt6 版面（看 1280×720） | pt5、pt6 雲端可修；pt2 雲端可修（GeneralDetailUxText 加說明）；pt3、pt4 UIUX／規則組 | pt5 結算文字條上移或縮（ResultPopupComposite.ts 版面）；pt2 功業一行加 tooltip 文字（GeneralDetailUxText.ts） | 4 |
| 5453｜武將詳情新舊兩套、舊頁又暗又小、運氣未知與 80、功業缺 | 部分修 | pt2 已修：09e09a122(r54) CharacterDs3StatsChild.ts buildDs3LukView 未揭曉時列「未知」、條長歸零（測試 CharacterDs3LukHidden.test.ts）；0be316bfa(r55) 藍底統一、dcdbbf66c(r56) 雷達不列未揭曉運氣；pt7 部分：藍底頁有功業行（78952177b），深褐舊頁無功業字（看 1280×720 舊頁）；pt1 兩套並存、pt3 字小暗色（看 1280×720 深褐舊頁）、pt5 名聲「—」未追、pt6 將階疊（看 1280×720 藍底頁）：未修或未核；pt4 送禮蓋切換箭頭：未核；新1 武將日誌鈕點了無反應：未修 | pt1 並存去留（總PM 決定）；pt3 舊頁字級字色；pt5 名聲數字來源；pt6 將階標籤位置；pt7 舊頁功業行；新1 日誌鈕 | pt3、pt5、pt6、pt7 雲端可修（CharacterDs3*）；pt1 總PM 決定；新1 UIUX | pt7 CharacterDs3StatsChild.ts 加功業一列（同 09e09a122 的寫法） | 3 |
| 5454｜天下大地圖橫屏：北邊切掉、豫州米黃、返回貼邊 | 未修 | r57–r60 無大地圖提交（4285f195cd 無 sandtable 變更）；底 r56 表：北邊「還沒人做」 | 北邊幾州被標題列切、返回貼邊、標題列風格、找不到玩家城；豫州米黃是玩家地盤（留言） | 大地圖組 | 開圖時對準玩家城並縮到放得下；返回鈕左移留邊 | 2 |
| 5455｜大廳武將對話框兩種樣式、趙雲頭像消失 | 未修 | AvatarTalk.ts:3 共用選句；r46–r60 無頭像或對話框提交；留言 12:10:15Z 本人複現空白頭像 | 兩入口樣式不一、頭像缺失無重試或佔位；需直橫各實測 | UIUX | 頭像未載入時退回被選武將既有頭像，不留空圈 | 2 |
| 5456｜戰場行動演出時隱藏全部操作 UI | 未修 | r46–r60 無戰場 UI 隱藏提交；git grep 4285f195cd 無對應隱藏函式 | 我軍或敵軍行動時非我方 HUD 全部要藏，恢復操作階段後回復 | UIUX | 行動階段把非 HUD 節點設為不可見，恢復後還原 | 2 |
| 5457｜道場「傳承」頁空框、無頭像無連線 | 未修 | LineageTreePageModel.ts:36、:187 寫死「前輩未知」；r46–r60 無連線或頭像提交 | 空框、無頭像、無連線線、卡片貼邊、三鈕擠 | UIUX | 先放自己武將頭像與未知剪影，卡片留邊 | 2 |
| 5458｜圍城視窗樣式、推薦陣容帶未持有 UR | 部分修 | 8e90b52a0（推薦只取玩家擁有，SortieRecommendOwnedPool 測試）；8c860d1a9（進編制移出未持有卡）皆在 4285f195cd | 第 5 點已修；圍城視窗樣式、敵守兵數與剩餘季數、大廳無警示、編制晴天字被壓 仍未修（看：圍城視窗／橫屏 1280×720） | UIUX | 圍城視窗改玉石底、補三項數字 | 3 |
| 5459｜進店畫面：對白蓋進去鈕、面板露店景、店主矛盾 | 部分修 | 3d65ab073（對白避讓按鈕）、49ab5a986（面板底板）、02c5109ed（「沒有熟人」文案）皆在 4285f195cd；第 4 點已撤回；第 6 點要美術 | 看：醫館店內／橫屏 1280×720／對白不蓋「進去」、面板無露出店景；第 5 點店內右上返回鈕（a04de543b 只動大街，店內未見）仍缺 | UIUX | 店內補右上返回鈕，文字統一 | 2 |
| 5460｜大街橫屏：上排店面切掉、任務條蓋布莊、對白疊 | 部分修 | bc56bc726（找人條避店名）、b610e0ac3（打烊字放大）、3e6378155（一次一個對白）皆在 4285f195cd | 看：大街／橫屏 1280×720／上排店面屋頂完整（第 1 點未修）；右側陳伯餅、信箱常駐蓋街景（第 5 點）未見修正 | UIUX | 橫屏鏡頭下移露出上排店面 | 2 |
| 5461｜設定頁開著時橫直切換，保留小版面 | 未修 | UxPage.ts:29 已監聽 SIZE_CHANGED 重繪（讀碼）；r46–r60 無設定頁或 UxPage 提交；實機未驗 | 看：設定頁／1280×720 開著轉 390×844／三欄是否重排填滿 | UIUX | 確認 resize 後 _draw 用新尺寸重排，加切換測試 | 2 |
| 5462｜守城戰：開場五塊黑框、第四張兵卡空白、結算缺糧草 | 部分修 | d7117038d（推薦不選殼卡，第四張空白來源已除）；DefenseGuide.ts:11 文字、BattleScene.ts:791–799 掛載 | 未修：開場五塊黑框疊（第 1 點）、鐵戟死士遮罩太黑看不到卡名（新 1）、「返回首頁」字（第 5 點）、敗北結算未寫糧草損失（第 4 點）；標題「年終守城」是規則文案（要裁） | 雲端可修 | 說明一次只出一塊，戰功清單預設收起 | 3 |
| 5463｜平板武將列表：運氣外洩、卡片偏左、返回小 | 部分修 | 7fee89ef8（未揭曉不列運、不可排序）皆在 4285f195cd；7d53cb21a 只改返回鈕位置 | 第 1 點已修；看：名冊／平板 820×1180／卡片與排序列撐滿、「運」不漏到卡外（第 2、3 點）；返回鈕字級仍小（第 5 點，還沒人做） | 雲端可修 | 卡片與排序列撐滿容器，返回鈕放大 | 2 |
| 5464｜橫屏結緣配置：求籤令被蓋、找人鈕浮、白底綠鈕 | 部分修 | 8ae497b5b（求籤令重排 bonding-setup-main.json） | 第 1 點已修；找人鈕未收起（LobbyScene.ts:4333 一帶，r46–r60 未動）；白底綠鈕要美術或要裁；不能按的鈕字淡（還沒人做） | 本機LobbyScene | 開結緣時收起找人鈕（本機改） | 2 |
| 5465｜平板大街與藥鋪：針灸、按鈕字小、日期被蓋 | 部分修 | 471f910c5（店內動作彈窗字放大＋關閉鈕）、83c4defb1（任務條不蓋日期）、0d08f5816（人物不互蓋）、fa8a0a330（打工條件文案）皆在 4285f195cd | 未修：針灸找穴整頁（第 1 點，還沒人做，要美術）、布莊兩張縮圖一樣（第 6 點，還沒人做）；其餘需看平板 820×1180 確認 | 雲端可修 | 布莊第二張換不同縮圖（需素材則改要美術） | 2 |
| 5466｜橫屏商城：商店黑底、召喚字超框、詳情小、傭兵透字 | 部分修 | 178369590（詳情橫屏字級）、1cda1fdcc（字不超框）、ac9aa5ad6（傭兵不透底）皆在 4285f195cd；實機未驗 | 未修：商店整頁近全黑（第 1 點，疑似，來源未定）；看：商店／橫屏 1280×720／面板與背景可辨 | UIUX | 先找商店黑底來源，補面板底色 | 2 |
| 5467｜平板編制：推薦卡拿不出、敵將字被蓋、後勤字小、載入灰 | 部分修 | 8e90b52a0 與 8c860d1a9 皆在 4285f195cd（推薦只取玩家池；進編制移出未持有卡） | 第 1 點已修；第 2 點（同 5458.4）看：編制頁敵將欄；第 3 點後勤奧義與戰法字太小（還沒人做）；第 4 點載入畫面灰（疑似） | 雲端可修 | 後勤字級與參謀官一致，放不下只顯示奧義 | 2 |
| 5468｜新玩家逛街直屏：信箱壓返回、人物無名牌、車夫偏右 | 部分修 | a04de543b（店內信封避開返回鈕）在 4285f195cd；第 2 點桌子與名牌為 F2 進行中；第 3 點製作中 | 第 2 點進行中（F2）；第 3 點車夫頁版面製作中；第 4 點木工拖曳提示疑似；第 5 點任務「已找到」不因店內找到而動（還沒人做，StreetFirstVisit.ts） | 雲端可修 | 找人在店內找到時也計入任務 | 2 |
| 5469｜新玩家第一年橫屏：草圖城區、免費練習、地圖店名 | 部分修 | 24ba93d53（店內「免費練習」鈕，LifeProtoScene.ts:650、:4999）、b49bfd489（任務文案寫明鐵匠鋪，FirstYearGoals.ts:92、:98）、44a6d024c（地圖店名與店內一致）、260d1b96a／e29d489e1（對白不露代號）皆在 4285f195cd | 未修：城區 6 張草圖（第 1 點，要美術）；泡泡被牌子蓋與疊字（第 5 點）F2 進行中；外交提示蓋分頁（第 6 點，疑似）；看：城市地圖→前往→店內／橫屏 1280×720／免費練習鈕可見 | 雲端可修 | 第 6 點改提示位置；第 1 點先隱藏草圖改列地點清單（需 UI製作組） | 3 |
| 5470｜第 1 年秋黃巾後前往、推進一季點不動（卡關） | 部分修 | 296737771（UiPopup.ts:66–86 hallCovers／raiseAboveHall；:161–163 CHILD_ADDED 與每幀檢查覆蓋 setSiblingIndex 不發事件的情況；tests/UiPopupStaysOnTop.test.ts 17 項） | 看：大廳／橫屏 1280×720／第 1 年秋黃巾後，錦囊在大廳之上，前往與推進一季可按（實機未驗）；ui.lobby.hint.window_open 在 4285f195cd 找不到（第 5 點，還沒人做）；直屏未驗 | 雲端可修 | 已在 UiPopup.ts；提示鍵補上需主翻譯檔，請總PM | 1 |
| 5471｜新玩家第一年直屏：換季框、偵查空白、軍勢 3000 vs 5000 | 未修 | scouting、sortie.summary 仍原字串（zh-TW.json:2034）；535ec419d 與 r46–r60 無提交 | 第 1 點換季框要美術或要裁（共用 showConfirmModal）；第 2 點偵查空段、第 4 點補兵建議、第 7 點軍勢說明還沒人做；第 3 點名字重複疑似 | 雲端可修 | 偵查沒情報時只留一行，兵力對比放最上 | 3 |
| 5472｜新訪客前十分鐘直屏：木工、勝利章、諫言頭像、吵架 | 部分修 | 976e04e8e（木工與打鐵，r57）點一下才計時、開局說明卡（讀碼，未實機）；FirstYearGoals.ts:92 改寫為鐵匠鋪（第 10 點已修） | 未修：打鐵說明泛用（第 2 點）、關閉鈕未置中（第 1 點）、諫言頭像空白（第 5 點，要美術）、吵架自動開始（第 6 點疑似）、找人清單位置會換（第 7 點疑似）；第 9 點名牌 F2 補丁未進；車夫版面製作中；勝利章疑似（第 3 點） | 雲端可修 | 木工說明句寫清從哪抓、放哪、何時敲 | 2 |
| 5473｜學府期中三選一：確認鈕在畫面外（卡死） | 部分修 | 945a16624（AcademyInterruptFit.ts:74–81 只對直式 Stroke 重排）；007a85b08（橫屏五種尺寸測試）皆在 4285f195cd。issue 內註的 c1282c30f 不是此修（該 hash 為生活測試） | 看：學府期中三選一／橫屏 1280×720 新局首次掛載／確認鈕在畫面內（實機未驗）；「回學府繼續」沒寫剩幾回合（還沒人做） | 學府組 | 已修程式，補剩餘回合文字 | 2 |
| 5474｜橫屏出征子選單：季報信箱蓋洪戰、外交・征伐 | 未修 | LobbyScene.ts:6529 _hideMailboxForOpening 只看開場；LobbyScene.ts:3704 子選單 gate 只管「出去逛逛」 | 看：大廳→出征／橫屏 1280×720／信箱收起不蓋洪戰鈕 | 本機LobbyScene | 子選單開著時信箱收起，開關後重整 | 1 |
| 5475｜英文標題與載入：按鈕、說明仍中文 | 部分修 | 07518e6c4、10c33fe3d、bc20389d4 補 textKey 與載入 i18n（4285f195cd）；i18n-requests/PROG-r59-title-i18n.json 與 PROG-r60 申請檔在 4285f195cd；zh-TW／en／ja 主翻譯檔只有 auto.title-screen.title-screen-div-9 | 8 鍵未登記進主翻譯檔（需總PM 登記）；title-screen.json:266「公告」仍寫死；看：英文標題／橫屏 1280×720／按鈕字不超出 | UIUX | 申請檔登記進翻譯總表；公告改 textKey | 2 |
| 5476｜大街「我的作品」「來信」仍深褐 | 未修 | LifePageBase.ts:10–16 深褐色常數為兩頁共用；r57–r60 無提交 | 看：大街→我的作品／橫屏 1280×720／仍深褐底 | 雲端可修 | LifePageBase 色常數換大廳白玉色，先確認共用頁 | 2 |

## 雲端可修前 8 張（依玩家受影響程度）

核實說明：以下每條都已讀 4285f195cd 原始碼（只用 git show／git grep 4285f195cd）。禁改檔（LobbyScene.ts、AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout、RuleVersion.ts、主翻譯檔、守門基準檔）均未列入修改範圍。不改規則與數值，不需新美術。影響：高＝卡任務或流程；中＝玩家常遇到、明顯可見；低＝文字或版面瑕疵。

1. 5468 第 5 點：店內找到目標不計「已找到」（高，新玩家首訪任務會卡）【已核實】
- 檔:行：`assets/scripts/ui/life/cocos/LifeProtoScene.ts:4096`（店內點人走 `onVenueFigureTap`，不走街上的 `onPersonTapped`）；`:5213` 為 `onVenueFigureTap` 本體；`markFound` 目前只在 `:3147`。
- 改哪幾行：`onVenueFigureTap` 開頭加與 `:3140–3160` 同規則的首訪找人分支（searching＋目標＋未找到 → `markFound`、`hud.showLine`、`hud.refresh`、`saveStreetFirstVisit`，完成時走 `onVisitCompleted`）。
- 會先紅的測試：源碼掃描測試，斷言 `onVenueFigureTap` 本體含 `markFound`（目前紅）。草案原寫的「純類別加一案」不會紅，因 `StreetFirstVisit.markFound` 本身已正確，不採。
- 不碰：LobbyScene.ts 與禁改檔。

2. 5444 第 3 點：空店「店裡暫時沒人」白橫幅橫過畫面中央（中）【已核實，檔案比草案更正】
- 檔:行：呼叫端 `assets/scripts/ui/life/cocos/LifeProtoScene.ts:5208`（不改）；實際繪製在 `assets/scripts/ui/life/cocos/LifeVenueFigureLayer.ts:699–712`（`showHint` 把框放在 `rect` 中央、寬到 0.8×rect.w）。
- 改哪幾行：`:709` 的 `placeBox` 改為底部小條（y 靠近下緣），`:700` 寬上限改小。字串 `life.shop.empty_hint` 不變。
- 會先紅的測試：先把框位計算抽成純函式 `hintBoxRect(rect, text)`（`LifeVenueFigureLayer` 依賴 cc，不抽不好測），新測試斷言框在下四分之一、寬 ≤ 0.6×rect.w。函式未抽前即紅。
- 不碰：禁改檔；主翻譯檔。

3. 5471 第 2、4 點：戰前偵查無情報時整段只剩「尚未偵查」（中，新玩家第一年）【已核實】
- 檔:行：`assets/scripts/ui/core/ScoutPanelController.ts:188`（無首領回 `noIntel`）、`:364`、`:367`、`:369`（敵首／機制／風險三欄各填 `noIntel`）、`:218`（`slotGap`／`slotInfo`）、`:90`（`loadoutNone`）。
- 改哪幾行：無情報時三欄只留一行 `noIntel`；隱藏「建議對策槽」「本關未指定推薦對策」；兵力對比放最上（組版位置於實作時確認）。文字用既有 i18n 鍵，不改主翻譯檔。
- 會先紅的測試：`tests` 新增一案，無情報時面板 body 中 `noIntel` 只出現一次，且不含 `slotInfo`、`loadoutNone`（目前紅）。
- 注意：4 點「補兵建議」需新字，屬主翻譯檔，不在本修法內。

4. 5434 第 2 點：未開放鈕「名稱／階位／開放」擠成三行（低，階位字去留需總PM 定）【已核實】
- 檔:行：`assets/scripts/core/systems/OfficerFeatureUnlocks.ts:137`（`lockedActionLabel` 回 `name\nrequiredTitle\n🔒開放` 三行）；呼叫端 `assets/scripts/ui/core/LobbyCityHubController.ts:280`（不改）。
- 改哪幾行：`:137` 改為單行 `🔒${name}`；或兩行 `${name}\n🔒開放`。取捨：`requiredTitle`（階位名）不再顯示，需總PM 定。
- 會先紅的測試：`lockedActionLabel` 輸出不含換行（目前含兩個 `\n`，紅）。
- 不碰：LobbyScene.ts（子選單渲染在禁改檔）、主翻譯檔。

5. 5433 第 2 點：「進行中：第 1 年」出現兩次（低）【已核實，草案行號修正】
- 檔:行：`assets/scripts/ui/core/HonorWallCollectionController.ts:110`（`detailHeader`，預覽年用 `ui.honor_wall.current_year_preview`）與 `:136`（年卡，同鍵）。草案寫的 `yearCard0Label` 在 4285f195cd 不存在，作廢。
- 改哪幾行：`:110` 在 `selected.isPreview` 時回空字串，保留年卡那一處。
- 會先紅的測試：預覽紀錄下 `detailHeader` 與年卡 label 不得相同（目前相同，紅）。
- 不碰：禁改檔。

6. 5433 第 3 點：「本屆前三名」只有一個「-」（低）【已核實，有取捨】
- 檔:行：`HonorWallCollectionController.ts:114–116`。
- 改哪幾行：無排名時 `topThreeBody` 回空字串，不新增字串。玩家看不懂的說明句需新鍵，屬主翻譯檔，請總PM。
- 會先紅的測試：無 `topThree` 時 `topThreeBody !== '-'`（目前紅）。

7. 5440 第 3 點：戰報 0 筆仍顯示翻頁列（低）【已核實】
- 檔:行：`assets/scripts/ui/core/BattleReviewController.ts:97`（`actives` 目前只有 `reviewEmptyLabel`）；翻頁列節點 id 為 `reviewNavRow`（`assets/resources/ui-spec/layouts/battle-review-main.json` 約 `:48–50`）；`:105` 的 `enabled` 只管可否按，不會隱藏。
- 改哪幾行：`:97` 的物件加 `reviewNavRow: total > 0`。`applyFlowView` 會把 actives 套到節點（`NurtureFlowViewApplier.ts:24`）。
- 會先紅的測試：`tests/BattleReviewController.test.ts` 空狀態案（約 `:69–75`）加 `assert.isFalse(view.actives.reviewNavRow)`，目前為 undefined，紅。
- 不碰：LobbyScene.ts（`:4881` 呼叫端不改）。

8. 5476 大街「我的作品」「來信」仍深褐底（低，色值需總PM 定）【已核實，影響範圍已限定】
- 檔:行：`assets/scripts/ui/life/cocos/LifePageBase.ts:11`（`C_BG` 深褐，`:30` 的 Bg 底框）。`LifeLettersPage.ts`（來信）、`LifeWorksPanel.ts`（我的作品）繼承此底。另有 LifeChildBornPage、LifeFindPage、LifeProfilePage、LifeWorkSendPage 也繼承，不能動到。
- 改哪幾行：`LifePageBase.ts:30` 的 `C_BG` 改為 `this.backdropColor()`；基底加 `protected backdropColor(): Color { return C_BG; }`；只在 LifeLettersPage.ts 與 LifeWorksPanel.ts 覆寫為淺色。頁名依檔名判斷，實機待確認。
- 會先紅的測試：源碼掃描，斷言 LifeLettersPage.ts 與 LifeWorksPanel.ts 含 `backdropColor` 覆寫且不回 `C_BG`（目前紅）。
- 注意：淺色值需對齊大廳白玉色；沒有現成常數時要總PM 點頭。不算新美術。
- 不碰：禁改檔；其餘 4 個子頁不改。

已換下、未收入 8 張（核不實、要改禁改檔、或只核一部分）：
- 5434 第 1 點（子選單超過 5 顆排兩列）：排版在 `LobbyScene.ts:3764` 套用（`computeSubMenuLayout`），LobbyScene 禁改，核不成。
- 5431 第 3 點（「▲出去逛逛」提示字疊在「推進一季」）：只核一部分。`OnboardingTargetHighlight.ts:4–7` 只看視窗底決定上下，不知道「推進一季」位置；呼叫端 `LobbyScene.ts:4987`、`:4999` 禁改，避讓矩形傳不進來。
- 5463 第 2、3 點（卡片偏左、未撐滿）：`GeneralListLayout.ts:51–54` 雙欄以中心對稱，撐滿要重排列內版面，不是小改。未收。
- 5440 第 1、2 點（風格、字級）：UIUX，無單一可改位置。
- 5443 茶館：版面檔在 ui-spec 找不到，茶館程式位置未定。
- 5452 第 5 點（結算文字條蓋主將名）：文字條節點未找到。
- 5467 第 3 點（後勤奧義與戰法字小）：字級來源未找到。
- 5441 第 1 點（風雲榜標題壓頂列）：`lobby-ranking-board-main.json` 頂距換算未定，未收。

## 要先查（一行一張）

- 5456 戰場行動演出時隱藏全部操作 UI（高）：4285f195cd 找不到行動階段隱藏 HUD 的函式，先找 HUD 根節點與行動事件。
- 5455 大廳武將對話框兩種樣式、趙雲頭像消失（高）：`AvatarTalk.ts` 共用，先查頭像載入失敗路徑。
- 5466 第 1 點 商店整頁黑底（高）：來源未定，先找商店頁背景節點。
- 5439 第 1 點 極限後任務榜消失（高）：先找「天下征鋒」小視窗的呼叫點。
- 5462 第 1 點 開場五塊黑框（高）：草案不成立，先查 `first-battle-guide` 事件與 `DefenseDeployGuide` 橫幅的疊層來源。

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
| 40 | 5473 | 1 | 橫屏首次掛載期中三選一，確認鈕超出畫面 | 已修 | 945a16624 AcademyInterruptFit.ts:74–81 只對直式 Stroke 重排；007a85b08 橫屏五尺寸測試。看：學府期中三選一／橫屏 1280×720 新局首次掛載／確認鈕在畫面內（實機未驗） |
| 40 | 5473 | 2 | 擋推進一季的視窗沒寫還剩幾回合 | 還沒人做 | issue 內文「建議補上」；535ec419d..4285f195cd 無相關提交 |
| 41 | 5474 | 1 | 季報信箱蓋住出征子選單「洪戰」「外交・征伐」 | 還沒人做 | LobbyScene.ts:6529 _hideMailboxForOpening 只看開場；LobbyScene.ts:3704 gate 只管「出去逛逛」（本機）。看：大廳→出征／橫屏 1280×720／信箱未收起 |
| 42 | 5475 | 1 | 英文標題 8 個鍵不在四語主翻譯檔 | 已備補丁未進 | i18n-requests/PROG-r59-title-i18n.json、PROG-r60-title-i18n.json 存在；zh-TW／en／ja 只有 auto.title-screen.title-screen-div-9 |
| 42 | 5475 | 2a | 版面與載入頁寫死的「設定」「帳號」「返回」「載入中」 | 已修 | 07518e6c4、10c33fe3d、bc20389d4 改走 textKey／i18n；3616f5c39 測試。看：英文標題／橫屏 1280×720／字是否超出按鈕（實機未驗） |
| 42 | 5475 | 2b | 「公告」仍寫死中文 | 還沒人做 | assets/resources/ui-spec/layouts/title-screen.json:266 仍為 "text": "公告" |
| 43 | 5476 | 1 | 大街「我的作品」「來信」仍深褐底 | 還沒人做 | LifePageBase.ts:10–16 深褐常數為兩頁共用；r57–r60 無提交。看：大街→我的作品／橫屏 1280×720／仍深褐 |

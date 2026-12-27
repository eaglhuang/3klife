# 3KLife 無障礙／看得懂檢查（1434115db4；只讀碼，**沒有引擎、沒有實機、沒有截圖**）
換算（基準 390×844 CSS px）：橫式設計 1920×1080（settings/v2/packages/project.json）、直式 1080×1920（ui/core/OrientationCore.ts `PORTRAIT_DESIGN`），`pickResolutionPolicy`（AdaptiveResolution.ts:10）窄屏 FIXED_WIDTH。
直拿直式版面與橫拿手機都是 `px=設計值×0.361`；直拿看無直式版的頁（整頁縮放 PortraitScaleFit）`×0.203`。所以 **<12px＝設計字級<33.2（改 34）；<44px＝設計<122**。戰場手機 HUD 直接用手機 px。
可信度：〔算〕腳本由 JSON 算出；〔讀〕讀碼推估；〔?〕無法判定。重要=名稱／數值／價格／操作鈕。層級排序是依遊戲流程的主觀判斷，沒有流量數據。

|#|畫面（方向）|節點與數值（實際 px／對比）|要點|最小修法（檔:行 → 值）|
|--|--|--|--|--|
|1|主城大廳（直）|LordSub、金銀玉糧兵 6 個 10.1〔算〕|重要|layouts/lobby-city-hub-main.portrait.json:71,108,136,164,192,220 fontSize 28→34|
|2|主城大廳（橫）|資源 8.7；換城 6.5；分類鈕高 28.9〔算〕|重要|layouts/lobby-city-hub-main.json:106 起 24→34；:346 18→34；分類鈕 :604 起 h80→122|
|3|任務廳（直）|官職/主將、資源名、人名 10.1（21 處）〔算〕|重要|layouts/lobby-hall-screen.layout.portrait.json:108,243 起→34（字級在 skin）|
|4|任務廳（橫）|最小 5.8；名牌等 34 處〔算〕；部分是佔位字會被改寫〔讀〕|重要|skins/lobby-hall-screen.skin.json 各 label fontSize→34|
|5|直拿所有 JSON 按鈕（全域）|熱區只擴到 88＝31.8px〔讀〕|操作|ui/core/TouchTargetMath.ts:5 `88`→`122`（一行；鄰鈕仍會讓位）|
|6|任務看板/詳情（直，程式畫）|返回/關閉 88＝31.8px；資源名 26＝9.4〔讀〕|操作|mission/MissionBoardLayout.ts:29、MissionDetailLayout.ts:47-48 88→122；MissionScreenBase.ts:475 26→34|
|7|任務詳情彈窗|「完美達成」米白字配淺黃底 **1.01**；關閉 11.6px；字 4.7〔算〕|重要|skins/lobby-mission-detail-dialog-default.json:245 cost 字色改深色（注意同 slot 他處底色）；layouts/…-main.json:158 32→122|
|8|直式任務清單|列副標 28＝10.1〔讀〕|重要|ui/core/LobbyPortraitMissionList.ts:107 28→34；:91,:95 32→34|
|9|戰場 HUD（手機）|「鼓舞」值、「可發動」11px〔讀〕（其餘 HUD 按鈕 ≥48px）|重要|ui/components/BattlePhoneHud.ts:340,341,626 11→12|
|10|戰場教學卡|上一則/下一則 7.9px、對比 **2.33**、鈕高 14.4〔算〕；手機上另排版〔?〕|操作|layouts/battle-operation-guide-main.json:58,85 22→34；字色 #17445A→#FFFFFF|
|11|勝利結算（僅橫拿；直拿版字級過關）|「再來一場」「戰報」「還有 n 項」16＝5.8（25 處）〔算〕|重要|layouts/result-popup-victory.json:821,1323,1334 16→34|
|12|敗北/平手結算|重打/詳情/返回 5.8；鈕高 18.8~26〔算〕（卡片另有放大，直拿可能略大〔?〕）|操作|layouts/result-popup-main.json:202,238,269 字→34、高→122|
|13|武將詳情（橫，名冊進入走 DS3）|478 處 <12，最小 3.2；血統/裝備鈕 11.2px 起〔算〕|重要|fragments/layouts/character-ds3-*-content.json 與 skins/character-ds3-main.skin.json 全面提字級；需整頁重排，非小修|
|14|武將詳情（直，程式畫）|標題 22＝7.9；翻頁鈕 92＝33px、pager 高 84＝30px〔讀〕|重要|general-detail/GeneralDetailScreen.ts:1058 22→34；GeneralDetailLayout.ts:77-78 92→122；:269,:302 84→122|
|15|名冊（程式畫）|17＝6.1px〔讀〕（是否手機顯示該段〔?〕）|一般|ui/components/GeneralListComposite.ts:1292 17→34|
|16|轉蛋（橫）|按鈕旁字 7.9；十抽原價 對比 **1.21**〔算，漸層取最差〕|價格|layouts/gacha-ds3.json:633,675 22→34；:852 字色 #5A3E00→#2D1E00 並加底|
|17|轉蛋機率表|稀有度綠/藍字配白底 約2.8~3.1〔?：底色後續可能重塗〕|重要|fragments/layouts/gacha-ds3-legendary-content.json:296,330 字色加深|
|18|抽卡結果|星級/標籤 5.1~6.5；白字綠標 2.78〔算〕|重要|layouts/gacha-pull-result.json:247,280 字→34；標籤底 #4CAF50→#2E7D32|
|19|商店（直）|格價 28＝10.1（6 格）、購買價 10.8；返回鈕 230×84＝30px、確認/取消高 100＝36px〔算〕|價格|layouts/shop-choose-main.portrait.json:338,417,496,575,654,733 28→34、:880 30→34；:50 h84→122；:985,1012 h100→122|
|20|商店（橫）|分頁鈕 18.8px；字 5.8〔算〕|操作|layouts/shop-main-main.json:87,103,119 h52→122；:94 16→34|
|21|大街（頂列/招募列）|副標 26＝9.4；招募進度 20＝7.2〔讀〕|一般|life/cocos/LifeStreetTopBar.ts:37 26→34（注意 :75 會重算字級〔?〕）；ui/components/HallMissionReportStack.ts:145 20→34|
|22|學府-招生|切換/返回鈕高 17.3px；提示 6.5〔算〕|操作|layouts/academy-enroll-main.json:71,98,125 h48→122；:198,:340 18→34|
|23|學府-養成流程（**無直式版**）|37 鈕 17.3px（直拿 9.8）；字 6.5（直拿 3.7）〔算〕|重要|最小：nurture-flow-main.json:72,99,154 h→122；根治要補直式版面|
|24|學府-事件（無直式版）|字 10.8（直拿 6.1）〔算〕|重要|layouts/academy-event-main.json:192,275,328 30→34；補直式版|
|25|結親設定|確認鈕白字 #F28B6B **2.42**、7.9px；183 處小字〔算〕|操作|skins/bonding-setup-screen.skin.json 確認鈕底→#B5452F；layouts/bonding-setup-main.json:778 →34|
|26|內政|執行鈕深字配深棕 **1.16**〔?：DomesticScreenView 可能重塗〕|操作|layouts/domestic-main.json:749,987 字色改淺（先實機確認）|
|27|分身抽卡彈窗|白字金底 3.25；說明 9.4；預設鈕 23px〔算〕|操作|layouts/duplicate-pull-popup-main.json:468 底 #B8860B→#8A6408；:899 26→34；:861 h64→122|
|28|宗祠|按鈕白字 2.42~2.93、7.2px〔算〕|操作|skins/clan-shrine-default.json 鈕底加深；layouts/clan-shrine-main.json:138,179 →34|
|29|子嗣成長彈窗|效果字 #FFE088 配米底 **1.02**〔算〕|重要|layouts/child-growth-popup-main.json:174,213,291 的 skin 字色→#6B4A10|
|30|標題畫面|版權 5.1、公告/設定 6.1；綠章 2.69〔算〕|一般|layouts/title-screen.json:263,306 17→34；:429 14→34|

**② 只靠顏色**〔讀，抽查非窮舉〕：多數有文字輔助——稀有度 N/R/SR/SSR/UR（UIRarityMark.ts）、年報 +/−（YearReportPage.ts:140）、戰場目標 ✔✘□（BattlePhoneStatusPanel.ts:105）、血條有「我城」字與左右位置。弱項：①戰場小兵敵我主要靠藍/紅環＋朝向（UnitRenderer.ts:275，建議敵方加菱形環）②圖鑑持有點只有金/灰（coreux/AlbumLayout.ts:182，建議未持有改空心）③銀兩增減只有紅綠脈衝、無 ±（life/cocos/LifeTreasuryBar.ts:175，是否另有飄字〔?〕）。
**④ 超框**〔算，字寬估：中1.0／英0.5~0.66 em〕：Label 一律至少 SHRINK（UIPreviewStyleBuilder.ts:503），多為縮字不溢出。最嚴重：任務詳情標題 en「Mission Details」縮到 66%（…main.portrait.json:80，框寬 200→320；CLAMP 時可能截斷）；雷達中心「六色屬性」72%（gd-tab-stats:43，框高 26→48）；天命剩餘 75%（gacha-ds3-legendary-content:152 寬45→64）；DS3 人物小傳 150 字 78%（overview-content:921，高84→120）。多數 JSON 沒有 textKey，**英文長度只覆蓋到少數節點**；程式組出的字串沒估。
**全量**：all.csv（字級 4086、按鈕 713、對比不足 320、超框 204、程式字面字級 284、對比無法判定 2022；含直橫重複、含未上榜與可能死版面，看 ref/hidden 欄）。
**限制**：未模擬 Layout 容器分配寬高、ThemeSkinRestyle／PremiumSkin 等執行期重塗（出陣準備的對比即因 PremiumSortieSkin 重塗不列榜）；戰場設定/兵卡/奧義窗有 readablePanelScale 放大，不列榜；排除 BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle。全域放大字級必然撐版，需實機覆核。

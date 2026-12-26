# 建出來卻藏著的節點盤點（wt-l，只查不改）

## 摘要
1. **確定會自己冒出來：直拿大廳的世家卡。** 直版版面寫 `active:false`，但每次 `_openLobbyHall` 在家族系統解鎖後都會 `setPanelVisible('clan', true)` 打開它（讀碼，沒看畫面）。
2. 有條件會冒出來：大廳示意名牌（舞台資料缺時）、登入舊標題（title-screen 載入失敗時）、武將舊頁（按「更多／舊版頁」）。
3. 轉向：`UIScreenPreviewHost.ts:319-328` 就地重建會回到 JSON 預設，只補回經 binder 設過的 active。查到會就地重建的宿主多有重跑 refresh，**沒有確認到任何「轉向後舊物復活」**（未逐宿主模擬）。大廳本體走整場景重載，不就地重建。
4. 換語系：查到的訂閱只重畫文字，沒看到重建版面而復活的路徑。戰鬥回大廳取回停放節點、不重建（`LobbyScene.ts:9678-9712`）。
5. 版面 `active:false` 共 201 個，其中 28 個在沒有 screen 指向的 `*.layout.json` 重複檔；其餘 173 個中 129 個是正常開關，44 個列在下表。

掃描腳本：同資料夾 `scan_hidden.py`。依據「讀碼」＝靜態閱讀＋全碼搜尋；本次沒有跑引擎、沒有模擬節點樹。路徑省略 `assets/`；`layouts/`＝`resources/ui-spec/layouts/`。

## 主表（危險度高到低）
| 檔:行 | 節點 | 什麼時候會冒出來 | 判定 | 依據 |
|---|---|---|---|---|
| layouts/lobby-hall-screen.layout.portrait.json:2069；scripts/ui/scenes/LobbyScene.ts:6895；ui/core/LobbyHallScreenBinder.ts:405-408 | LobbyHallScreen_div_67（世家／道場總覽卡） | 直拿、家族已解鎖、每次開大廳 | 待確認（版面說藏、程式說開，需定哪個對） | 讀碼；`familyOverviewHotspotVisible` 直接回傳解鎖旗標，沒分方向；`_fitPortrait` 沒再關 |
| layouts/lobby-hall-screen.json:1038,1112,1186,1260,1352；直版 :1111-1434；Binder:1170-1175；LobbyScene.ts:6605 | npc-sample-1..5（示意名牌，JSON 是開的，程式才關） | 只在建舞台時關；`stageLayout／stageDecor` 缺資料則 `stage:null`，樣本一直顯示 | 該刪 | 讀碼 |
| scripts/ui/scenes/LoginScene.ts:24,34,128-131,181-187（scenes/LoginScene.scene） | 舊標題 TitleLabel、SubtitleLabel、BtnStart、Button | title-screen 載入丟例外時拿出來（Button 再藏回去） | 該刪（先確認要不要留失敗備援） | 讀碼 |
| scripts/ui/general-detail/GeneralDetailPortraitWire.ts:167-180；GeneralDetailScreen.ts:488,535,877,1105；GeneralDetailComposite.ts:169 | 新人物頁底下的整個 DS3 舊頁 | 按「更多」／「舊版頁」：新頁 active=false，露出舊頁 | 待確認（裝備頁仍借舊內容，不能直接刪） | 讀碼 |
| LobbyScene.ts:9650-9651（:2558）；ui/coreux/AcademySessionPage.ts:40；layouts/academy-session-main.json:1453 | 舊修業畫面 sessionHost 整棵（含 AcSessMentors） | 旗標 `ACADEMY_SESSION_PORTRAIT_ON=true`，每次 apply 都藏起；轉向會重建這棵藏著的樹再藏回 | 該刪（新頁仍吃舊 view 資料，先拆依賴） | 讀碼 |
| layouts/lobby-hall-screen.json:1545；直版 :1636；Binder:764-767；LobbyHallThemeApplier.ts:46 | sunrays（LobbyHallScreen_div_55） | 主題套用先 setActive，隨後 `_refreshWeather` 一律關掉；中間若丟例外就留著 | 該刪 | 讀碼 |
| layouts/lobby-hall-screen.layout.portrait.json:166,271,374,744,1106,1735,1764,1793,1822,1872,2002（另 :2069 見第一列） | div_9「幕府大廳」、silver_chip、div_15、左右任務牆、div_57-60、span_58、div_63 祭壇 | 直拿藏；轉橫（整場景重載用橫版）就出現。程式仍往藏著的牆寫任務資料 | 待確認（橫式是否算舊大廳，見 hall-rotate-audit） | 讀碼 |
| scripts/ui/core/UIVariantRouter.ts:106-121；GeneralDetailComposite.ts:70-85；layouts/general-detail-main.json:1414,1424,1434,1444 | 舊 general-detail-screen 及其收藏／鎖定／比較／分享鈕 | `?ui=legacy` 或 localStorage 才載；大廳開過人物頁後全域旗標 `ds3` 蓋過網址 | 該刪 | 讀碼 |
| LobbyScene.ts:9721-9728（:1231），:11300，:11553 | CharacterDs3Host（大廳啟動就掛、藏著的第二份人物頁） | 查到的呼叫端只有 `previewCharacterDs3Smoke`；`_characterDs3Surface` 在正式面板沒開時退回它 | 待確認 | 讀碼 |
| layouts/battle-hud-screen.json:108,142,169,182,1383,1600,1960 | 設計稿示意 div_5、StageSubtitleLabel、div_10、div_11、div_13、aside_1、aside_2 | 查無打開它的程式（StageSubtitleLabel 只被寫字串） | 該刪 | 讀碼 |
| layouts/battle-hud-screen.json:2027,2134,2173,2213,2252,2291,2310,2339 | 舊操作列 div_122（含 123/130/133/136 必殺/139）、div_142「退」、button_1 | 查無打開；但程式仍綁 btnHudUltimate、div_127/121/129/126/142 | 該刪（連 BattleHUDComposite.ts:215-244 一起清） | 讀碼 |
| scripts/ui/components/DeployComposite.ts:465-467；layouts/deploy-panel-main.json:24 | InfoRow | 掛載後固定 false，沒有任何地方設 true | 該刪（:693 有讀它） | 讀碼 |
| scripts/battle/views/UnitRenderer.ts:3005-3006 | 3D 方塊 bodyNode／accentNode | 每次刷新設 false，查無設 true | 該刪 | 讀碼 |
| scripts/ui/scenes/LobbyScene.ts:9519-9525,11043-11056 | LobbyMainHost（舊城池主畫面空殼） | UIManager 的 show 會 `layer.active=true` | 待確認（誰還會開它沒追完） | 讀碼 |
| layouts/title-screen.json:67,100,145 | TitleScreen_span_2/5/7（舊標題字樣） | 查無打開 | 該刪 | 讀碼 |
| layouts/gacha-ds3.json:370 | GachaDs3_div_24（「當前卡池／名將召喚」） | 查無打開（直版覆寫表另有 6 個開關，屬版型） | 該刪 | 讀碼 |
| layouts/action-command-main.json:181 | UltimatePopup | 查無打開 | 該刪 | 讀碼 |
| layouts/battle-hud-main.json:138,300 | SceneGambitBadgeDock、StrategistSummaryBand | 整份版面沒有 screen 指向；測試仍讀它，HUDComposite 仍找 SceneGambitBadgeDock | 待確認（整檔） | 讀碼 |
| layouts/support-card-main.json:157 | LockOverlay | support-card 畫面沒人載入（dead-ui-inventory D） | 待確認（整組） | 讀碼 |
| layouts/character-ds3.json:149 | CharacterDs3_div_5 | 非 -main 版沒有 TS 使用 | 待確認（整組） | 讀碼 |
| scenes/LobbyScene.scene:703,1395 | GeneralListPanel／GeneralDetailComposite 底下的舊靜態子節點（PanelTitle、NameLabel 等；父節點 _active false） | 第一次 show 前父節點打開，隨即 destroy 舊子節點（GeneralListComposite.ts:695、GeneralDetailComposite.ts:110） | 該刪（場景內刪子節點，留父節點） | 讀碼 |
| scenes/BattleScene.scene:892；battle/views/BattleScene.ts:257-259 | gridDebugLabel | `showGridDebug=true` 時 | 待確認（除錯用） | 讀碼 |

## 正常開關（不逐一列）
- 版面 129 個：內政狀態 56、勝利結算區塊 28、虎符卡徽章／遮罩 16、召募分頁／彈窗／直版覆寫 10、教學高亮與續看 5、其他子選單／插槽／提示／選取光等 14。
- 場景 _active false：上表 3 個（兩個武將宿主、gridDebugLabel）以外只有 BattleScene Popup（彈窗）。prefab 沒有。
- 程式端 `active=false` 絕大多數是彈窗、分頁、列表空列、特效池的開關（未逐行判定，只追了按名字取節點與註解提到舊版的部分）。

## 沒查完
- 生活圈（scripts/ui/life，約 30 處按名稱或註解相關的隱藏）沒有逐一判定；大街舊全身版分支由 `lifeStreetStyle.bigHead`（預設 true、查無改寫處）控制，屬舊程式分支，待確認。
- 預設關的旗標（INSTRUCTOR_ALBUM、MINGJING_LOADING、ACADEMY_SUPPORT_COREUX、ACADEMY_SESSION_COREUX、ACADEMY_EVENT_POPUP、ACADEMY_MIDTERM）多為「新頁未開、舊頁照走」，不屬藏舊物，未列。
- dead-ui-inventory 列的招賢館舊頁，本樹在 scripts/ui 搜不到 `recruit-hall-screen`／`recruitLegacy` 的引用。

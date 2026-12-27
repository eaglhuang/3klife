# hardcoded-lobby-street-1229a

底 1c751e7f6d。疊放順序：本支 → meet-lines-skeleton-1229b。全套 23796 過／5 紅（缺美術檔／清單過期）。需翻譯四語（申請檔已附）。

# 大廳寫死中文改走翻譯鍵（PROG-hardcoded-lobby-1229a）

工作樹：/tmp/claude-0/s/630551815126/scratchpad/wt-hc-lobby（detached，基於 origin/cloud/stack-1229-a）

## 改了什麼
- `assets/scripts/ui/scenes/LobbyScene.ts`：約 75 處玩家可見字串（toast、按鈕、彈窗標題、卡池名、傭兵池面板、單機模式切換、載入提示、子選單名稱後備）改成 `services().i18n.tr(鍵, 原中文[, 參數])`。模板字串改為 `{0}`/`{1}` 參數，中文字不變。新增小助手 `lobbyNameTr`，給 `lobbyActionName` 用。
- `assets/scripts/ui/core/LobbyCityHubController.ts`：`buildLobbyCityHubView` 內的資源列、城市資訊、分類名、子選單名改 `t(鍵, 原中文)`（該函式本來就注入 `t`）；`lobbyActionName(action, t?)` 多一個可選翻譯參數。
- `tests/SceneLoadProgress.test.ts`：原子字串斷言改對新呼叫寫法（同一句中文，只是包進 `i18n.tr`）。
- 新申請：`i18n-requests/PROG-hardcoded-lobby-1229a.json`（124 筆，zhTW 即原中文）＋ `.translations.json`（en/ja/zh-CN）。

鍵名全部 `ui.lobby.*`。子選單與分類的鍵是 `ui.lobby.action.<id>` / `ui.lobby.category.<id>`，中文仍保留在模組內的表格裡，當作翻譯後備。

## 沒改（列出，未處理或刻意不動）
- `LobbyCityHubController.ts` 模組層函式 `rivalSummaryText`（「天下 N 方勢力」）、`populationText`（「萬」）：該模組沒有能帶參數的翻譯函式，未改。
- `LobbyEntryController.ts` 的 `HONOR_WALL_ENTRY_LABEL` / `HONOR_WALL_ENTRY_PREVIEW_HINT`：`honorWallEntryView` 目前沒有呼叫端，未改。
- `LobbyConstants.ts` 的 `LOBBY_BACKGROUND_LOAD_PHASE`（'背景載入其餘介面'）：同時是階段識別字，在 LobbyScene 1541 行被比對；不確定是否顯示在畫面上，未改。
- `LobbyPortraitHud.ts` 的 '祭'、'圖'：看起來是圖示單字，不確定是否屬於文字，未改。
- 已帶中文後備的呼叫（`t(key, zh)`、`i18n.tr(key, zh)`、`mt(...)`、`portraitMenuText(...)`、`zhOr`、`_saveLoadText`、`{ key, zh }` 表格、`_mt`、`i18n.t(key) === key ? zh : ...`）：依規定排除。包括 LobbyScene 3484、6668-6676、6698、8605、8618、11349、1924，LobbyPortraitMenuData、LobbyPortraitMissionList(Data)、LobbySortieSetup（排序與提示表、DECK_TROOP_SHORT）、LobbyCoreUxModel、FirstYearMomentsFlow、LobbyOpeningPanels（SAVE_RETRY_FAILED_ZH 與 '載入中'）、LobbySeasonPanels 194、LobbyMissionDetailDialogComposite。
- 除錯、QA、測試用的字：LobbyScene 2253（'河北押運' QA 任務資料）、12190、12847-12869（QA 武將名比對）。
- log 字串（UCUFLogger、`_ports.warn`）與註解：未動。
- 性別比對的 '女'（LobbySeasonPanels 414-421）屬邏輯比對，未動。
- `ui/components`：只檢查了大廳專用檔（LobbyEntryButtons、LobbyLeaderboardComposite、LobbyMissionDetailDialogComposite），其中沒有未帶後備的字串。其餘通用元件（Battle*、ResultPopup、ToastMessage、GeneralListComposite 等）沒有逐一確認是否大廳使用，未處理。

## 注意
- 申請檔中 124 筆鍵，有 ~17 筆 zhTW 與既有鍵完全相同（例如「金」「兵」「未定」「主將」），checker 給出 "identical to existing key" 警告（只是建議，不影響結果）。依要求保留 `ui.lobby.*` 新鍵，若翻譯組要合併，可再改。
- 英文已盡量縮短，checker 的寬度警告在本檔已清除。
- 「主將」「未定」等詞在 ja/zh-CN 也有對應譯文。

## 驗證
- `timeout 600 npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- `node tools_node/i18n-requests-check.js`：0 錯（全部 117 條警告都是提示，不是錯誤；本次檔案的警告皆為新鍵與既有鍵中文相同的建議）。
- `bash run.sh Lobby`：沒有 `tests/Lobby.test.ts`，這個指令實際上不會跑任何測試，所以沒有用它當驗證依據。改跑大廳相關套件：SceneLoadProgress、LobbyCityHubController、LobbyWire、CityHubSwitch、LobbySubMenuLayout、LobbyCoreUxWire，全部通過（11+7+7+7+5+8）。


---

# 大街／生活畫面寫死中文改翻譯鍵（PROG-hardcoded-street-1229a）

工作樹：/tmp/claude-0/s/630551815126/scratchpad/wt-hc-street（分支 HEAD，基於 origin/cloud/stack-1229-a，開始時無未提交修改）
提交：5feabd4639

## 已改（玩家看得到、無鍵的寫死中文）

assets/scripts/ui/life/cocos/LifePlayerListPanel.ts
- 標題「上架成品」、空狀態「庫房裡沒有可上架的成品」、列文字「{0}　單價 {1} 銀兩　庫房 {2}」、上架成功「已上架 {0} × {1}」、按鈕「上架」、關閉鈕（沿用既有 life.listing_board.close）
- 上架失敗原因表 REASON_ZH 改為 [鍵, 中文後備] 元組；無原因時 life.player_list.fail

assets/scripts/ui/life/cocos/LifeListingBoardPanel.ts
- 買進失敗原因表 BUY_REASON_ZH 改為 [鍵, 中文後備] 元組；府庫未建沿用既有 ui.treasury.not_built；無原因時 life.listing_board.buy_fail

中文一字未改（列文字的「　」與 {0} 占位是把動態值抽出來的必要改寫）。

## 申請檔
- i18n-requests/PROG-hardcoded-street-1229a.json（21 筆 zhTW，maxWidth 依譯文寬度加寬）
- i18n-requests/PROG-hardcoded-street-1229a.translations.json（en／zh-CN／ja）
- 新增鍵：life.player_list.{title,empty,row,listed,list_btn,fail,reason.no_stock,reason.bad_count,reason.bad_price,reason.bad_good,reason.bad_season,reason.missing_field,reason.no_api}、life.listing_board.{reason.not_found,reason.already_settled,reason.self_listing,reason.insufficient_silver,reason.grant_failed,reason.no_api,buy_fail}

## 排除（不改）
判定方式：以 TypeScript AST 掃 assets/scripts/ui/life 內所有含中文的字串字面量（排除註解、排除 *Zh*.ts 與 Fallback 命名的表），再剔除以下情況：

1. 已是 tr 類呼叫的中文後備（第二參數），例如 tr(鍵, 中文)、tt、tf、tOrZh、this.text(鍵, 中文)。
2. 鍵→中文 後備表（只在查不到鍵時才用）：LifeBondsPanel FALLBACK_ZH、LifeCityMapPanel doingText 後備、LifeRadialMenuHost RADIAL_ZH、LifeVenueCardHost VENUE_CARD_ZH、StreetNeedLabel NEED_LABEL_FALLBACK_ZH、LifeHowToCard HOWTO_FALLBACK、LifeFirstGuideView FIRST_GUIDE_FALLBACK、LifeBondsStreetLink BORN_FALLBACK_ZH、LifeStreetSocialHost PAIR_BLOCKED_ZH、LifeCookingShopPanel DISH_NAME_KEYS、LifeChildBornPage ERRORS（經 this.tr 呼叫）、LifeRoutineText LIFE_ROUTINE_ZH、LifeRiddleArt、LifeRingData、LifeShopKeeperText、LifeWorkZh／LifeWhereaboutsZh／LifeVenueHotspotZh 等 *Zh* 表。
3. 有鍵但查不到時以寫死中文補位（identity fallback，鍵已存在）：LifeListingBoardPanel 的「買」「上架」「下架失敗」「已買進，付出…」；LifePlayerListPanel 的「本季還能賣 {0} 件」（life.listing_board.season_left 已存在）；LifeProtoScene 的「城市地圖」（life.citymap.title）；LifeSkillPracticePanel 的「成品『…』已收進我的作品」；BuildingSignsPanel 的「打烊」（life.sign.closed_tag）。
   - 這些在鍵未補時仍會顯示中文，屬於「已帶中文後備」，依任務規則不改。若要全部收進鍵，需另外規定。
4. 只含分隔符號或格式字元，不是要翻譯的字詞：「　」「：」「、」「～」「×」「【】」等，例如 LifeProtoScene 的 `${name}：${text}` 吐司、LifeListingBoardPanel 摘要的「　」串接、WalletHud、GroceryShopPanel 的 `：` 與 `【】`。
5. 程式邏輯或除錯：`indexOf('升')`、`=== '女'`、console.warn／console.error 內的中文（LifeSkillPlayView、LifeCityQHeadLayer、LifeMarketMapView、LifeStreetLongArt、LifeStreetEntry、LifeStoryHost、LifeSlotSkipView、LifeProtoScene.onDestroy 等）。

## 不確定、未改
- 字面量合成的冒號與括號句：LifeProtoScene 約 3392–3393 的婚禮對白「`${speaker}：${text}`」，text 來自資料檔，屬台詞資料，未另外處理。
- LifeChildBornPage 85／87 同類（台詞來自資料）。
- 大部分 Life 畫面已是 `tr(鍵, 中文)` 形式，本次只剩上述兩檔的無鍵文字。

## 排除的範圍（任務指定不改）
主翻譯檔、RuleVersion.ts、存檔、學府四類檔、BattleButtonStyle、TigerTallyComposite、TallyPhoneFace、TallyCardStyle、大街換季底圖：均未碰。

## 驗證
- `timeout 600 npx tsc -p tsconfig.test.json --noEmit`：0 錯（另對兩個改動檔單獨用 tsconfig.test 型別檢查，0 錯）
- `node tools_node/i18n-requests-check.js`：exit 0，本檔無警告（全庫 67 條既有警告，非本次產生）
- `bash /tmp/claude-0/s/630551815126/scratchpad/run.sh Life`：無此套件（tests/Life.test.ts 不存在，腳本報 TSError）。改跑相關套件：LifeListingBoardModel（12 過）、LifeSilverOnly（4 過）、StreetPanelsRotate（12 過）、LifeCopyLocales（3 過）。未跑全套。

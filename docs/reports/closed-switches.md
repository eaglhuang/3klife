# 「已做好、預設關著」總表

底：cloud/v66-r64 = dba523706791a09c2ffb8588ffb7a08f096e9997（只讀）。

## 白話結論（一頁）

這一輪共找到 **77 個已做好但預設關著的開關**：程式內大寫常數 37 個、資料檔 enabled/open/bondsEnabled 等 33 項、V66 總開關 7 個（另有網址參數約 144 處，只列代表項）。多數是「做好了，等總PM 裁」或「等素材、等伺服器」。

**初步排序（按「打開後玩家得到最多」，僅依功能名與註解判斷，未逐一核對玩家實得的量，順序不定）：**

1. 城市系統（cityTribute）：城市收益總表、城市經驗、升級。註解寫「正式開關，預設關」。
2. 子嗣傳承奧義（heirArts，?heirArts=1）：註解寫「預設關」。
3. 俘虜四選一（powFour，?powFour=1）：註解寫旗標關時無呼叫端用到此處數字。
4. 教官扭蛋（DEFAULT_INSTRUCTOR_GACHA_ENABLED）：註解寫宿主傳 enabled:true 才動作。
5. 季末總結頁（SEASON_WRAP_PAGE_ENABLED）：註解寫第二段接畫面前關。
6. 學府季事件三選項彈窗與期中畫面（ACADEMY_EVENT_POPUP_ENABLED、ACADEMY_MIDTERM_SCREEN_ENABLED）：關則走原打斷彈窗。
7. 諸侯戰報入口（WORLD_REPORT_ENABLED）：註解寫關著畫面與現在相同。
8. 生活圈結親、生子（life-bonds.json bondsEnabled）：註解列為功能旗標；先前已裁定「不是資料遺失」。

**需 T 注意的兩件事：**

- V66Switches 的 vacateDeadPosts 預設是 **true**（不是預設關），註解寫總PM 只同意「被擒不動」那一半。
- siegeCityFall（不應戰會丟城）註解寫「總PM 未同意前不開」，與 rivalGrowth 任一開即丟城，屬玩家損失面，不可輕忽。

## 抽查（5 列，對照原始碼）

| 項目 | 檔:行 | 查到的內容 | 結果 |
|---|---|---|---|
| 教官扭蛋 | core/gacha/InstructorGachaService.ts:17 | `DEFAULT_INSTRUCTOR_GACHA_ENABLED = false`，上方註解「宿主明確傳 enabled:true 才會動作」 | 相符 |
| 子嗣傳承奧義 | core/config/HeirArtsSwitch.ts:14 | 讀 `heirArts` 參數，只有值為 `'1'` 才開 | 相符（預設關） |
| 城市系統 | core/systems/V66Switches.ts:21 | `cityTribute: false`，註解「正式開關，預設關；網址 ?cityTribute=1 開」 | 相符 |
| 諸侯戰報 | core/world/WorldReportFlags.ts:10–11 | `WORLD_REPORT_ENABLED = false`、`WORLD_REPORT_DEMO_ALLOWED = false` | 相符 |
| 生活圈結親生子 | assets/resources/data/life-bonds.json:8 | `"bondsEnabled": false` | 相符 |

5 列全部與原始碼一致。

## 一、程式內大寫常數（預設 false，共 37 項）

| 檔:行（相對 assets/scripts/） | 常數 | 功能（白話） | 註解摘要 |
|---|---|---|---|
| core/dialogue/StreetTalkService.ts:21 | STREET_TALK_REMOTE_DEFAULT | 大街閒聊走遠端台詞 | 中台開關，只用隨包台詞 |
| core/gacha/InstructorGachaService.ts:17 | DEFAULT_INSTRUCTOR_GACHA_ENABLED | 教官扭蛋 | 宿主傳 enabled:true 才動作 |
| core/life/duel/DuelSparFlow.ts:124 | SPAR_INJURY_WRITE_ON | 切磋受傷寫入存檔 | 使用者未同意，先關 |
| core/managers/ImageMemoryPolicy.ts:7 | DISCARD_SOURCE_IMAGES | 丟原圖省記憶體 | 總PM定，為 true 時同時關動態合圖 |
| core/systems/FalseIntelService.ts:9 | FALSE_INTEL_ENABLED | 假消息撲空 | 成功率數值待裁 |
| core/systems/SeasonWrap.ts:10 | SEASON_WRAP_PAGE_ENABLED | 季末總結頁 | 第二段接畫面前關 |
| core/systems/SyncServerRoots.ts:186 | SEND_UNKNOWN_ROOTS_TO_SERVER | 同步送白名單外欄位 | 需伺服器先升級 |
| core/world/SeasonShowCycle.ts:23 | SEASON_RANDOM_EVENTS_SHOW | 季末亂數事件演出 | 只演真實紀錄，開發驗收用 |
| core/world/WorldReportFlags.ts:10 | WORLD_REPORT_ENABLED | 諸侯戰報入口 | 關著畫面與現在相同 |
| core/world/WorldReportFlags.ts:11 | WORLD_REPORT_DEMO_ALLOWED | 戰報假資料 | 正式路徑永不為 true |
| ui/coreux/AcademySessionPage.ts:42 | ACADEMY_SESSION_COREUX_ON | 學府課程頁新版 | 預設參數，大廳固定傳 true |
| ui/coreux/AcademySupportPage.ts:15 | ACADEMY_SUPPORT_COREUX_ON | 學府支援頁新版 | 關時回 null，舊頁照走 |
| ui/coreux/AlbumPage.ts:16 | INSTRUCTOR_ALBUM_ON | 教官圖鑑 | 不明 |
| ui/coreux/CityCardEntry.ts:14 | CITY_CARD_NEW_DEFAULT | 城市卡新版 | 之後由設定或版本旗標決定 |
| ui/coreux/CodexTabsText.ts:48 | SHOW_GEAR_TAB | 圖鑑裝備分頁 | 全庫無來源，裁定前不顯示 |
| ui/coreux/MingjingLoadingPage.ts:14 | MINGJING_LOADING_COREUX_ON | 載入畫面新版 | 關時回 null，舊畫面照走 |
| ui/general-detail/TallyPickFilter.ts:11 | TALLY_PICK_FILTER_ENABLED | 虎符挑選篩選 | 開前需過測試 |
| ui/life/LifeMarketBoardModel.ts:23 | MARKET_BOARD_ENABLED | 市集看板入口 | 由 PM 決定 |
| ui/life/LifeShopNameModel.ts:106 | SHOP_PROMO_ENABLED | 店家促銷文案 | 文案規則不存在，開前需確認 |
| ui/life/LifeSwornModel.ts:74 | SWORN_STREET_ENABLED（export let） | 大街結拜入口總開關 | 預設關 |
| ui/life/cocos/LifeProtoScene.ts:470 | GLOW_DOTS | 店家夜間發光點 | 預設關 |
| ui/life/cocos/LifeProtoScene.ts:493 | STREET_DAILY_ACTS | 大街每日行動 | 不明 |
| ui/life/cocos/LifeProtoScene.ts:497 | LIFE_NEW_WEDDING_GUEST | 喜酒賓客互動小窗 | 預設關，PM 12/17 |
| ui/life/cocos/LifeProtoScene.ts:516 | SYMBOL_ART_READY | 頭頂動作符號 | 正式圖未入庫，改 true 才顯示 |
| ui/life/cocos/LifeProtoScene.ts:518 | PRACTICE_SPOT_ABOVE_PLACEHOLDER | 練習熱點置頂 | 預設關 |
| ui/life/cocos/LifeProtoScene.ts:549 | SHOW_DEBUG_STATS | 統計列（除錯） | 玩家畫面不顯示 |
| ui/shared/TallyPendingEffect.ts:31 | TALLY_ACTIVE_CASTABLE | 虎符卡主動招可放 | 接上改 true，測試比對原始碼 |
| ui/world/WorldMapCityListEntry.ts:14 | WORLD_MAP_CITY_LIST_TWO_COL_DEFAULT | 城池名單橫屏雙欄 | 直屏永遠單欄 |
| ui/core/SortieBondHint.ts:4 | BOND_MORALE_HINT_ENABLED | 編組羈絆士氣提示 | 完全不顯示 |
| ui/core/GeneralRosterFilter.ts:20 | ROSTER_CHIP_FILTER_DEFAULT_ON | 名冊篩選列 | 關時與原版相同 |
| ui/core/AcademyPopupWire.ts:21 | ACADEMY_EVENT_POPUP_ENABLED | 學府季事件三選項彈窗 | 關則走原打斷彈窗 |
| ui/core/AcademyPopupWire.ts:23 | ACADEMY_MIDTERM_SCREEN_ENABLED | 學府期中專用畫面 | 關則走原打斷彈窗 |
| core/systems/V66Switches.ts:11 | rumorHold | 上假消息者本季來犯撲空 | v66 併入前先關 |
| core/systems/V66Switches.ts:13 | eraCities | 天下大亂城數與重排留城 | 同上 |
| core/systems/V66Switches.ts:15 | tallyReclaim | 退役武將虎符收回 | 同上 |
| core/systems/V66Switches.ts:19 | vacatePosts | 陣亡等卸職（含被擒） | 總PM 尚未裁 |
| core/systems/V66Switches.ts:21 | cityTribute | 城市收益總表與城市系統 | 正式開關，?cityTribute=1 開 |
| core/systems/V66Switches.ts:23 | siegeCityFall | 放著不應戰會丟城 | 總PM 未同意前不開 |

## 二、V66 總開關（V66Switches.ts 預設表）

| 開關 | 檔:行 | 預設 | 網址參數 | 說明 | 註解 |
|---|---|---|---|---|---|
| rumorHold | :11 | false | ?rumorHold=1/0 | 上假消息的勢力，該季來犯撲空 | 呼叫 GameSession.ts:7196 |
| eraCities | :13 | false | ?eraCities=1/0 | 天下大亂改看諸侯實占城數，重排留玩家城 | 呼叫 GameSession.ts:7366 |
| tallyReclaim | :15 | false | ?tallyReclaim=1/0 | 退役武將虎符收回倉庫 | 呼叫 GameSession.ts:4230 |
| vacateDeadPosts | :17 | **true** | ?vacateDeadPosts=1/0 | 陣亡、退役、離隊、轉教官卸職，被擒不動 | 「總PM 2026-12-29 只同意這一半」；呼叫 GameSession.ts:13083 |
| vacatePosts | :19 | false | ?vacatePosts=1/0 | 同上，但被擒也清 | 「被擒也清，總PM 尚未裁」；呼叫 GameSession.ts:12704、13076 |
| cityTribute | :21 | false | ?cityTribute=1/0（網址優先） | 城市收益總表、城市經驗、升級 | 「正式開關，預設關」；讀取 CityTribute.ts:80 |
| siegeCityFall | :23 | false | ?siegeCityFall=1/0 | 不應戰會丟城；與 ?rivalGrowth=1 任一開即丟城 | 「總PM 未同意前不開」；讀取 PlayerSiegeLoss.ts:22 |

解析順序：測試 > 網址 > 預設（V66Switches.ts:35–41）。

## 三、網址參數（代表項，共約 144 處，只列與開關相關的）

| 參數 | 位置 | 預設 | 說明 |
|---|---|---|---|
| ?powFour=1 | PowFour.ts:32 | 關 | 俘虜四選一 |
| ?heirArts=1 | core/config/HeirArtsSwitch.ts:14 | 關 | 子嗣傳承奧義（註解「預設關」） |
| ?rivalGrowth=1 | RivalGrowth.ts:52 | 未查 | 判式為 =1 才開；被 siegeCityFall 條件引用 |
| ?personalSortie=1 | PersonalSortie.ts:17 | 關 | 個人出征 |

其餘（qa*、preview*、lifeProto、spine*、weather*、bond*、lang、orient、ui 等）多為「=1 才開」或特定值比對，預設多為關；逐行表未製作。

## 四、資料檔（assets/resources/data，enabled 或同類欄位為 false，共 33 項）

| 檔:行 | 欄位 | 所屬功能（白話） | 註解 |
|---|---|---|---|
| academy-affixes.json:4 | enabled | 學府輪替詞綴 | 功能旗標 |
| academy-aptitude.json:4 | enabled | 學府五維適性 | 未提開關 |
| academy-bond-ring-training.json:4 | enabled | 教官羈絆圈訓練 | 關閉時同改版前 |
| academy-challenge-affixes.json:4 | enabled | 挑戰詞綴 | 功能旗標 |
| academy-cohort-carryover.json:4 | enabled | 學府屆次傳承 | 待方案選定 |
| academy-hidden-events.json:4 | enabled | 學府隱藏事件 | _comment，功能旗標 |
| academy-season-challenge-rules.json:2 | enabled | 學府季挑戰規則 | 無 |
| academy-secret-grant-events.json:4 | enabled | 學府奧義事件 | _comment，功能旗標 |
| academy-support-bond-chains.json:4 | enabled | 支援卡羈絆事件鏈 | 預設關 |
| academy-jiangdong-config.json:5 | open | 江東督府學府開放 | 未開放 |
| academy-longzhong-config.json:5 | open | 隆中草廬學府開放 | 未開放 |
| academy-luoyang-config.json:5 | open | 洛陽太學學府開放 | 未開放 |
| academy-youzhou-config.json:5 | open | 幽州演武學府開放 | 未開放 |
| battle-juice.json:478 | bladeTrail.enabled | 戰場刀光拖尾 | _comment 總述：每區 enabled=false 回舊版 |
| battle-juice.json:522 | bladeTrail.spreadEnabled | 刀光擴散 | 同上，無獨立說明 |
| child-audit-story.json:4 | enabled | 託付孩子旁聽劇情 | 獨立總開關 |
| child-look-story.json:4 | enabled | 孩子換樣子劇情 | 獨立總開關 |
| city-exp.provisional.json:38 | npcLocalsScaleEnabled | NPC 城當地經驗縮放 | 總開關預設 false |
| gacha-config.json:49 | resetEnabled | 抽卡 limited-pool 重置 | 無 |
| gacha-config.json:71 | resetEnabled | 抽卡 support-pool 重置 | 無 |
| gacha-config.json:101 | resetEnabled | 抽卡 mentor-pool 重置 | 無 |
| hall-map/hall-chat-lines.json:5 | cloud.enabled | 雲端台詞同步 | 預設不連線 |
| life-bonds.json:8 | bondsEnabled | 生活圈結親、生子 | 功能旗標 |
| life-cooking-shop.json:5 | enabled | 食物店烹飪小遊戲 | 預設關 |
| life-market-trade.json:4 | enabled | 市場買賣入口 | 預設關 |
| life-story-save.json:3 | syncEnabled | 生活圈事件、八卦存檔同步 | 白名單部署前關 |
| life-tendency.json:97 | combatWeights.enabled | 戰鬥權重 | 需戰場專家確認 |
| life-workshop-labor.json:4 | enabled | 工坊打工 | 預設關 |
| q-motion-clips.json:37 | flipX.enable | 動作片段翻面 | 非 enabled 寫法，無註解 |
| rival-growth.provisional.json:31 | enabled | 天下大亂新開關 | _comment，預設關 |
| season-chronicle-config.json:4 | streetEncounterEnabled | 季報市井奇遇 | false 時由生活圈承接 |
| season-story-events.json:4 | enabled | 一次性季事件 | _note，總開關預設關 |
| year2-letters.json:4 | enabled | 第二年學府信 | _note，獨立總開關 |

## 每列的其他欄位（未查，本輪未做）

T 要求的「玩家現在看得到什麼」「接在哪個循環」「打開還缺什麼」「無頭跑十年會不會錯」「建議」，本輪清單沒有逐列查。以上只有「功能白話名、位置、預設值、註解摘要」。要補，需另派讀碼，每列再查畫面、呼叫端與測試。

## 未查與限制

- 只查 assets/scripts 與 assets/resources/data；未查 .agents/、.github/、tests/。
- 非大寫命名的布林開關、類別欄位形式的旗標未全面窮舉。
- 網址參數只列代表項，其餘約 130 處未逐行列。
- 抽卡三池的池名只核對到 limited、support、mentor，未逐一核對 poolName。
- 「抽樣核對 5 列」只核對了檔:行與預設值，未核對玩家畫面與循環。

## 不列入的類別（排除）

- 值為 true 的開關（如 PINCH_ZOOM、DOJO_BROWSE、GRAPHICS_SMALL_BUFFER、WORLD_MAP_CITY_LIST_DEFAULT、V66 的 vacateDeadPosts 以外 true 項）。
- 只是 `=== false` 或 `!flag` 判斷式（BattleRoster、UiSfxTable、LineagePagesView）。
- 非布林資料常數（如 STAR_COUNT=0、LONG_STREET_BG）。
- generals.json 的 isExclusive:false 屬資料屬性，不是開關。

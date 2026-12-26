# 1228-a 出包前驗收（雲端 D 線）

對象：0c9126ce8。沒有 Cocos 編輯器：畫面、實機轉向、瀏覽器都沒有實看；「實跑」指 Node 替身。

| 項目 | 判定 |
|---|---|
| ① 單挑完整流程 | 可出（建議修 3 點、待確認 2 點） |
| ② 大地圖流亡標記 | 可出（2 個既有顯示瑕疵，其中頭像空白已出補丁） |
| ③ 十頁字級 | **不可出**：雜貨鋪收購／雜貨鋪／地點偶遇三頁跑位（既有問題，補丁已出） |
| ④ 載入幕 60 秒上限 | 可出（「先不打」後舊流程續跑的待確認項已出補丁） |

補丁（依序 git am，底 0c9126ce8）：docs/patches/gate-1228a-fixes.patch，三筆各自獨立。
疊上補丁後：tsc -p tsconfig.test.json 0 錯；全套 22871 過／1 紅（清單對不到 lobby_hall_map_preview_lite.png，底上就有）／4 略過。
三面板只用替身驗過幾何，出包前請在瀏覽器開一次。

---

## ① 單挑完整流程

對象：wt-l，0c9126ce8。沒有 Cocos 編輯器，畫面與實機轉向沒有實看。
實跑：既有單挑／代打／轉向相關 25 檔定向測試 154 通過、0 失敗；另寫臨時測試（勝算抽樣、避戰、代打切換），跑完已刪。
路徑省略前綴 assets/scripts/。

| 項目 | 判定 | 依據 | 位置與說明 |
|---|---|---|---|
| 1 我方發起 | 可出 | 既有測試＋讀碼 | battle/runtime/BattleGeneralDuelFlow.ts:243-295。走到敵陣前問一次；選避戰後本場不再問（程式註解明寫，屬設計） |
| 2 敵將叫陣 | 可出 | 既有測試＋讀碼 | 同檔 :266-271。第 3 回合起、勝算達 40% 且 AI 願意，一場一次 |
| 3 拒絕 | 可出 | 實跑 | 同檔 :326-333。我方避戰：士氣 0→-5、攻擊 35→33.25，兵力與主將生命不變；敵方拒絕走同一段。舊的「攻擊／生命減半」程式已不存在 |
| 4 被擒 | 可出 | 既有測試＋讀碼 | 同檔 :598-625、:643。斬將／脫逃失敗記一次被擒 |
| 5 結算與勝算 | 可出 | 實跑 | core/systems/DuelOddsEstimate.ts:58。7 組數值×兩種先手、各 3000 場，顯示與實際差最多約 2 點。大喬光環在避戰後照常套上 +20（battle/shared/TallyPassive.ts:398，僅讀碼＋既有測試） |
| 6 轉向 | 可出 | 僅讀碼＋既有測試 | 戰場不重載場景；結算在演出前同步完成，takeDuelChoice 以 id 擋重複；手機版面重建插在彈窗下層；平板直拿有轉橫遮罩。未實機驗 |
| 7 代打／手動 | 可出（有窄窗問題） | 實跑＋讀碼 | 無重複出手、無卡住、彈窗開著會擋住代打鈕。見下方第 1 點 |

不擋出包（建議修）
1. 代打已決定、尚未出手的 1.5 秒內關掉代打，單挑仍照代打的決定結算（可能是接受，主將可能被擒）。實跑確認。battle/views/TurnFlowManager.ts:695-705。重現：代打開、暫停提示關 → 出現「自動代打：與X單挑」→ 1.5 秒內按代打鈕停止 → 照樣開打。修法：排程回呼裡先看 isAutoPlayActive，已關就改開彈窗。
2. 單挑直接結束戰鬥時，_onDuelReply 仍會播「我方回合」橫幅與音效（TurnFlowManager.ts:782-786；僅讀碼）。修法：battleEndAnnounced 時提早 return。
3. 語系檔還留著舊處罰文案（battle.duel.challenge.hint、duel.reject_penalty、we_reject／they_reject），程式已不引用，玩家看不到。新鍵 17 個四個語系都沒補，zh-TW 靠程式內預設字顯示正常，en／ja／zh-CN 會看到繁中。

待確認
A. 手機上單挑彈窗字很小。battle/views/DuelChallengeFallback.ts:168-186 只放大按鈕、不放大字與卡片；依 812x375 換算，標題約 10px、避戰代價提示約 7.6px、卡寬約 194px（僅讀碼推算）。自動暫停提示窗有按螢幕放大（AutoPausePrompt.ts），兩者不一致。請實機看一眼；若看不清，比照 autoPausePromptLayout 放大。
B. 大喬親衛有「士氣不降」，但避戰扣士氣照扣（BattleGeneralDuelFlow.ts:328；moraleNoDecrease 只在 TallyPassive.ts:227 生效）。原描述是「敵方扣士氣效果不生效」，避戰算不算需定案。

---

## ②～④

路徑：工作樹 wt-l（頭 0c9126ce8）。「實跑」＝Node 替身，不是 Cocos 引擎或瀏覽器。臨時測試已刪。

## (A) 大地圖流亡標記
狀態（讀碼）：勢力有州座、該州有城、且全圖沒有任何城屬它（core/world/ExiledLords.ts:13-28），且該州恰有一座州城（ExiledMarks.ts:33-45）才畫在原城旁；收復任一城或州城資料不符就隱藏。直橫都畫。
重複/殘留（實跑）：節點依序重用；清空、換清單、setGeo(null) 後多的節點都 active=false，沒有重複或殘留。
字色（讀碼）：深墨字＋白瓷框 2px（ui/world/WorldMapCityLayer.ts:697-705）。實際觀感待確認（無編輯器）。
既有瑕疵（非本批）：
1. 小頭像首次可能空白：refreshFaces 只補州牌，不補流亡標記（WorldMapCityLayer.ts:214-219；指派在 :717）。實跑：頭像載好後呼叫 refreshFaces，流亡頭像仍是 NULL。要等下一次重畫才出現。底板拿掉後，畫面只剩偏右的「流亡」兩字。修：refreshFaces 也走訪 _exileNodes（記 nationId），clearFaces(:221-224) 也清它。
2. 橫式縮放後大小可能不更新：setDetail 只有城名顯示組合改變才 _rebuild（:262-268、:433-437）。實跑：zoom 2→3，節點 scale 維持 0.5。修：setDetail／setLabelBoost 後呼叫 _syncExileHeads()。
另：world.map.exile.tag／origin 四語系都沒有鍵，英日文介面顯示中文（既有）。

## (B) 十頁
十頁＝圖鑑 Album、城卡 CityCard、城池名單 CityList、雜貨鋪 Grocery、偶遇 Encounter、掛單看板、收購 MarketSell、上架 PlayerList、店面小玩法 ShopGame、街頭小事 StreetEvent。

### 不可出：三頁跑位（實跑替身算座標；建議瀏覽器開一次確認）
重現：手機直拿 390×844（設計 1080×2337，畫面 x 為 ±540、y 為 ±1168）。
1. 收購：生活圈→雜貨鋪→「雜貨鋪收購」。openMarketSell 沒把根節點移到左下（ui/life/cocos/LifeProtoScene.ts:5591-5600；看板 openListingBoardNode 與馬廄都有移）。整張卡偏到右上：賣 1 個 x=759..868、全賣 888..1007、離開 838..1007，全部超出右緣 540。橫拿（±1168）：離開 x=1814..2179，也在畫面外。玩家賣不了，也按不到離開。
   修：建節點後加 root.setPosition(-this.w/2, -this.h/2, 0)。
2. 雜貨鋪：GroceryShopPanel.ts:76-135 的座標按「中心錨點」寫，節點實際是左下錨點（LifeUiKit.newUiNode）。根節點在畫面中心；底板佔右上（直式 x 0..648，超出 540）；分頁與商品名畫在底板左外側（x -194、-175）；標題、訊息列超出右緣；遮罩沒設尺寸（100×100）。關閉鈕仍按得到。
   修：根節點移到左下，面板置中，子節點改用左下座標（或該面板節點改中心錨點）。
3. 偶遇：LifeEncounterPanel.ts:71-110 同型。直拿時 720 寬面板 x=540..1260，整塊在畫面右半外，選項鈕 540..1180 超出；橫拿時 3 顆選項 y=-260..-36，落在底板（0..460）下方外面。修法同上。

### 字級與可點區（實跑＋讀碼）
- 圖鑑、城名單、城卡：直 390×844、橫 844×390（及 1080 級）最小字 12.4～13 CSS px，可點最小 44～51，鈕不重疊、不出畫面。唯一：名單直式長兵糧字串估寬 123>121（估算偏寬，可忽略）。
- 城卡 CITY_CARD_NEW_DEFAULT=false（coreux/CityCardEntry.ts:16），玩家看不到。
- 掛單看板：直橫皆在畫面內、34 單位≈12.3 CSS px。上架、掛單的熱區彼此不重疊（讀碼）。
- 未達標（不擋出包，但與「手機字級放大」不符）：偶遇內文 20～26（7～9 CSS px）、街頭小事內文 20～26、店面小玩法說明/狀態/結算 20～28，都沒放大。
- 生活頁部分鈕高仍不到 44 CSS px（偶遇選項 23、街頭小事 20、雜貨鋪列鈕 19、看板橫式 30）；熱區下限 44 是「設計單位」≈16 CSS px（LifeLayoutMetrics.ts:3），這批沒改。

## (C) 載入幕 60 秒
通過：
- 到時一定出現「重試／重新整理」，是原生 DOM、最高 z-index，引擎卡住也按得到（index.ejs；現有 CoverDeadline 測試實跑通過）。
- 重試＝location.reload 真重來；重新整理加 fresh= 參數、保留原查詢字串（實跑）。讀檔逾時視窗兩顆鈕都整頁重載，不再等同一個 promise（LobbyScene.ts 的 _waitSaveLoadRetry）。
- 連按只是重複 reload（實跑）；晚到成功會 done() 收掉面板，不會多進場一次。
- 沒有 web-mobile 範本：build-templates 只有 web-desktop；原生版與編輯器預覽無上限（讀碼）。

待確認（讀碼＋DOM 替身）：直拿手機進戰場→按「先不打」。
- _dismissed 使下一幀 _apply() 放行 waiter（battle/views/BattleRotateGate.ts:_apply），舊的 BattleScene.start() 在離場中繼續跑（BattleScene.ts:246-257，沒有 isValid 檢查）。
- 之後若在已銷毀的節點上丟例外（例如 :774 HUD 等 15 秒逾時），catch 會呼叫 coverDeadline.fail()。fail 不需先 arm，done 之後仍會彈面板（實跑：done→fail→面板 1）。結果是大廳上蓋「載入花了太久」，只能重載。
- 沒實跑到 start() 是否真的丟例外。
- 建議：await waitForLandscape 之後若已按先不打或 !this.isValid 就 return；catch 改為 if (this.isValid) coverDeadline.fail()。

未涵蓋（對照 cover-no-timeout.md）：
- 大廳：換場 loadScene 成功即 done（LoadingScene.ts:1867），LobbyScene start 內的掛載／預抓／新手 openingFirst 不在 60 秒內，仍只有原本那段 45 秒看門狗。
- 抽卡 _gachaPullPending、BattleUIBridge 兩處無逾時 await（非載入幕）。
- SaveReloadFailOverlay 刻意不可關。
- 已涵蓋：啟動頁、中繼載入場景、戰場載入、讀檔逾時視窗。

## 獨立覆核

三頁跑位另由沒看過過程的子代理試著推翻：三項皆「成立」（靜態推算，未實機）。雜貨鋪是超出右／上緣，並非整頁出界。

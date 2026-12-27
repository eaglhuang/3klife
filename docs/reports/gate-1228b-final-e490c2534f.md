# 1228-b 最後頭 e490c2534f 驗收

**結論：可出**（接續開關維持預設關）。沒有引擎、瀏覽器、真機；畫面重疊是座標推算。

## 出包前
1. 出包要帶 origin/pkg/1228-a4b 的二進位圖（約 33 個；雲端頭只有 .meta）。
2. `npm test` 驗收閘門紅：編碼檢查 assets/scripts/core/systems/ResourceManager.ts 非 ASCII 545，上限 523（前版 516）。縮註解或調 tools_node/encoding-integrity.config.json。閘門其他項目單獨跑都過。

## 測試
tsc 0。全測（66b22e12fb）23696 過、6 紅：雲端缺圖類 5（含圖清單過期）＋翻譯分片政策 1（比對基準指定 a7d55c6ccf 才紅）。
e490c2534f 只多 encounters.json 與一支測試，相關 34 條過。

## 打開 firstYearRework（first-year-flip-1228b.patch）
**可以打開**：補丁套得上；新檔走到第二年春第一堂課，每季存讀檔未重複領獎；合成舊檔 5 份在開關開／關下零差異；FirstYear 測試 155 過。
仍缺（舊缺口，不擋）：夜襲後少主不入籍、除夕團圓未做。

## 建議修（不擋）
- 直拿大街小劇場「跳過」壓到右上返回鈕（34x13，上安全區 59 時 34x25）。修法：LifeSlotSkip.storySkipRect 的 bh*2.4 改 bh*3（改後避讓未驗）。環形選單與跳過鈕的避讓清單也沒有返回鈕。
- 聽書次數推定離開大街歸零（讀碼，LifeProtoScene.ts:712、5962）。
- a4b 的「培育、入學頁開著收所有提示」換成只收大廳要聞，請確認是有意。

## 接續開關：打開前要修
1. 「再戰」不等結算落盤就清暫存，窄窗內關頁整場遺失（BattleScene.ts:1199）。前次已報，未修。
2. 再戰載入中或失敗時，本場景被判「另一分頁接手」，再按被擋；回大廳重進可解（BattleResumeSession.ts:119、BattleScene.ts:1197-1203）。兩項都另有代理覆核。
3. 仍要在引擎＋真機做一次中斷接回。

---

## 附：merge
## 1228-b 最終頭 66b22e12fb 併錯／a4b×接續驗收（獨立）
### 結論：兩個開關維持關閉＝程式碼可出，但有條件 1；接續開關要打開前先修 2～4。
### 擋出貨／條件
1. 雲端分支缺 a4b 的 33 個圖檔（hall-bleed 8 jpg、虎符 theme、lite 立繪、大街 Q 頭等；.meta 在、本體不在；逐檔見 mg/br.txt 的 UNMERGED）。出包必須帶 origin/pkg/1228-a4b 的二進位檔。
### 只在接續開關打開時（已用臨時測試重現 3/3 紅，測試已刪）
2. 前次缺口未修：「再戰」不等 recordBattle 落盤就清暫存（BattleScene.restartBattle:1199 `this._resume?.settle()`）。落盤前關頁＝接不回、該場戰果遺失。
3. 新缺陷：再戰載入丟錯後，本頁永久自判「被另一分頁接手」。原因：新 Recorder(rematch) 先寫分頁鎖，丟錯時 this._resume 仍是舊的。阿米免費重打「載入失敗再按」會被擋、跳錯誤提示。
4. 同根因：再戰載入進行中 takenOver=true（此時再觸發再戰／極速決戰會跳「另一分頁接手」）。修法：started 前就換 this._resume，失敗時還原分頁鎖。
### 併入核對
- fix2／fix3／fix4／A④ v2：新增行逐行比對，全部在頭裡；fix2 缺的 7 行（canQuickResolve 一組、呼叫行）是被 fix3 的 isStillOwner／blockIfTakenOver 取代，非遺失。
- a4b（tip ca97c71f55，含培育院貼圖兩筆）：戰鬥、貼圖歸還的改動在；除上列圖檔外未見整支漏併。
- 要人確認（不擋）：a4b 的 holdsLobbyToasts／TOASTS_HELD（培育、入學頁開著收「所有」提示）不在最終頭；改成 1228-b 的 TOAST_HOLD_LOBBY（只收大廳要聞）。像是有意取代，但行為不同。
- 其餘 br.txt 差異抽查為後續改寫（返回鈕換 UiBackButton、借圖改 borrow*、規則號 40→44 等）；逐行集合比對看不出順序錯置。
- 沒併的支：指定清單裡沒有整支沒併的（a4b 只缺二進位檔）。
### 常數
- RULE_VER=44；差異裡沒有 SAVE_VERSION 改動。BATTLE_RESUME_DEFAULT_ON=false（預覽可 ?battleResume=1，公開版忽略）；first-year-flow.json firstYearRework=false（僅預覽旗標可開）。
### a4b×接續（讀碼）
- 「先不打」：在建 Recorder 之前就返回，不清暫存、不掛鎖、不扣次數；下次大廳 check() 會重置 pending 並再問。OK
- 轉橫等待：coverDeadline hold/resume 成對；戰功 8 秒與代打都在轉橫之後才開始。OK
- 代打順序：揭幕→continueResumedBattle→才開代打；載入失敗走整頁重試，不會重複重播。OK
- 單挑：接回時代打未開，只出一個手動窗，不經自動暫停窗；開代打後不代答、不停擺。OK（讀碼，無實機）
- 貼圖×再戰：SceneBackground 換新後才 destroy 舊圖再 release。Board/Spine 未做實機驗證。
### 測試
- tsc（tsconfig.test.json）0 錯。接續／轉橫／代打／全頁閘門／規則號相關 16 檔 125 過 0 敗。
- 全測未完成：兩次（420 秒、330 秒）逾時、沒有結果，不能宣稱全綠。出貨前請補跑。

## 附：ui
## 1228-b 最終頭 66b22e12fb：UI／釋放驗收

### 結論：不可出（1 項擋，改座標即可）

#### 擋出貨
1. 直拿大街小劇場「跳過」壓到右上返回鈕。
   - 390x844：返回 x338-382／y53-97；跳過 x240-372／y84-144，重疊 34x13 css。
   - 瀏海（上 59）：返回 y65-109，重疊 34x25。橫拿不重疊。
   - 位置出處：LifeSlotSkip.storySkipRect，LifeStoryHost.ts:599 照此擺；沒避返回鈕。
   - 建議：直拿跳過的上緣改到「安全區上＋6＋44＋8」以下。

#### 建議修（同一根因，未實機確認）
2. 直拿返回鈕整顆在頂欄下方：頂欄高 52.5，手機安全區下限 47，鈕在 y53-97。
   環形選單避讓 ringFixedRects 只避頂欄（到 y56.5），跳過鈕避讓 slotSkipBlockedRects 也沒列返回鈕；
   選單鈕可能蓋到返回鈕。建議兩處都加返回鈕矩形。

### 第三節其餘（座標計算）
- 金錢、地名：已左移讓位，不重疊。地名欄寬 390 直拿 166、844 橫拿 383。
- 信箱、找人鈕（右下往上疊）、送禮列（底部）：不重疊。
- 時段徽章、府庫條與返回鈕座標重疊，但玩家模式兩者都隱藏（hidePrototypeChrome／showMoneyFor），不算。

### 第四節培育院釋放：通過（真 ResourceManager＋假引擎計數）
- 直橫各進出三次：6 張段背景、籤筒每次關閉後持有 0、貼圖已放。
- 掛上後第 0～13 步就銷毀（晚載）：背景與籤筒都歸還。
- 共用圖：別處直接 addRef 的同張背景、管理器別的持有者，關培育院後都還在。
- 新的 autoReleaseTexture 只有 UiSceneHub 三處用，其他畫面預設行為不變（只減計數），引擎／大廳的圖不受影響。
- 子頁返回：關院再開會重新載入；子頁同圖走 BigImageCache，自己有 addRef。引擎延後釋放的時序無法在此驗。
- 理論邊角（現在碰不到）：道具還在載就銷毀，releaseByTag 與晚到回呼會各扣一次；
  目前沒有別處用管理器持有 lot_tube。

### 第五節
- 送禮列轉向收起：有（LifeProtoScene relayout 前 closeStreetGift）。
- 演出一次一段：有（LifeRingAct playing）。舊段直接收掉、不跑它的 onDone。以上兩項只讀碼。

### 全測（背景，pass 23696／fail 9）
- 3 紅是 ZzT_mg（別人的臨時測試，跑完時檔案已不在），不計。
- 缺圖類 4：HallFullBleed、LayoutPlaceholderSize、StreetResidentHeadArt、TallyPanelUi。
- 非明顯缺圖 2，出貨前請主機確認：GeneralArt「清單過期」；I18nPermission「zh-TW 分片鍵被非管理者改」（依 base ref）。

## 附：content
## 內容驗收（66b22e12fb，對 a7d55c6ccf）
結論：玩法面沒找到擋出貨；有一個驗收閘門紅燈要先處理。

### 出貨前處理
1. `npm test`（run-acceptance）紅：編碼檢查 ResourceManager.ts 非 ASCII 545，基準 443＋容許 80＝523。
   前版 a7d55 是 516（過），本版超標。縮註解或調 tools_node/encoding-integrity.config.json 基準即可。
   紅了之後後面的檢查沒跑到。

### 不擋
2. 聽書每季 3 次只記在大街場景記憶體（LifeProtoScene.ts:712 consumeCounts、:5962 listenStory）。
   讀碼推定：離開大街再進就歸零，可重複領說書經驗（每次 +2）。學府舊有同樣寫法，本版茶館新增一處。未在真引擎驗。
3. I18nPermission 1 紅：zh-TW.json 的分片管理鍵（battle.tutorial.turn_limit 等）被非管理者改；流程權限問題。
4. 16 個新鍵不在 zh-TW 總檔（抽查 7 個都有程式內中文後備＋i18n-requests）；en/ja/zh-CN 會不會顯示中文未逐一驗。

### 通過
- 第一年開關：data/first-year-flow.json firstYearRework=false，出貨為關；主線 FirstYearWalk 等測試仍全過。
- 黃巾／夜襲可勝、非必敗（自寫代打，六種主將參數各 12 種子、軍糧 0、隨行輪替）：
  黃巾寨血 90 與 150 皆 72/72；夜襲 90 為 66/72（敗的是同一顆種子）、150 為 72/72。
  （夜襲帶隊固定趙雲，主將參數對結果影響小。手動亂打未測。）
- 敗後遞增有上限 150；敗場由本季戰敗日誌數出，不加存檔欄位。
- 夏冬玩法：開關關／非第一年新流程時聽書規則回 null；卡片指引只是文字＋「前往」，不擋推進季節的條件；
  存檔欄位沒有新增。冬天年禮只是提示，沒有發獎。
- A④ 開關關：recordBattle 直接走原流程，_holdSaves 不壓；存檔呼叫點同舊版（多一層 async，僅微任務差）。
  臨時測試：關時手動存＋結算共 2 次、同號重打不再存；開時漏放到期必補存、結算丟例外後可存、同號併發後可存。
- 未成年酒類：MinorDrinkGaps、MinorTeaLines、AdultGate、LineAge 類測試過；新增邀酒句有茶版或在第一年略過名單。
  未另做全資料掃描。
- en/ja/zh-CN 的鍵在 zh-TW 都有（0 缺）。

### 測試範圍
- FirstYear／BattleResume／SeasonStory／Minor／Year1／AdultGate／I18n 等 52 檔：360 過 1 紅（第 3 點）。
- 全量單元測試 420 秒逾時未跑完，不能當全綠。
- 臨時 tests/ZzV_* 已刪。工作樹裡另有別人的測試行程在跑（非本次所開，未動）。

## 附：flip
## 第一年開旗標出貨驗收（e490c2534f + first-year-flip）

### 結論：可出（未找到擋出包問題）
範圍：無畫面、真服務層實跑；沒點真 UI；戰鬥代打（「輸」＝撤退）；部分步驟代走（交友結算、手藝結算入口、大街相遇只換畫面殼）。

### 實跑結果
- 新存檔：第一年春→第二年春第一堂課走通；秋黃巾、冬夜襲未勝擋換季，「前往」可重開，撤退 8 次／3 次後仍可打。
- 存讀檔：每個季節點 save→load 各兩次，再補播首年卡。名冊、銀兩二次讀檔不變，首年目標各只領一次；歲末卡一次；換季鈕連點只走 1 季。
  （讀檔後第一次銀兩增加＝尚未結算的目標獎勵，只入一次。）
- 名帖被彈窗名額擠掉（上輪問題）：已修。目標鈕=letters，按下可重開名帖。
- 舊存檔（必查）：以旗標關生成舊開局 5 檔（一年1季、打過黃巾城郊、秋、冬、三年），同一亂數與時鐘分別用旗標關/開讀入，
  各換季 5 次＋出征一次。比對 rework 判定、關卡、主將、可出戰、名帖、彈窗上限、目標條、訪客、劇情卡、資源、年齡、彈窗與 toast：**零差異**。
- tests/FirstYear*.test.ts：155 過 0 敗。

### 不擋出包（已知或未驗）
- 冬夜襲贏後少主不入籍、除夕團圓/新年願望未做（舊缺口；本次名冊 16→16）。
- 舊檔若停在開場中途（名冊空），開旗標後會走六少年開局（isReworkSave 對空名冊回 true，設計如此）；讀碼判斷，未實跑。
- 舊存檔比對是合成檔，不是玩家實檔；培育/學府進行中的舊檔未涵蓋。
- 未驗：畫面排版與點擊、大街進出大廳透明復原、中途戰鬥接續（預設關）、輸後寨血 +60 的數值平衡。

### 紀錄
out/fin/flip-walk.log、flip-reload.log、flip-letters.log、old/。臨時測試 tests/ZzW_walk 已刪。

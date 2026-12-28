# 假消息出征倍率：戰前估算與說明（預覽旗標 ?falseIntel=1）

本包 `false-intel-estimate-r16b.patch` 疊在 `city-tribute-r16`＋`rumor-lapsed-r16` 之上。 合併後 12 套件全過（IntelLoop 12）；本包順帶修掉 rumor-lapsed 測試的一個型別錯。

## 原本就有的
- 倍率（信了 ×0.8、識破 ×1.15）在 `assets/resources/data/world-stage/intel-purchase.json` 的 `rumor`，實際結算已接好（GameSession.rumorEnemyFactor → CampaignDeps.enemyFactor → autoResolveBattle），資料檔沒改。
- 缺的是：出征確認窗沒有敵方兵力估算；放假消息的說明沒寫倍率。

## 這次補的
- 新增 `rumorEnemyFactorOf()`（IntelService）：結算（GameSession 的 getter 改呼叫它，沒動換季邏輯）與按鈕說明讀它；估算吃的是和結算同一個 `enemyFactor`。
- 新增 `enemyEffectiveTroops()`（RivalNations）：自動結算與估算共用，戰場規則與結果不變。
- 出征確認窗：旗標開時多一行「敵方有效兵力約 N」，有假消息時加「（假消息 ×倍率）」。此數是浮動（0.8～1.2）前的值。
- 放假消息確認窗內文帶花費與兩個倍率（新鍵 `ui.intel.false_body_factor`，舊鍵 `ui.intel.false_body` 不再使用）。
- 申請檔：`i18n-requests/false-intel-estimate-r16.json` 與 `.translations.json`。
- 測試：IntelLoop 加「預設關時沒有任何新行為」與「旗標開三處同倍率」；CoreUxCampaign 加估算行與各尺寸版面；CoreUxDiplomacy 的申請檔比對清單加入本次申請檔。
- 沒加存檔欄位、沒動 SAVE_VERSION 與主翻譯檔。

## 測試
- 25 個聚焦套件共 179 條全過（IntelLoop 11、IntelShop 15、CoreUxCampaign 8、CoreUxDiplomacy 11、LobbyRivalWire 8、I18nMissingKeys 4、UiSelfDrawGuard 4、IterableSpreadGuard 3 等）。沒跑全套。
- 臨時 tsconfig 型別檢查：沒有 TS2304/TS2552，改到的檔沒有錯誤；其他檔的既有錯誤仍在（沒和基底逐條比）。臨時檔已刪。

## 沒驗的
- 沒在 Cocos 預覽實看畫面；放假消息內文變長，彈窗換行效果沒看。
- 測試環境 PREVIEW=false，「旗標開」是照 campaignHostOf 的接法在測試裡掛上倍率，網址旗標到畫面的整段沒實跑。
- 舊的 RivalDiplomacyController 沒接倍率（正式畫面沒有引用它，只有測試用）。

## 提案：取得 false_intel_channel 的新路徑（只寫不做）
現況只有 DIP_ALLIANCE_NEIGHBOR 的 B_ALLY_BOUGHT_SECRET：菁英難度、要抽到 BOUGHT（權重 35/100）、情報 100、且大成功，很難拿到。

### 甲：偽造書信（ESP_FORGED_LETTER）高情報分支
在 B_ESP_FORGED_LETTER_HIGH（情報 70 以上，「把假信放進對方的文書箱裡」）的大成功加解鎖。
- 利：題材最貼；普通難度、不靠連鎖，玩家碰得到；只改一個任務資料檔。
- 弊：可能太早到手；假消息的成功率與花費目前是暫定值，早拿到會放大它的影響（每季每勢力一次、200 銀）。大成功實際機率沒量過。

### 乙：細作網（ESP_SPY_RING）策反分支
在 B_RING_SECRET、B_RING_FULL_SMALL 的大成功，和既有的 double_agent 一起給。
- 利：「策反的人替你傳假話」很順；目前沒看到 double_agent 有其他用處，順便讓它有實際回報。
- 弊：只能由連鎖任務進來、菁英難度、情報 80～100，仍偏難，對「拿不到」的改善有限。

### 建議
先做甲（只放大成功），上線前量一次大成功機率與平均第幾季拿到；若嫌太早，再改成情報門檻提高或只走乙。

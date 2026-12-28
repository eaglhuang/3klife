# 第二台手機登入同一帳號（20261228-1601；基底 fbad04cdd9＋r13＋rule）
## 實測（只有這些）
- LoginSaveGate 新測（含 6 回覆×8 本機＝48 組）、SaveAutoResolve、四守門：34 過 0 失敗。
- tsc -p tsconfig.test.json：0。全套沒跑；沒有實機、沒有連任何伺服器。
## 現在的實際行為（以下全是讀碼推論；路徑省略 assets/scripts/）
先講結論：遊戲沒有「登入帳號」這一步，第二台手機會直接開新局。
1. 場景啟動只掛標題，沒有登入：ui/scenes/LoginScene.ts:38-63、110-141。
2. 點任意處→進大廳，不問伺服器：ui/core/TitleScreenBinder.ts:36-89；LoginScene.ts:190-195。「帳號」鈕開的是手動備份／匯入（LoginScene.ts:136）。
3. 大廳只讀本機存檔：ui/scenes/LobbyScene.ts:1319、1986-1993；core/managers/GameSession.ts:13032-13045。
4. 新手機沒存檔→視為新玩家、掛開場：LobbyScene.ts:2008-2009、1325-1329、6230-6241。
5. 開場直接開新局並存檔：ui/core/LobbyOpeningPanels.ts:330；ui/core/DestinyOpeningController.ts:257-275。
## express（server/）
- 客戶端預設沒有伺服器位址＝不送（core/systems/SyncManager.ts:114 起；core/managers/CloudSaveSync.ts:72-74）。
- 就算有設：玩家代號是寫死測試值（SyncManager.ts:114）；開機不拉雲端存檔（CloudSaveSync.ts:64-70 只記基準），pull 只在衝突時用。
- 第一台同步成功後伺服器換金鑰（server/src/sync.ts:141-146），第二台拿預設值會被拒（155-163）：不蓋、也接不回。伺服器資料在記憶體（38-48），重啟即清，之後新局可能寫入。
## server-cf
- 沒設位址＝單機（core/api/remote/GameApiEndpoint.ts:20-29）。倉庫內沒看到設定正式位址。
- 有設：讀檔或存檔後才訪客登入（ServiceLoader.ts:522-535；ServerLink.ts:237-240），帳號綁裝置代號（AuthSession.ts:78-109；server-cf/src/auth/AuthService.ts:55 起）→第二台是另一個帳號。
- 伺服器有 auth/link（AuthService.ts:134），客戶端沒呼叫；save/pull 客戶端只取版本號（CommandUploader.ts:34）；整份存檔從不上傳 save/full（RemoteApiAdapter 沒有被建立）。
## 正式版走哪套
- 判斷為預定 server-cf（有 production 部署流程）；wrangler.toml 的資源 id 是佔位值。實際有沒有部署、建置時有沒有注入位址：查不出。
## 規則對照
| 規則 | 結果 | 缺什麼／現況 |
|---|---|---|
|1 先問再進|不符|沒有詢問，直接進、直接開局|
|2 接回雲端|做不到|沒有跨機帳號；沒有登入後拉檔接回|
|3 明確沒有才新帳號|不符|以「本機沒檔」當新玩家；綁定沒接上|
|4 連不上顯示重試|不符|不問就開局；沒有重試畫面接登入|
|5 離線照玩|符合（本機部分）|本機優先；但沒有「此帳號」標記|
|6 訪客備份再接回|做不到|沒有帳號登入、訪客備份接線|
|7 伺服器擋|不符|server-cf 只擋 A 級欄位與落後水位（do/PlayerAuthority.ts:653-675）；express 只比錨點|
|8 不提供重新開始|不符|設定頁有重開（ui/dev/SettingsAboutModal.ts:62-63）；讀檔失敗可放棄重來（LobbyScene.ts:1998-1999）|
## 本次交付（沒接呼叫端）
- core/storage/LoginSaveGate.ts：回覆 6 種×本機（此帳號玩過／訪客／別帳號，全空＝空）→接回／備份再接回／新帳號／重試／照玩本機／hold。
- tests/LoginSaveGate.test.ts。伺服器擋只寫設計與 G1～G11 案例（design 第 3 節），server 沒動。
## 待裁
- 只有別帳號進度時登入（現 hold）。
- 已玩過裝置遇伺服器錯誤／格式壞（現照玩、不上傳）。
- 伺服器說沒有但本機玩過（現照玩本機、不開新局）。
- server-cf 只有命令沒有快照，算不算「有進度」（建議算）。
- 帳號用什麼身分；舊題見 design 第 7 節。
- SaveAutoResolve 的重開分支已過時，不同遊戲編號現回 hold，接線前要改。

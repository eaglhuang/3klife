# 全螢幕遮罩／載入幕有無硬上限（讀碼盤點，HEAD 58a6f27c4）

1. 最危險：戰場載入。任一 await 不回來，畫面全透明、只剩進度條，沒有重試鈕（輸入閘門 90 秒放行，但畫面仍看不見）。
2. 中繼載入場景（preloadScene／loadScene）與網頁啟動頁：回呼不來就永遠停住，沒有按鈕。
3. 大廳只有「舊玩家掛面板」那一段有 45 秒保底；之前的步驟與新手開場路徑沒有。
4. 讀檔逾時視窗有「重試」鈕，但重試等的是同一個卡住的 promise，也沒有「重新整理」。
5. 有上限或有可按出路的遮罩共 13 個（清單在最後）。LobbyScene 轉向遮罩依指示略過。全部依讀碼，未實跑。

「沒出路」指遊戲畫面上沒有可按的東西；網頁版仍可手動重新整理。路徑相對於 assets/scripts。

## 表格（危險度高到低）

| 檔案:行 | 遮罩 | 什麼情況永久卡住 | 玩家有沒有出路 | 建議修法 | 把握度 |
|---|---|---|---|---|---|
| battle/views/BattleScene.ts:216、251-784 | Canvas opacity=0＋進度條＋輸入閘門 | start() 裡多個 await（loadData、loadSkills 等 Promise.all、createGeneral、loadDamageFonts、warmupCritical…）沒有逾時；底層 resources.load 回呼沒來就停住。catch／finally 只在 settle 後執行。BattleStartupInputGate 的 90 秒只解輸入，不還原 opacity | 沒有。SceneLoadProgress 只在丟錯時才長出「重新載入」。攻城戰此時主將壽命已扣（:231 註解） | start() 加看門狗（進度無前進 N 秒就 SceneLoadProgress.fail()，比照大廳） | 高（程式沒有上限）；實際掛住機率待確認 |
| ui/scenes/LoadingScene.ts:1831、1862；core/managers/SceneManager.ts:45 | 中繼載入場景＋進度條 | preloadScene 或 loadScene 回呼永遠不來（網路掛住）。只處理 error。語系那段有 3 秒上限，沒問題 | 沒有 | switchScene 起算看門狗，onProgress 時重置，逾時呼叫 fail() | 高 |
| build-templates/web-desktop/index.ejs:19-80；ui/scenes/LoginScene.ts:122、165 | 啟動底圖 web-boot-backdrop＋「正在啟動遊戲」字 | (a) 引擎下載掛住 (b) 非圖形類啟動錯誤只把字改成「請重新整理」，不給鈕 (c) title-screen 的 showScreen 一直不 settle，_finishWebBoot 不會呼叫 | 只有 WebGL 失敗有「再試一次」鈕，其他沒有 | index.ejs 加總逾時（例如 60 秒未收到 3klife-boot-ready 就顯示重試鈕）；非圖形錯誤也給鈕 | 高 |
| ui/scenes/LobbyScene.ts:1130-1310（1188、1280、1283）、5918 | 進度條／黑畫面／「整備中」提示 | 45 秒看門狗只在 :1283 `_setLobbyHidden(true)` 才啟動。更早的 _mountOpeningPanels、prefetchScreenSpecs，以及新手 openingFirst 整條路徑掛住時沒有保底；開場演完後停在 LobbyLoadingHint | 沒有（丟錯才有重新載入鈕） | 看門狗移到 start() 開頭，涵蓋 openingFirst（只出鈕、不蓋開場） | 高 |
| ui/scenes/LobbyScene.ts:1648、1665、1783 | 讀檔逾時 ConfirmModal | IndexedDB 卡住。重試沿用 _saveLoadInFlight，原 promise 不 settle 就每 15 秒再跳一次 | 有「重試」鈕但可能永遠無效；沒有重新整理鈕 | 第二次逾時起加「重新整理」（同 _askDestinyRollRetry） | 高 |
| ui/dev/SaveReloadFailOverlay.ts:22-35；LobbyScene.ts:1748（save-load-reload-fail，buttons 空） | 「請重新開啟遊戲」全螢幕擋板 | 換存檔後重載失敗。刻意設計成不可關（避免舊記憶體蓋掉新存檔） | 只能自己關掉重開 | 可加「再試一次重新載入」鈕，不提供繼續玩 | 高（刻意行為） |
| battle/views/BattleRotateGate.ts:95、_apply | 戰鬥中「請把手機轉橫」整頁 | 直拿平板且轉向鎖住。開打前有「先不打」，開打後按鈕隱藏 | 轉橫才行。全域轉向遮罩的「仍要繼續」會讓它收起，但戰鬥中是否按得到待確認 | 戰鬥中也給「仍要繼續」 | 中；可達性待確認 |
| ui/components/ToastMessage.ts:117-199 | BlockingOverlay「排序中」 | blocking 模式沒有逾時，只靠 HIDE_TOAST。全專案找不到送 blocking:true 的呼叫端 | 目前不會出現 | 刪掉，或加逾時 | 中 |

### 同型但不是遮罩（順帶看到）

- LobbyScene.ts:10728-10764 `_gachaPullPending`：抽卡路徑裡的 await 不 settle，抽卡鈕之後按了沒反應（tapGuard 8 秒會放，這個旗標不會）。
- battle/views/BattleUIBridge.ts:2516、2568：援兵改判前的 loadBloodlineRuleTables／story.trigger、敵將遺言的 loadJson 沒有逾時，卡住時結算窗不出現。

## 有上限或有可按出路（13 個，不列細節）

1. TapGuard 忙碌鎖／換場鎖（8 秒）
2. 大廳掛面板黑底 scene-load-block（45 秒後出重新載入鈕，僅限該段）
3. 抽宿命池重試視窗（第二次起有重新整理）
4. 奧義 cut-in（載入逾時、佇列任務上限、點擊跳過）
5. UltLandingFx（真實時間保底＋點擊）
6. FirstDefeatReinforcementOverlay（計時結束＋點擊）
7. EnemyLastWordsStage（閒置自動下一句＋跳過）
8. UiTenPull（跳過鈕）
9. GachaTenPortraitFx 開獎閃光（tween 結束或點擊）
10. 結義儀式 OathRitual（排程＋點擊跳過）
11. BondCeremonyView（跳過鈕＋領獎畫面）
12. AcademyTrainFxLayer（點擊跳過）
13. BattleStartupInputGate 本身（90 秒；畫面仍黑的問題見表格第 1 列）

未計入：一般有按鈕的彈窗（ConfirmModal、單挑邀請、自動暫停、結算窗、OutingPanel 開獎等）。WorkMiniGame／Herb／Tea 小遊戲由 update 計時結束，節點停用時的出路**待確認**。UiStatus 的 screen 型載入遮罩本身沒有逾時，但目前只找到 inline 呼叫端。

tween 全停：全專案沒找到全域 Tween.stopAll()，這條未發現實例。

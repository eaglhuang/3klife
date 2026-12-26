## 結論（3b0d763b4f，獨立查核，只查不改）
1. 「幕府大廳」三塊板不是沒刪掉的舊節點，它就是**現行大廳 lobby-hall-screen 的橫式版面**（軍務／外交牆、內政／人脈牆、許願祭壇都寫在版面 JSON 裡）。任何橫式進大廳都會看到。
2. 「新舊疊在一起」：教學框（OnboardingTutorialHost）開著時轉向，設計解析度與教學框跟著換，大廳本體不重建、重載被延後，舊方向的大廳畫在新方向畫布上（已用真程式碼模擬重現狀態）。
3. 把握度：1 高（版面檔＋截圖吻合）；2 機制高、實拍畫面對應中等（沒有 Cocos，沒看到畫面）。
4. 建議：(a) 橫式版面刪兩面牆／祭壇／標題牌，並先補橫式的任務入口；(b) 大廳亮著時，不能重載就不要換設計尺寸，或讓教學框開著也能重載（步驟存在 session）。只修 (b) 使用者在橫拿仍會看到幕府大廳。

## ① 路徑、節點、銷毀者

### 「幕府大廳」與三塊板的來源
- `assets/resources/ui-spec/layouts/lobby-hall-screen.json:152`、直式 `lobby-hall-screen.layout.portrait.json:162`、重複檔 `lobby-hall-screen.layout.json:152`：節點 `LobbyHallScreen_div_8`（hall-title）的寫死文字。
- 三塊板：同檔 `section_1`（wall-left）、`section_2`（wall-right）、`div_61`（altar）。直式版面 `active:false`（牆、div_63 祭壇三格），橫式是開的。
- `assets/resources/i18n/zh-TW.json:1130` `UI_HALL_TITLE`（四語都有）。版面沒用這個鍵；只有 tests/HallStrings.test.ts:57 斷言它。
- `assets/scenes/*.scene`、prefab：查無「幕府」（含 \u 轉義）。
- 牆內任務由 `LobbyScene.ts:6982 _refreshLobbyHallWalls` 填真資料。

### 各路徑
| 路徑 | 建什麼 | 誰銷毀 | 兩份並存 |
|---|---|---|---|
| 進大廳 | `LobbyScene.ts:6621` 掛 LobbyHallHost（`9706 _mountPreviewScreenHost`，同名節點重用）；`6643` 新 binder；`1431 _openLobbyHall` | 換場景由引擎；showScreen 重建時 `_destroyBuiltChildren` | 靜態看沒有 |
| 直↔橫（大廳閒置） | `OrientationSceneReload.ts:188` 防抖後 `OrientationManager.ts:134` switchScene 整場景重載；大廳不就地重建（`UIScreenPreviewHost.ts:319`） | 引擎銷毀舊場景（沒模擬到） | 照設計沒有 |
| 直↔橫（教學框開著） | 閘門 `LobbyScene.ts:7216-7262` 放行換尺寸（`OrientationManager.ts:102`）；只有教學框就地重建（`4515 rebuildOnRotate`）；重載記 pending | 大廳舊版面沒人動 | **版面方向錯置**：舊方向大廳＋新方向教學框 |
| 戰鬥回大廳 | `LobbyScreenRetention.ts:34` 停放整棵宿主，`LobbyScene.ts:9714` 取回、不重建，只換新 binder | 取回的舊子節點保留；人群／粒子／光束／map-owners／skip-bar 有按名去重 | **☰ 鈕疑似兩顆**：`LobbyMoreButton.ts:31` 只看自己的 `_root`，不查同名子節點（靜態閱讀；stub 跑不動，沒模擬到）。只在宿主沒被轉向重建時 |
| 大街回大廳 | 大街是蓋上去的層，大廳不重建 | — | 沒有模擬到 |
| 學府回大廳 | `returnToLobbyHall`（`10864`）→ `_openLobbyHall` 只重新亮出 | 學府宿主設 inactive | 靜態看沒有 |
| 背景切回 | 只有 `BuildUpdatePrompt.ts:56` 比版本，不建大廳 | — | 沒有 |

## ② 五次轉向模擬
方法：臨時測試（已刪）用真的 `OrientationController`、`OrientationSceneReloader`、`LobbyScene._installReloadGate`、`UIScreenPreviewHost._watchOrientation`；`showScreen` 改成只記錄建的方向，場景重載只計次。

| 情境（起始直拿） | 大廳就地重建 | 重載要求 | 第 1／3／5 轉（橫） | 第 2／4 轉（直） |
|---|---|---|---|---|
| 大廳閒置 | 0 | 5 次 | 重載 | 重載 |
| 教學框在上（開場中或已結束，結果相同） | 0 | 0 次 | 畫布橫、教學框橫、**大廳直**，pending | 回到一致 |
| 信件（不就地重建）在上 | 0 | 0 次 | 尺寸按住直式（letterbox），不錯置 | 一致 |

起始橫拿對稱：教學框在上時第 1／3／5 轉＝畫布直、**大廳橫（幕府大廳三塊板）**。

數量：大廳宿主、背景、底欄在單一場景內各只建一次（同名重用；本模擬大廳 build 次數＝1）。彈窗只放了教學框一個。**實際節點樹份數沒有模擬到**（需要引擎建版面與銷毀場景）。

### 對照實拍
- 橫圖左（底欄「任務」、祭／圖小鈕）＝直式建的大廳放在橫畫布，與模擬起始直拿第 1 轉吻合。
- 直圖第二張（軍務／內政兩牆重疊、底欄「內政」、幕府大廳牌）＝橫式建的大廳放在直畫布，與起始橫拿第 1 轉吻合。左下暗紅「出征／武將」推測是底下城池層（CityHubHost）露出，未證實。
- 大廳怎麼變成橫式建的（推論）：橫拿時教學框一關，`LobbyScene.ts:7322 附近 _tickRotateGate → flushPending` 補做重載成橫式；教學下一步又跳出，轉回直拿就卡住。或該輪本來就在橫拿進大廳。

### 修法注意
- 刪橫式牆之前：橫式底欄「內政」展開城池子選單，直式「任務」才開任務榜（`LobbyScene.ts:6627-6635`）；牆是橫式的任務入口，要先補。
- 要一起改：`LobbyHallScreenBinder` setWall／setAltar／SIDE_NODES、LobbyHallLayout／HallStrings 等測試。
- 建議守門測試：版面與 i18n 不得含「幕府大廳」；教學框開著轉五次，每次「大廳建置方向＝畫布方向」。現有 `OldLobbyRemoved` 只擋 lobby-main-*，所以全綠也抓不到。定向跑 OrientationSceneReload／HallRotateGate1226／OldLobbyRemoved／OrientationRemountAfterLoad／OrientationRebind：43 過 0 敗。

## ③ 同類病（靜態閱讀，皆未模擬畫面）
- 根因是「閘門放行換尺寸時，只要求最上層會重排，底下的大廳不管」。`LobbyScene.ts:7254-7259`：任何會就地重建的整頁（武將、商城、學府、任務類）開著時，底下大廳都停在舊方向；頁面全蓋時看不到，半透明彈窗或透明底就露出。關掉後 0.3 秒內 flushPending 重載。
- 武將頁：`GeneralListComposite.ts:241,317` 自己 remount，但條件含 `node.active`，關著不重排，下次開啟要靠 show 路徑判方向（未逐行證實）。排行榜 `LobbyLeaderboardComposite.ts:55` 有在 show 時比對。
- 商城：`LobbyShopPanels.ts:76 rebuildOnRotate`，重建後用 refresh 畫回；未見殘留。
- 學府：`rebuildWhileReloadDeferred`（`LobbyScene.ts:9738-9739`）＋redraw；有多支轉向測試（本次未跑）。
- 大街：版面自算直橫，入口鈕 `LifeStreetEntry.ts:177` 就地換位置；未見「首次才藏」問題。
- 大地圖：`WorldMapEntry.ts:60` 重用同一面板；面板內未找到轉向處理，是否錯位未知。
- 「只在首次開啟時藏起來」：`_createStage` 關掉 npc-sample-* 是在 binder 裡做的，宿主若就地重建而 binder 沒重建，樣本名牌會回來。目前大廳宿主只有在離開 LobbyScene（停放期間進戰場鎖橫）才會就地重建，回來會換新 binder。

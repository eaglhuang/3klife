不可出：(1) 大廳上開著確認窗時轉手機，整面遮罩蓋住 8 秒（確定重現，本次補丁新增的遮罩造成）；(2) 新手教學開著時轉向現在會重載，紅顏／子嗣通知永遠消失（本次補丁把教學框排除出閘門造成）。

標記：【執行】＝實際跑過；【讀碼】＝只看程式。容器沒有 Cocos，畫面、引擎建版面、銷毀場景、實際疊層順序都沒看到。
路徑基準：assets/scripts/。Scene＝ui/scenes/LobbyScene.ts。

## ① 直橫來回五次【執行】
方法：臨時測試（已刪，備份 out/ZzVerifySim.test.ts.bak）。用真的 OrientationController、OrientationSceneReloader、LobbyScene._installReloadGate／_coverForRotation／_hallHostNames、createRotationCover；時鐘、存檔、換場、畫布節點是替身（重載＝換一個全新畫布與 LobbyScene 物件）。SceneReloader 以外的 LoadingScene 沒跑。起始直、橫各做一次。

| 情境 | 結果 |
|---|---|
| 閒置 | 每轉重載一次，大廳方向＝畫布＝裝置，無殘留遮罩；遮罩約 0.5 秒 |
| 教學框開著 | 同閒置（5 次重載） |
| 信件開著（UiPopup:openingLetter） | 不重載，設計尺寸按住原向（letterbox），不錯置；關信後一次重載 |
| 俘虜彈窗（替身設成不就地重排） | 同信件 |
| 確認窗開著 | 畫布轉、大廳停舊向（關窗才重載），遮罩蓋在窗上，見 ③ |

大廳宿主、背景每個場景各一份（替身只建這兩個節點，不能證明真引擎版面份數）。底欄在版面 JSON 內只有一份 dock【讀碼】。真的會就地重排的彈窗（紅顏、許願等 rebuildOnRotate）開著時，設計尺寸跟著轉、底下大廳停舊向到關窗（Scene:7170-7180、7197-7199，補丁前就如此）【讀碼】。

## ② 入口（直橫同一套）【讀碼】
| 功能 | 入口 → handler | 綁定／可見 |
|---|---|---|
| 任務榜 | 底欄第三格 dock-domestic → Scene:6597 _openHallBoard | binder:215 綁定；紅點 Scene:7099 |
| 進行中任務條 | UiRunningBar → onRunningMission Scene:6619 → _openHallDetailById:6402 | binder:511-514；0 件時隱藏；最多列 3 件（MissionReactionCards.ts:113），原橫式兩牆各 3 件，其餘從任務榜看 |
| 任務反應卡 | HallMissionReportStack（連鎖字仍在 :204） | 不依賴牆 |
| 行動路由 | HallMissionActionRouter.planHallMissionAction，由詳情窗走，未改 | 測試在全套內通過 |
| 許願 | 左側「祭」鈕 LobbyPortraitHud mountPortraitHudIcons → Scene:7103-7108 _openWishAltar:4240 | 掛載 Scene:6639。祭壇原本直接顯示的巡次／倒數／插槽狀態，大廳上不再看得到，要點進去；wishDot 沒給，沒有亮點 |
| 內政 | ☰（Scene:6638、7330）→ 更多 → ACTION_OF domestic（LobbyCoreUxModel.ts:17-19）→ _runCityHubAction → _openDomestic | MoreMenuModel.ts:43 |
| 招賢館 | ☰ → recruitHall → _openRecruitHall | 同上 |
| 沙盤 | ☰ → sandtable → _onClickOpenSandtable:6214；勢力圖另有「圖」鈕與 sandbox 節點（binder:218） | 同上 |
| 太守府 | ☰ → governorHall → openGovernorHall:5249 | 同上 |
| 監獄 | ☰ → prison → _openPrisonCell:8161 | 有俘虜後才出現（MoreMenuModel.ts:91） |

刪掉的測試（牆列 4 條、祭壇 3 條、splitWallNodes／牆點擊 2 條、連鎖列標記 1 條、淡金框 1 條）守的都是被刪的元件；沒找到現行功能因此失守。新手獎勵提示在任務榜仍有（Scene:7083），連鎖字在詳情仍有（MissionDetailPresenter.ts:251）。
提醒（推算，未看畫面）：短橫屏手機任務條（RunningBarLayout.ts：y=302 起、高 44css、幾乎整寬）與左側「圖」鈕（約 y=355～501）重疊約 25 css px。任務條原本只在直屏用。

## ③ 遮罩會不會永遠不消失【執行】
沒有找到永久黑畫面：Scene:7196 有 8 秒 scheduleOnce 保底，全專案沒有 unscheduleAllCallbacks。切背景時引擎排程暫停，回來後續算（讀碼推論，未模擬）。但有多條路會黑滿 8 秒：

| 情境 | 最長遮罩 |
|---|---|
| 300ms 內轉回／存檔中轉回／狂轉（每 200ms、700ms） | 0.1～0.6 秒 |
| **確認窗開著轉一次** | **8 秒**，之後大廳仍是舊向 |
| **stale-tab 強制重新整理窗開著轉一次** | **8 秒**（蓋住唯一的重整鈕） |
| 存檔慢 20 秒／失敗／卡死 | 8 秒 |
| loadScene 沒發生（reload 無效） | 8 秒 |
| 轉向後 300ms 內跳出確認窗 | 8 秒 |

確認窗原因：Scene:7162-7164 有帶 to 時把 ConfirmModal 從名單拿掉 → decideHallRotation 回 switch → 7174 蓋遮罩；但重載端 canReloadNow 不帶 to，確認窗仍擋住，重載不會來。遮罩掛在畫布最後一個子節點並吃點擊，玩家看不到也按不到確認窗。LobbyScene 有十多處 showConfirmModal。
前提：ConfirmModal 轉向自建（ConfirmModal.ts rebuildOnResize）由 canvas-resize 下一幀觸發，早於 150ms 防抖後的遮罩，所以遮罩在上；這個先後是讀碼推論，實機未驗。
修法方向：拿掉確認窗之前先記 hasConfirm，有確認窗就不蓋遮罩（蓋遮罩條件要跟 canReloadNow 一致）。
另：_builtOrientation 在元件建構時取值（Scene:7186），與 start() 的 markOrientationBuilt 之間若剛好換向會反掉，窗口極窄，未重現。
新增的 HallOneOnly1227c 沒有真的建出遮罩（scene 沒有 node，Scene:7193-7194 直接 return），8 秒情境沒有測試守。

## ④ 重載會不會丟東西
- 教學步驟：不丟。存在 session，重載前 save（OrientationManager beforeReload）【讀碼】。
- 信件：信開著時不重載【執行】，已讀進度在存檔。
- **紅顏／子嗣通知：會丟**。新局宿命轉蛋後通知存在 LobbyOpeningPanels._pendingBeauty／_pendingStarterYouth（ui/core/LobbyOpeningPanels.ts:92-93、261-265），教學沒看完不發（:135）。補丁前教學框擋住重載；現在 Scene:7213 排除它，轉一次就重載、新實例是空的。【執行】真的 mountDestiny＋onStarted 後 pendingBeauty 有值、新實例 toasts=[]，舊實例會發出通知（子嗣欄位同一段程式，替身名冊沒觸發，屬讀碼）。人物仍在名冊，只是通知沒了。修法：比照 chronicleCarry 做跨場景保留，或有待發通知時算 flowBusy。
- 同一改動讓 _isHallSafeToReload（Scene:7218）在教學中回 true，新版重整提示也可能在教學中跳出【讀碼】。
- 佇列中的事件窗／換季彈窗：_isHallFlowBusy 仍擋重載【讀碼】。進場日報重載後不重彈（PostBattleQuietGate.ts:53），未讀季報會補開。

## ⑤ 型別與全套測試【執行】
- npx tsc -p tsconfig.test.json --noEmit：exit 0。
- I18N_BASE_REF=fef2435631 npm run -s test:unit：22583 過、1 敗、4 略過。唯一紅是 lobby_hall_map_preview_lite 清單（已知可接受）。紀錄 out/unit-1227c.log。

沒改產品程式、沒 commit／push／切分支；臨時測試已從 tests/ 刪除。

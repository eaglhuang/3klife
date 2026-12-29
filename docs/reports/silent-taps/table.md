# 點了沒反應：只讀掃描（部分，未完成）

底：cloud/v66-r59 = c1282c30。只讀，未改程式。素材以 `git show c1282c30:<path>` 讀取。
狀態：**未完成**。兩位 lite-reader 都用完回合上限，各只交出部分結果；大部分範圍未查（見最後一節）。

## 條目（依常見度排序，目前 7 條，未達 15 條目標）

| # | 檔:行 | 什麼情況會碰到 | 玩家看到什麼 | 建議一句修法 | 碰禁改檔 |
|---|---|---|---|---|---|
| 1 | `ui/mission/MissionDetailScreen.ts:194`、`:149–152`（_openConfirm） | 武將或任務的出發鈕是 disabled（kind 'off'），仍呼叫 _openConfirm；confirm 為 null 即直接 return | 按鈕文字寫了原因（無人可派、糧草不足），但點擊沒有任何回饋 | disabled 時點擊補 SHOW_TOAST，沿用 LobbyMissionDetailDialogComposite 的做法 | 否 |
| 2 | `ui/mission/MissionDetailScreen.ts:291`（側邊鈕 re-scout／wait） | 按鈕 disabled 時仍呼叫 _act | 未查（onAction 實作在上層） | 先確認上層 onAction 有無回饋，無則補 toast | 否 |
| 3 | `ui/components/NurtureHubPage.ts` 約 110–125（回呼 else 分支）；`ui/core/NurtureHubModel.ts:130–132`；`ui/kit/UiSceneHub.ts:406–417` | 點培育院「敬請期待」段（inert 入口），nurtureHubActionOf 回 null | 無反應；段上有「雲霧施工中」狀態字，屬弱回饋 | inert 入口點擊時 showUiToast | 否 |
| 4 | `ui/life/cocos/GroceryShopPanel.ts` 約 217–218（renderSell） | 賣出頁點到不可賣的傳家物（sellable 為 false），該列沒掛 TOUCH_END | 按鈕灰、寫「不可賣」，點了無 toast | 不可賣列點擊時 emit SHOW_TOAST 說明原因 | 否 |
| 5 | `ui/world/WorldMapPanel.ts:1323–1332`（_pickAt 的 province 分支） | 點州牌，州城名單功能預設關，且該點沒有可畫的城，只 break 後 _hideCard | 什麼都沒有，像死點 | 名單關閉且無城時給一句 toast，或開州的概覽卡 | **是**（ui/world/*） |
| 6 | `ui/world/WorldMapPanel.ts:1316–1317`（frontier 分支） | 點邊疆部族剪影，_openFrontierCard 回 false 時直接 break 收卡 | 無反應 | 開卡失敗時補一句 toast | **是**（ui/world/*） |
| 7 | `ui/core/HallMissionActionRouter.ts:47–48`（case 'wait'） | 任務詳情「等待」鈕。planHallMissionAction 回 {kind:'wait'}，ui 內無消費者，可能是死碼；實際路徑在 LobbyScene.ts 約 7246（未讀） | 若實際走該路徑則無回饋 | 確認實際路徑後補一句 toast | 路由檔否；**LobbyScene 是** |

## 續掃第一批：大街（底 c1282c30，唯讀）

| # | 檔:行 | 什麼情況會碰到 | 玩家看到什麼 | 建議一句修法 | 碰禁改檔 |
|---|---|---|---|---|---|
| 8 | `ui/life/cocos/LifeProtoScene.ts:2504`（pickCityPerson 的 `if (!a) return;`） | 在「在城人」列表點一人，但 actors 裡找不到該 id（列表先 close() 才 onPick） | 列表關掉，什麼都沒發生 | 找不到時 toast 或重刷列表 | 否 |

- 邊緣、已排除：`LifeProtoScene.ts:5783–5845`（onBuildingTap 的工坊／故事／交易分支，店內無在場武將時只剩離開鈕）。面板 body 已有台詞，依規則排除，僅供參考。
- 已排除：5785 拖曳保護；5787–5789 打烊提示（有字）與面板已開防重入；LifeCityPeopleList 拖曳門檻；LifeFindButton（只轉發 onTap）。
- `ui/coreux/CivilianStreetLayer.ts`、`StreetTalkLayout.ts`：無點擊處理，不適用。

## 續掃第二批：武將頁與人物檔案（底 c1282c30，唯讀）

| # | 檔:行 | 什麼情況會碰到 | 玩家看到什麼 | 建議一句修法 | 碰禁改檔 |
|---|---|---|---|---|---|
| 9 | `ui/components/GeneralPickerSheet.ts:92–95`（對話框 TOUCH_END）；呼叫端 `DomesticScreenBinder.ts:150`，recommendId 於 `DomesticMainModel.ts:342–345` 計算 | 選到灰圈不擅長者（tier 1），且名單中沒有未 blocked、tier 比他高的人（例如名冊只剩一人、或高圈者皆 child-only）。此時 recommendId 為 undefined，只回 alone 台詞（`DomesticGovernorView.ts:165–173`、`DomesticMainModel.ts:343`） | 點對話框沒有反應、沒有提示（GeneralPickerSheet.ts:92–95 的 `if (id)` 守衛） | 無推薦對象時點擊補一句提示，或不掛監聽 | 否。**常見**：正常流程即可碰到。未查：`_whoOutPicker` 分支（DomesticMainModel.ts:349 起）與 MissionDetailModel.ts:172 是否有同類邏輯 |
| 10 | `ui/components/GeneralListComposite.ts:1165–1166` + `core/RetirementFlowController.ts:105–115`（退役「下一位」） | 只有一位可退役時，selectNext 循環回自己 | 畫面不變、無提示，還會清掉已選的媒介與接收 | 候選不足 2 人時按鈕標灰或 toast | 否 |

- 邊緣、排除：`GeneralListComposite.ts:1171–1172` + `RetirementFlowController.ts:83–100`（「接收：無」「媒介：無」）。無子嗣時按下沒變化，但「無」字本身算說明，排除。
- 已看過、沒有新條目：MentorCardDetailController（純狀態，無點擊）、HallDetailActionStates（停用原因已有文字）、GeneralDetailChromePresenter 其餘分支、GPS 格子與關閉、GLC 排序與篩選鈕。

## 續掃第三批：任務與出巡（底 c1282c30，唯讀）

| # | 檔:行 | 什麼情況會碰到 | 玩家看到什麼 | 建議一句修法 | 碰禁改檔 |
|---|---|---|---|---|---|
| 11 | `ui/mission/MissionHallScreens.ts:53` 與 `:73`（openRunning 回 false）；呼叫端 `MissionBoardScreen.ts:132` 的榜上「進行中」列熱區 | 點榜上進行中列時，任務渲染後已非 ACTIVE，或 getDetail 失敗（`MissionBoardModel.ts:152` 回 null）；openRunning 回 false，呼叫端忽略回傳值。機率低 | 點了沒反應 | 回傳 false 時 toast，或改走 openDetail 後備 | 否 |

- 已排除：TodayThreeTasksCard 列點擊（列只在 item 存在時 active）；MissionBoardScreen `_openTab`（有鎖頭圖示）；ExtremeTaskPanelController（c1282c30 無點擊綁定）；TodayThreeTopRow、MissionCardView、MissionBoardPresenter（無點擊綁定或無提早 return）；LobbyPortraitMissionList:126–127（會關閉並 onPick）；LobbySeasonPanels onTodayThreeItem（:190–206，有 toast 或 showLockReason）。
- 掃描狀態：三批已完成。範圍內的候選檔已全部查過，未查的只剩 Lobby 與 world、禁改檔，以及 AcademyMobile* 等禁改檔。

## 已排除

- `ui/mission/SandtableTerritoryComposite.ts:84`：列已有「已放置」等 StateLabel 回饋，不成立。
- `GeneralDetailChromePresenter.ts:509`：按鈕不可見時才 return，不成立。

## 未查範圍

- 大街：CivilianStreetLayer、StreetTalkLayout、LifeProtoScene onBuildingTap 其餘分支、LifeFindButton、LifeCityPeopleList。
- 大廳：LobbyEntryButtons、HallStageCrowd _onBodyTap、LobbyHallScreenBinder accept／decline。
- 武將：GeneralPickerSheet、GeneralListComposite。
- 任務：TodayThreeTasksCard、ExtremeTaskPanelController、quest 相關上層 handler。
- 培育：AcademyMobile*（禁改，未讀）。
- 勢力圖：faction／territory 其他檔、MentorCardDetailController、HallDetailActionStates。
- 來源：第 1、2 條與第 5、6 條來自後半範圍 reader（武將、任務、勢力圖）；第 3、4、7 條來自前半範圍 reader（大街、大廳、培育）。兩位都未交完整清單。

## 備註

- 禁改檔（LobbyScene、AcademyMobile*、ui/world/*）的條目只列出，不建議直接改，需 T 另裁示。
- 本表是部分結果，不能當作完整清單；下一步需要補派 lite-reader 續掃未查範圍（需要新的回合預算）。

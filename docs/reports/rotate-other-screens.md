# 其他畫面的直橫轉向查核（1228-a 頭，只查不改）

| 畫面 | 嚴重度 | 要不要修 | 誰 | 依據強度 |
|---|---|---|---|---|
| 生活圈子面板（店面小玩法、料理、雜貨、出售、作品、城圖、各 LifePage） | 高 | 要 | 請隊長指派 | 僅讀碼（大街放行有模擬） |
| 學府各頁（沒有直版的宿主／未登記會重畫的頁） | 中 | 建議 | 本機學府組 | 閘門模擬＋僅讀碼 |
| 版本圖鑑（上面另有框轉向時） | 低中 | 建議 | 請隊長指派 | 僅讀碼 |
| 底下大廳停舊方向（名冊／詳情／商城／大街蓋著時） | 低（蓋住） | 根因一起修 | C | 閘門模擬；遮蔽性讀碼 |
| 排行榜、大地圖單獨開著不轉 | 低（整體一致，只是不轉） | 產品決定 | 請隊長指派 | 閘門模擬 |
| 名冊、詳情、商城、大街本體 | 無明顯病 | 否 | — | 閘門模擬＋僅讀碼 |

路徑省略 `assets/scripts/`。

## 模擬範圍
`scratchpad/out/rot-probe/probe.ts` 用真的 `decideHallRotation`、`mayApplyHallOrientation`，只驗「放行換尺寸或按住舊版」。「哪些畫面會重排」的名單是我照程式手填的。沒有模擬節點樹、重排、畫面像素；下面的 (a)(b)(c) 除放行與否外，全部僅讀碼。
「按住」＝舊設計尺寸 letterbox（`ui/core/OrientationManager.ts` holdDesign），整體一致、不錯置。

## 規則
`ui/scenes/LobbyScene.ts:7165-7198`：最上層會自己重排就放行（`ui/core/ScreenOrientationTier.ts:53-58`），下層不管。大廳本體重載延後，關頁後補做。

## 武將
| 畫面 | (a) 自己重排 | (b) 底下停舊方向／看得到嗎 | (c) 上面有框轉向 |
|---|---|---|---|
| 名冊 | 會：`ui/components/GeneralListComposite.ts:241,311,317` | 大廳；看不到（`:144` 底色 alpha 255、`_fillScreen :326` 撐滿） | 會 remount |
| 詳情（新畫面） | 會：`ui/mission/MissionScreenBase.ts:155-156`、`GeneralDetailScreen.ts:384` | 大廳與舊 DS3 層；看不到（`MissionScreenBase.ts` _beginPage 全版鋪 #1c130e） | 會重畫 |
| 詳情舊層（按「更多」露出、裝備頁） | 沒有直版；靠整頁縮放 `LobbyScene.ts` _tickRotateGate＋`ui/core/PortraitScaleFit.ts:65` | 單獨露出時按住（模擬） | 縮放會跟著父尺寸重算，沒看到停舊方向 |
| 贈禮窗、人物關係（UxPage） | 尺寸變會重畫 `ui/coreux/UxPage.ts` | 未登記放行，開著時按住 | 跟著重畫 |
| 選將抽屜 | `ui/components/GeneralPickerSheet.ts:116` | — | 跟著重排 |
| 排行榜 | `ui/components/LobbyLeaderboardComposite.ts:50` | 單獨開著按住（模擬） | 收得到 changed 就 remount |
| 關係圖 | `rebuildOnRotate` `LobbyScene.ts:5313` | 大廳（遮蔽性未查） | 會重建 |
| 版本圖鑑 | 有直版但沒掛 `rebuildOnRotate`（`ui/scenes/lobby/LobbyRecordsPanels.ts:50`） | 開著按住 | **停舊方向** |

## 學府（本機學府組）
- (a) 會重排：研習新頁、大考分配、置換、事件、階段回顧（markWidePage：`AcademySessionPage.ts:445`、`AcademyFinalAllocOverlay.ts:103`、`AcademyReplacePage.ts:32`、`AcademyEventPage.ts:52`、`AcademyProgressReviewPage.ts:30`）。入學頁有 SIZE_CHANGED 重畫（`AcademyEnrollPage.ts:48,68`），但沒登記放行。
- 舊版宿主：只有 `rebuildWhileReloadDeferred`（`LobbyScene.ts:9738`），閘門的 `_hostRebuildsOnRotate`（`:7153`）不認它，所以單獨開著時按住（研習已模擬）。
- (b) 寬頁放行時大廳停舊方向；學府底版全版（academy.ux.page.bg 四邊 0，skin 透明度未驗）。
- (c) 上面有會重排的框時放行：有直版的宿主會重建；**沒有直版的宿主**（多數 academy-*，只有 enroll／interrupt／midterm／progress-review／support-formation 有）不重建，`_tickRotateGate` 又跳過 UIScreenPreviewHost。橫拿掛載、轉直時可能被裁切。
- 競爭、祭典、獎勵等其他 coreux 頁未逐頁確認。

## 大街、生活圈各鋪
- 大街本體：`ui/life/cocos/LifeProtoScene.ts:907` 登記，`:5808-5828` 依尺寸重排（換底圖、人物、面板、slotSkip；信件關掉重開）。大廳停舊方向，被大街蓋住（僅讀碼，全版不透明未逐層驗）。
- **子面板掛在大街節點下，閘門仍放行，但上列重排清單不含它們**：`LifeShopGamePanel.ts:150-162`（open 時量一次父尺寸）、料理鋪 `LifeProtoScene.ts:5479`、雜貨 `:4865`、出售 `:5581`、作品 `:2549`、城圖 `:2581`、婚姻頁 `:3058`。這些檔搜不到 SIZE_CHANGED／canvas-resize。預期：底下大街轉了，面板停舊尺寸；半透遮罩（alpha 150，`LifeShopGamePanel.ts:58`）下看得到兩個方向疊在一起。
- 例外：練手藝面板（`LifeSkillPracticePanel.ts:313`）、玩法說明卡（`LifeHowToCard.ts:60`）會跟著重排。
- (c) 同上。檔頭只有 PROG 編號，沒寫組別。

## 大地圖
- (a) 面板會重排：`ui/world/WorldMapPanel.ts:398-406`（lateUpdate 量尺寸）→ `:702`；底色不透明 `:709-711`。
- 但沒登記放行，單獨開著時轉向按住舊版（模擬）。修法是登記 markSelfRedrawing，需連季末演出層、城卡一起驗。
- (c) 上面有框轉向時會跟著重排。

## 商城
- (a) `ui/scenes/lobby/LobbyShopPanels.ts:76` rebuildOnRotate，shop-choose 有直版。
- (b) 大廳停舊方向；ShopBackdrop 四邊 0（skin 透明度未驗）。
- (c) 會重建。舊版 shop-main-screen（沒有直版）若被啟用，行為同學府沒直版的宿主。

## 大廳轉向根因（C）
放行條件只看最上層。建議改成「所有看得到的層都能重排才放行」，或放行時對下層補重排。只修最上層判斷不會讓生活圈子面板好轉（它們在大街節點內部），那要各面板自己聽 SIZE_CHANGED。

# 首次掛載方向誤套：全專案面板清查（第二版，未完成）

- SHA：447e590adcbc683c59f3b6e4c69f3d27c75580a8（cloud/v66-r58）
- 判準：
  - ① 有 *.portrait.json 變體或 *Fit.ts，依方向改高度或字級／位置
  - ② 方向判斷在首次掛載當下可能還沒定（預設直式、看偏好而不是實際視窗）
  - ③ 切回橫式時沒有還原原值
- **全部只讀碼，未實機。** 所有分類、y 值與「會不會誤套」都是靜態推算，以實機為準。
- 確定誤套只有 AcademyInterruptFit（T 表示已在 r59 修；本表未驗 r59）。
- 範圍：AcademyInterruptFit／AcademyInterruptView 別人在修，只列出不分析。
- 清單來源：`git ls-tree -r --name-only 447e590a…`，*.portrait.json 43 份、*Fit.ts 14 個。
- 狀態：**未完成**。第二輪兩位 lite-reader 皆中途停止（A 報告 portrait 1–22 與 Fit 1–7 的大部分；B 報告 portrait 23–43 的 21 份，其中 9 份未細查，Fit 8–14 只查 TodayThreeCardFit 與 TodayThreeTasksCard）。未完成項目列在下方「未完成」段，不視為已驗。

## 機制（只讀碼）

- `UISpecLoader.ts:467–477` `loadFullScreen(id, orientation=landscape)` 依 screen 規格的 `layoutPortrait` 選版面。
- `OrientationRegions.ts:133` `pickLayoutId`：只有 orientation==='portrait' 且畫面宣告 layoutPortrait 才換版面。
- `OrientationManager.ts:119` `peekOrientation()`：管理器未安裝時回 landscape；開機預設會安裝 auto 偵測，所以實機首次掛載通常為真實方向（此點是推論，需實機）。
- `UIScreenPreviewHost.ts:252` 取方向；`:319–326` 方向變化時重建，切回橫式有還原（推定，未逐行核）。
- `ResultPopup.ts:66` 寫死 `loadFullScreen('result-popup-screen')` 走橫式預設。
- `CompositePanel.ts:132` `layoutOrientation ?? peekOrientation()`。

## 版面清單結果（已查部分）

| 版面 | 檔:行（主要） | 首次方向來源 | 還原 | 分類 | 優先項 y（確認／關閉鈕） |
|---|---|---|---|---|---|
| academy-enroll-main | UISpecLoader.ts:467 | peekOrientation（自動偵測） | 有 | 安全 | — |
| academy-interrupt-main | 同上（只列出，別人在修） | 同上 | 有 | 安全 | Confirm yTop 1690 h177 |
| academy-midterm-main | 同上 | 同上 | 有 | 安全（貼底） | MidtermConfirm 1747+170=1917 < 1920，畫面內 |
| academy-progress-review-main | 同上 | 同上 | 有 | 安全 | Confirm 底距 36，畫面內 |
| academy-support-formation-main | 同上 | 同上 | 有 | 安全 | Confirm 錨點 90.5%，約 y1738，畫面內 |
| bloodline-mirror-loading-main | 同上 | 同上 | 有 | 安全 | 無錨點，未確認按鈕 |
| bonding-setup-main | 同上 | 同上 | 有 | 安全 | BtnCloseBond yTop 48 |
| clan-shrine-main | 同上 | 同上 | 有 | 安全 | 未找到關閉鈕名稱 |
| destiny-opening-main | 同上 | 同上 | 有 | 安全 | 卡片 h1500 置中約 y210–1710；卡內按鈕未細查 |
| destiny-shop-main | 同上 | 同上 | 有 | 安全 | BtnCloseDestiny yTop 62 |
| domestic-main | 同上 | 同上 | 有 | 安全 | BtnClose yTop 34 |
| gacha-pull-result | 同上 | 同上 | 有 | 安全 | close yTop 40 |
| general-list-main | 同上 | 同上 | 有 | 安全 | 未找到關閉鈕 |
| general-version-gallery-main | 同上 | 同上 | 有 | 安全 | BtnCloseGallery yTop 36 |
| hall-board-main | 同上 | 同上 | 有 | 安全 | BtnClose yTop 40 |
| honor-wall-panel-main | 同上 | 同上 | 有 | 安全 | BtnCloseHonorWall yTop 48 |
| initial-showcase-main | 同上 | 同上 | 有 | 安全 | BtnShowcaseNext 底距 24，畫面內 |
| lobby-city-hub-main | 同上（另 LobbyHallScreenBinder 改位，未查完） | 同上 | 有 | 安全（未完） | — |
| lobby-deck-select-main | 同上 | 同上 | 有 | 安全 | BtnDeckClose yTop 404 |
| lobby-hall-screen.layout | 同上 | 同上 | 有 | 安全 | 無命中 |
| lobby-lead-select-main | 同上 | 同上 | 有 | 安全 | OpenSortieButton 底距 40 |
| lobby-leaderboard-main | 同上 | 同上 | 有 | 安全（待確認） | BtnClose 無錨點 |
| lobby-mission-detail-dialog-main | UIScreenPreviewHost.ts:252 | peekOrientation | 推定有 | 未完成細查 | — |
| lobby-officer-hud-main | 同上 | 同上 | 推定有 | 未完成細查 | — |
| lobby-officer-page-main | 同上 | 同上 | 推定有 | 未完成細查 | — |
| lobby-ranking-board-main | 同上 | 同上 | 推定有 | 未完成細查 | — |
| onboarding-tutorial-main | 同上 | 同上 | 推定有 | 未完成細查 | 確認鈕未找到，未算 |
| opening-intro-main | 同上 | 同上 | 推定有 | 未完成細查 | 未算 |
| opening-offer-main | 同上 | 同上 | 推定有 | 安全 | 卡片 720 高 vCenter，橫式 1080 內 |
| prison-cell-main | 同上 | 同上 | 推定有 | 畫面壞但可用 | PrisonRow5 top 1200 超過 1080（非確認鈕） |
| prison-choose-main | 同上 | 同上 | 推定有 | 畫面壞但可用 | ConfirmPanel top 964 與按鈕重疊；取消／確認 bottom 40 仍在畫面 |
| prisoner-disposal-main | 同上 | 同上 | 推定有 | 安全 | 確認／關閉 bottom 40，畫面內 |
| quick-sortie-main | 同上 | 同上 | 推定有 | 未完成細查 | 未算 |
| red-face-showcase-main | RedFaceShowcaseController.ts（無方向碼） | 同上 | 推定有 | 畫面壞但可用 | BtnPrev/Next top 1170（非確認鈕） |
| result-popup-victory | ResultPopupComposite.ts:567 layoutOrientation；:650 peek | peekOrientation | 未確認 | 未完成細查 | 未算 |
| scout-panel-main | 版面 | 同上 | 推定有 | 畫面壞但可用 | ScoutAutofill top 1304（非確認鈕） |
| season-chronicle-main | SeasonChronicleLayout.ts:23 | caller 未追 | 未確認 | 未完成 | 未算 |
| season-event-main | 版面 | 同上 | 推定有 | 未完成細查 | 未算 |
| shop-choose-main | ShopChooseController.ts（僅節點名） | 同上 | 推定有 | 畫面壞但可用 | Tile4/5 top 1012（非確認鈕） |
| sortie-setup-main | 版面 | 同上 | 推定有 | 畫面壞但可用 | BtnBestLineup top 1766 等絕對 y>1000（非確認鈕） |
| wish-altar-main | 版面 | 同上 | 推定有 | 安全 | 無絕對 top>1000 |
| year1-goals-main | Year1GoalsPanel.ts:67（peekOrientation=='portrait' 走 year1PortraitLines） | peekOrientation | 推定有 | 安全 | — |
| youth-pick-main | 版面 | 同上 | 推定有 | 安全 | 卡片 vCenter，按鈕在卡內；未見獨立確認鈕 |

（註：表中列出的所有「推定有」還原皆未逐行核實，以實機為準。）

## 第一輪已列條目（仍有效）

| 面板 | 檔:行 | 分類 |
|---|---|---|
| 首年目標牌 Year1GoalsPanel | Year1GoalsPanel.ts:67, 90–91 | 畫面壞但可用（直式分支提前 return，未還原 _fitLandscape 寫入的寬度與靠左） |
| 今日三任務卡 TodayThreeTasksCard | TodayThreeTasksCard.ts:197, 157, 219 | 畫面壞但可用（未確認，可能遮住主鈕） |
| 神殿商店／宇宙抽卡 GachaScreenExtras | GachaScreenExtras.ts:73–75, 133–138 | 安全（依重建） |
| 世界地圖 WorldMapPanel | WorldMapPanel.ts:898–901, 928 | 安全（用實際 W<H） |
| 一般畫面 CompositePanel／UIScreenPreviewHost | CompositePanel.ts:132；UIScreenPreviewHost.ts:253–271 | 安全（有重建路徑） |
| Year1CardFit、HallBackgroundFit | 橫式專用 | 安全 |

## 未完成

- Fit 1–7：HallBackgroundFit、GachaFrameFit、GachaTextFit、LoadingBackgroundFit、PortraitFrameFit、PortraitScaleFit 只見依螢幕尺寸縮放，未逐行分析；AcademyInterruptFit 只列出。
- Fit 8–14：TallyCardNameFit、Year1CardFit（僅橫式確認）、LifeSkillPracticeFit、LifeStreetTopBarFit、WorldMapLabelFit、WorldMapSpriteFit 未查。
- 3 條未確認，未追到結論：
  - SeasonChronicleLayout.ts:23（chronicleCardHeightFor，portrait 旗標來源未追）
  - LobbyCityHubController.ts:191（BtnSub 寬度常數來源未追）
  - LifeVenueRosterRail.ts:42（view.portrait 來源未追）
- 優先 15 項中未完成：onboarding-tutorial（確認鈕未找到）、opening-intro、quick-sortie、season-event、season-chronicle、result-popup-victory、destiny-opening（卡內按鈕）、sortie-setup（確認鈕未算）。
- T 數的 35 個 peekOrientation／isPortrait／OrientationManager 使用檔，本表只涵蓋版面與少數控制器，其餘未逐一列入。

## 會卡死的條目

- 只讀碼，目前沒有可確認為「按不到且無出路」的條目。
- **更正（T 讀碼確認）**：學府那張卡的根因不是方向旗標。`AcademyInterruptFit.ts` 的 `applyInterruptCardFit` 註解寫「橫式版面沒有 AcademyInterruptStroke 這個節點，原樣不動」，但橫式 json 也有同名節點，所以橫式首次掛載也被套直式高度，卡被撐到 1887。
- 因此要查的模式是：程式用「某節點存在與否」或「某欄位有沒有值」判斷直式，而橫式 json 也有同名節點。本表前面「只有直式版面在橫屏視窗上才會出界」的推論作廢。

## 第三輪補完（只讀，未實機）

### Fit 守門條件（14 支）

| Fit 檔:行 | 守門條件 | 橫式 json 也有該節點 | 誤套風險 |
|---|---|---|---|
| AcademyInterruptFit.ts:70–72（呼叫 LobbyScene.ts:2927、AcademyRotateRedraw.ts:51） | 節點存在 `find(host,'AcademyInterruptStroke')`，無方向判斷 | 是（橫、直 json 節點名集合相同，28 個） | **是（確定，即學府卡根因）** |
| GachaFrameFit.ts:18–28 | 節點名比對，兩向都套 | PullTenOriginalCost 是；CostBalanceValue 在 gacha-ds3.json 無 | 低（不分方向，寬度收字）。實際會差多少未量測；玩家看不看得出來未驗，需實機 |
| HallBackgroundFit.ts:14、:21 | peekOrientation() 於 LobbyHallScreenBinder.ts:630 取值 | — | 否 |
| PortraitScaleFit.ts:26、:65 | 幾何 canvasW<1920；portraitAtMount 旗標（呼叫端傳入） | — | 否 |
| PortraitFrameFit.ts:72、:178 | 無方向守門 | — | 否 |
| TallyCardNameFit.ts:38 | 無守門（TallyCardPainter 用 h>w 選框） | — | 否 |
| TodayThreeCardFit.ts:93、:123 | input.portrait 旗標（來自 peekOrientation） | — | 否（注意 :219 收合狀態跨方向） |
| Year1CardFit.ts:31–34 | cssScale<0.6 為 compact | — | 否 |
| LoadingBackgroundFit.ts:11 | 只檢數值正負 | — | 否 |
| LifeStreetTopBarFit.ts:28 | 無守門；全分支無 import 呼叫端（疑似未用） | — | 否 |
| LifeSkillPracticeFit.ts:31、:60 | allowAbove 旗標＋幾何，無方向 | — | 否 |
| WorldMapLabelFit.ts:94 | _portrait 旗標預設 false，由 WorldMapPanel.ts:896 setPortrait | — | 否（首次掛載呼叫順序未驗） |
| WorldMapSpriteFit.ts:11 | 無守門 | — | 否 |

Fit 結論：14 支中確定誤套 1 支（AcademyInterruptFit，已在 r59 修，本表未驗），低影響 1 支（GachaFrameFit，影響未量測，需實機）。

### 優先 15 項的確認鈕 y（橫式 json，首次橫屏取 `<id>.json`）

`OrientationRegions.ts:133–134` `pickLayoutId`：橫屏一律回 screen.layout；8 個 screen 皆宣告 layoutPortrait。

| 版面 | 確認鈕 | 橫式絕對 y 與高 | 1080 內 | 直式對照 |
|---|---|---|---|---|
| onboarding-tutorial-main | btnNextTutorial | y 658、h 64 | 是（至 722） | y 1544、h 88 |
| opening-intro-main | btnIntroNext | y 960、h 64 | 是（至 1024） | y 1712、h 88 |
| quick-sortie-main | btnQuickReportClose（btnSortieCancel 同 y） | y 798、h 128 | 是（至 926） | y 1410、h 130 |
| season-event-main | 無確認鈕，靠選項離開（btnEventOptionA／B，同 y）。T 裁示：可接受 | A：y 688、h 48 | 是（至 736） | A：y 1238、h 88 |
| season-chronicle-main | btnCloseChronicle | y 200、h 48 | 是（至 248） | y 306、h 128 |
| result-popup-victory | 無單一確認鈕；候選 btnHome／btnAgain | 不再估算。改列「實機看一眼」：B2／A3 走到戰鬥勝利時，確認「繼續」鈕是否在畫面內 | — | 按鈕列 21% |
| sortie-setup-main | btnConfirmSortie | y 894、h 158 | 是（至 1052） | y 1766、h 146 |

### 3 條未確認 caller（已結案）

- **SeasonChronicleLayout.ts:23** 的 portrait 參數 ← LobbySeasonPopups.ts:114 `peekOrientation()==='portrait'`。OrientationManager.ts:119–121：有控制器回其 orientation，無則 'landscape'。非寫死。另註：CHRONICLE_CLOSE_SIZE 200×128 是直屏尺寸，橫屏鈕實為 160×48，程式 closeButtonDesignCenter 與橫式 json 不一致。
- **LobbyCityHubController.ts:191–192** SUB_MENU_BTN_W_PORTRAIT=192 為 TS 寫死常數；lobby-city-hub-main.portrait.json BtnSub0–6 寬皆 192，一致。使用點 LobbyScene.ts:3764。註：json 步距 200、程式 gap 12（步距 204）不同；橫式 json BtnSub5/6 超出 1080 寬，靠動態排版覆蓋。
- **LifeVenueRosterRail.ts:42** view.portrait ← LifeProtoScene.ts:4078 `this.h > this.w`（執行期）。LifeSlotSkip.ts:207 同式；LifeStreetSpread.ts:53 寫死 false。

### prison-choose-main 重疊（前提需更正）

ConfirmPanel（prisonConfirmPanel）橫式 x870 y328 h400，範圍 328–728；確認鈕 btnPrisonPrimary x1130 y956 h100，範圍 956–1056。**重疊 0 px，不擋點擊。** json 無 block／zIndex 旗標，按鈕節點排在面板之後（畫在上層）。面板與按鈕只在確認態才顯示與啟用（PrisonChooseController.ts:138、196）。直式亦無重疊（面板 1134–1694，按鈕 1750–1880）。T 來信說「重疊」，讀碼不符，以此為準。

### 未完成

- 實機看一眼（T 裁示，不再以讀碼估算）：result-popup-victory 的「繼續」鈕在首次橫屏勝利結算時是否在畫面內（B2／A3 走到戰鬥勝利時確認）。
- season-event-main：T 裁示靠選項離開可接受，已結案。

## 未實機聲明

以上全部只讀原始碼，未在裝置或瀏覽器實機驗證。分類是推論。

# 首次掛載方向誤套：全專案面板清查

- SHA：447e590adcbc683c59f3b6e4c69f3d27c75580a8（cloud/v66-r58）
- 判準：
  - ① 有 *.portrait.json 變體或 *Fit.ts，依方向改高度或字級
  - ② 方向判斷在首次掛載當下可能還沒定（預設直式、看偏好而不是實際視窗）
  - ③ 切回橫式時沒有還原原值
- 範圍：只讀碼，未實機。排除 AcademyInterruptFit、AcademyInterruptView（別人在修，只讀不列入修法）。
- 關鍵機制（只讀碼）：
  - `peekOrientation()` 在 OrientationManager 的 controller 未建立時回 `'landscape'`（OrientationManager.ts:119-121）。
  - `resolveOrientation` 的 auto 模式以視窗高寬判斷（OrientationCore.ts:21-28）。
  - `CompositePanel` 掛載時以 `layoutOrientation ?? peekOrientation()` 讀方向（CompositePanel.ts:132）。
  - `UIScreenPreviewHost` 有方向改變重建邏輯，只對宣告 layoutPortrait 或 portraitOverrides 的畫面生效（UIScreenPreviewHost.ts:253-271）。
- 檢查面板數：37 個 *.portrait.json 對應的控制器或版面檔，另加 Fit 類檔案約 15 個。

## 表

| 面板 | 檔:行 | 方向來源 | 首次掛載會不會誤套 | 超出時按不到的是什麼鈕 | 有沒有其他出路 | 最小修法 | 分類 |
|---|---|---|---|---|---|---|---|
| 首年目標牌 Year1GoalsPanel | assets/scripts/ui/components/Year1GoalsPanel.ts:67, 90-91 | `peekOrientation()`；直式分支提前 return，未還原 `_fitLandscape` 寫入的寬度與靠左 | 是。首次若 peek 還是 landscape，直式裝置用橫式寬度。轉回橫式後，直式分支留下的寬度與位置未還原 | 無按鈕被擋；進度條與文字版面錯 | refresh 每次重跑，資料變動會修正 | 直式分支進入時還原 card 寬與 Widget left／isAlignLeft 原值 | 畫面壞但可用（未實機） |
| 今日三任務卡 TodayThreeTasksCard | assets/scripts/ui/components/TodayThreeTasksCard.ts:197（currentFitInput）、157（relayout）、219（收合判斷） | `peekOrientation()` 決定 `portrait` 旗標 | 是。首次 peek 為 landscape 時用橫式排版；收合狀態依 fit.portrait 判斷 | 卡片位置與大小錯，可能蓋住主鈕（未確認） | 畫布尺寸變化時 relayout 重排 | 改用掛載當下實際寬高（W<H）判斷，不走 peek | 畫面壞但可用（未實機，遮擋程度未確認） |
| 神殿商店／宇宙抽卡 GachaScreenExtras | assets/scripts/ui/core/GachaScreenExtras.ts:73-75、133-138 | `peekOrientation()` 在掛載時決定 banner headroom 與寬高 | 首次 peek 錯時套錯值，但宿主可重建 | 無 | UIScreenPreviewHost 方向變化重建，會重跑此函式 | 同上：以實際寬高判斷 | 安全（未實機，依賴重建） |
| 世界地圖 WorldMapPanel | assets/scripts/ui/world/WorldMapPanel.ts:898-901、928 | 實際尺寸 `W < H`，不看偏好 | 否。`_portrait` 初值為 null，切換時保留中心點 | 無 | 不適用 | 無需修 | 安全（未實機） |
| 有 layoutPortrait 的一般畫面（經 CompositePanel／UIScreenPreviewHost 掛載） | assets/scripts/ui/core/CompositePanel.ts:132；assets/scripts/ui/components/UIScreenPreviewHost.ts:253-271 | `layoutOrientation ?? peekOrientation()` | 首次可能用橫版，之後方向改變時 `needsOrientationRebuild` 重建 | 無 | 有重建路徑 | 確保 controller 建立前掛載時，等方向確定後再掛 | 安全（未實機；取決於 needsOrientationRebuild 是否在首次前後都會觸發，未逐行核） |
| 季報 SeasonChronicle 卡高 | assets/scripts/ui/core/SeasonChronicleLayout.ts:23-25（chronicleCardHeightFor） | 由 caller 傳入 portrait 旗標；caller 未在 hitfiles 中找到 | 未確認 | 未確認 | 未確認 | 先查 caller 的 portrait 來源 | 未確認（只讀碼） |
| 生活街道人物故事 LifeFigureStoryView | assets/scripts/ui/life/LifeFigureStoryView.ts:58 | `h > w` 實際尺寸 | 否 | 無 | 不適用 | 無需修 | 安全（未實機） |
| 大廳首年目標牌橫式 Year1CardFit | assets/scripts/ui/core/Year1CardFit.ts（檔頭） | 屏幕縮放比例，只在橫式呼叫 | 否，純函式、橫式專用 | 無 | 不適用 | 無 | 安全（未實機） |
| 橫式大廳底圖 HallBackgroundFit | assets/scripts/core/systems/HallBackgroundFit.ts（由 HallLandscapeChrome.ts:6 引入） | 橫式專用 | 否 | 無 | 不適用 | 無 | 安全（未實機） |
| 戰鬥側欄 SortieRosterStrip | assets/scripts/ui/core/SortieRosterStrip.ts:205（stripCellMetrics(peekOrientation())） | `peekOrientation()` | 可能，同 ① 類型 | 未確認 | 未確認 | 未確認 | 未確認（只讀碼，未逐行核） |
| 大廳城市頁 LobbyCityHubController | assets/scripts/ui/core/LobbyCityHubController.ts:191 | portrait.json 的 BtnSub 寬度常數，來源未確認 | 未確認 | 未確認 | 未確認 | 未確認 | 未確認（只讀碼） |
| 生活街道人物列 LifeVenueRosterRail | assets/scripts/ui/life/LifeVenueRosterRail.ts:42 | `view.portrait`，來源未追到 | 未確認 | 未確認 | 未確認 | 未確認 | 未確認（只讀碼） |

## 會卡死的條目

- 只讀碼，未發現可確認為「按不到且無出路」的條目。
- 未確認條目（需實機或再追 caller）：SeasonChronicle（SeasonChronicleLayout.ts:23）、LobbyCityHub（LobbyCityHubController.ts:191）、LifeVenueRosterRail（LifeVenueRosterRail.ts:42）。

## 未實機聲明

以上全部只讀原始碼，未在裝置或瀏覽器實機驗證。分類是推論。

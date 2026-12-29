# 轉蛋「詳情」彈窗橫屏字級（r55 底）

基底：cloud/v66-r55 674c624c5（detached）。補丁：out/ui-gacha-detail-r55.patch。

## 問題
844×390 橫屏，設計單位 1920×1080 縮成 0.361 倍，內文字級 18 只剩約 6.5 CSS px。

## 改法
- assets/scripts/core/gacha/GachaListModalSize.ts（純函式）：
  - 新增 GACHA_LIST_MIN_CSS_PX = 11、gachaLandscapeFont(cssPerUnit)。字級 = max(18, ceil(11 / cssPerUnit))；cssPerUnit ≤ 0 或 NaN 時退回 18。
  - gachaListModalSize 多一個選用參數 cssPerUnit（預設 0），只影響橫屏 font。直屏與面板、標題尺寸不動。
- assets/scripts/ui/dev/GachaDevOverlay.ts：
  - import 加 view。新增 cssPerDesignUnit() = view.getScaleX() / devicePixelRatio（同 ConfirmModal 的算法）。
  - listModalSize 把縮放傳進去。
  - 橫屏字級放大後（size.font > 18）列高改用 gachaListRowHeight 依字重算；1280×720 以上維持固定 88 列高。
- 內文超過的部分由既有 ScrollView 捲動，面板本身不變（760 設計單位，縮後約 274 CSS px，放得下）。
- tests/GachaInfoLandscapeFont.test.ts（新，8 案）：只 import 純模組，接線檢查用讀原始碼的方式（不靜態 import GachaDevOverlay）。

## 沒動
LobbyScene.ts、價格、機率數字、付費與抽卡流程、i18n、.meta、守門基準、assets/scripts/shared。
- 新增的 assets .ts：無（只改既有檔）。
- 標題（24 設計單位，約 8.7 CSS px）與「關閉」鈕（18）沒放大，只處理內文與說明行。若要標題也過 11px，另開一張卡。

## 驗證
- 紅：新測試建好時 6 案失敗、2 案通過（直屏與面板不變本來就對）。
- 綠：新測試 8/8。
- 相關：GachaButtonRules、GachaBannerConsistency、GachaResultTexts 36/36。
- 守門：IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard 通過。
- tsc -p tsconfig.test.json --noEmit：0 錯。
- diag2.js：GachaListModalSize.ts 0 錯；GachaDevOverlay.ts 只有既有的 'cc/env' 型別找不到（非本次改動造成）。
- 補丁：乾淨 r55 git apply --check 通過；依序疊 ui-gacha-fit-r55、ui-merc-opaque-r55 後再套本補丁也通過；疊套後 39/39 測試綠（含 GachaTextInFrame、GachaMercenaryPanelOpaque），tsc 0 錯。
- 沒有 @ccclass 插入問題（兩個改動檔都無 @ccclass）。

## 未驗（需實機或瀏覽器）
- 844×390 實際 CSS 字級 ≥ 11 未在 Cocos 跑過；算式假設 view.getScaleX()/dpr 即每設計單位的 CSS px（與 ConfirmModal 相同假設）。
- 放大後的換行與捲動位置需截圖確認（尤其 31 字級下長說明的列高）。
- 價格與機率數字未改，只改顯示字級。

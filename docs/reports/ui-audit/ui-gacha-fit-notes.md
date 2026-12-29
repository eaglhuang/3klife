# 轉蛋字收進框內（r55 底）

基底：cloud/v66-r55 674c624c5。補丁：out/ui-gacha-fit-r55.patch（乾淨 r55 git apply --cached --check 通過）。

## 改的檔
- assets/scripts/ui/core/GachaTextFit.ts（新）：純算式 slotWidth（父框內寬扣內距、橫排扣兄弟與間距）。
- assets/scripts/ui/core/GachaFrameFit.ts（新，依 cc）：保底字 / 餘額 / 十連原價收框，用引擎 Label.Overflow.SHRINK；保底字允許換行；十連原價加 Graphics 刪除線子節點。
- assets/scripts/ui/core/GachaScreenExtras.ts：setGachaTexts 寫完字後對上述節點呼叫收框（+5 行）。
- tests/GachaTextInFrame.test.ts（新）：六個案例，含接線檢查（先紅後綠）。

## 沒動
LobbyScene.ts（禁改，所以收框掛在 setGachaTexts）、價格數字、機率、付費與抽卡流程、i18n、.meta。

## 驗證
- 新測試 6/6 綠（紅：接線案例先失敗）。
- GachaFitRules、GachaApi、GachaPoolSwitcher、GachaBannerConsistency、IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard 全綠。
- check-ui-selfdraw.js 通過，無新增（刪除線只用 stroke，未用 fill）。
- tsc -p tsconfig.test.json：錯誤數 0（新檔未進 test program，語意檢查 diag 對 GachaFrameFit 顯示 NOT_IN_PROGRAM，該檔只能靠 cc 型別實機驗）。

## 未驗（需實機或瀏覽器）
- SHRINK 實際字級與換行效果未在 Cocos 跑過；保底字可能縮得偏小，需看截圖確認。
- 刪除線子節點的 Graphics 座標原點假設為標籤中心，需實機確認位置。
- 測試的 slotWidth 數值是依 layout JSON 算的，不含執行期字寬。

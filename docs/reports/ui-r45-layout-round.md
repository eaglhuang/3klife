# UI r45 版面量測總表（外交、監獄，只量不修）

## 量測範圍與方法
- 底版：cloud/v66-r43（1a919dde5）加六個既有補丁與本輪三個補丁（提親提示位置、統兵評價返回右上、提親與統兵翻譯鍵）。
- 直屏 720×1280、橫屏 1280×720；zh-TW、zh-CN、en、ja；每頁 8 組。
- 文字寬度為 uxTextWidth／estimateTextWidth 估算，未含字距與實字形；按鈕點擊 css 為專案換算，非實機。
- 量測檔皆在 base-check/tests/，未入庫。

## 結果表
| 畫面 | 組數 | ①鍵名 | ②超框 | ③重疊／44css | ④返回鈕右上 |
|---|---|---|---|---|---|
| 外交送禮 | 8 | 過 | BtnPickGift 副字超框（zh-TW 直屏估寬 194 對可用 172；en 橫屏 534 對 334） | 過 | 否（左上，共用 uxHeader，RivalBoard.ts:56） |
| 外交拜帖信件（窗） | 8 | 過（4 鍵缺譯，退回繁中） | B 按鈕超框（估寬 148 對可用 116，zh-TW 直屏） | 過 | 底頁否（左上）；窗 X 是（右上） |
| 外交結果（結盟成功） | 8 | 過（siege_lifted 缺譯） | 過 | 過 | 否（左上） |
| 監獄頓悟小卡 | 8 | 過 | 過 | 過 | 量不到（無返回鈕與 X，只有「先不要」「學」） |
| 監獄斬首確認窗 | 8 | 過（8 鍵缺譯，非 zh-TW 退回繁中） | 過（內文高用同一套估算，非獨立證據） | 過 | 無此鈕（uiConfirm 設 close.corner=false） |

## 缺譯與寫死中文（已核實）
- ui.rival.ux.siege_lifted：四語檔 0 筆，已申請於 i18n-requests/PROG-siege-notice.json。
- prison.beheadTitle、prison.beheadBtn、prisonerDisposal.behead.*：四語檔 0 筆。中文預設值寫死在 assets/scripts/ui/core/PrisonCellController.ts:27-28 起；俘虜處置路徑 PrisonerDisposalController.ts:158-170 同樣缺鍵；PowFour.ts:49-53 BEHEAD_BLOCK_TEXT 寫死中文。
- 外交拜帖信件的 letter_yes、letter_plain、letter_body、letter_no_gold：四語都缺（核實）。
- ui.rival.ux.intel：四語都缺（核實）。

## 未量完與限制
- 頭像與英文故事句：本輪未量。
- 小兵共用圖集改前改後戰場實跑：雲端沒有建置包，遊戲端的 window.__battleQA 契約未驗證，需本機。
- 監獄相關畫面只量、只修真的錯，本輪未修。

## 補丁
- 本輪新補丁三個：ui-marriage-notice-slot-r44、ui-rating-back-corner-r44、ui-marriage-rumor-keys-r44（已推 cloud/C-resource，各自 sha256 已驗證）。

## 小兵圖集比較腳本
- 檔案：tools_node/battle-qa/shared-atlas-compare.js（414 行）、selftest/gl-selftest.html、selftest/run-selftest.js（103 行）。
- 自測：已知值 7 繪製／幀、5 幀、貼圖 128×64 與 32×32 RGBA8，11 項全 PASS；弄壞測試兩項被判 FAIL，總結 PASS。
- 戰場實跑未做，原因見上。

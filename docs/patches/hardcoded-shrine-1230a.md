# PROG-hardcoded-shrine-1230a：宗祠寫死中文改走鍵

基底 97bd9884de，提交 d1056c940a。補丁：hardcoded-shrine-1230a.patch。

## 改了什麼
- ClanShrineView：標題（沿用 ui.hub.nurture.shrine）、階級名、聲望與進度、領取狀態、加成說明各行改走鍵；benefit 行以 battle.log.list_sep 串接。clanShrineBenefitLines 與 clanShrineView 新增可選 tr 參數，預設 zhOnly，既有測試行為不變。
- ClanShrineController：領取與升階提示改走鍵，翻譯器取不到時退回原中文。
- 申請檔 PROG-hardcoded-shrine-1230a.json 與 .translations.json，共 23 筆新鍵。

## 沒有改的與原因
- 與既有鍵文字相同者沿用既有鍵（祠堂、頓號），不重複新增。
- 數值、價格、存檔結構、規則版本均未動。

## 測試
- 新測試 HardcodedShrine1230a：4/4 通過。
- ClanShrineUi 與相關既有測試於合併執行中通過。
- tsc -p tsconfig.test.json --noEmit：rc=0。
- node tools_node/i18n-requests-check.js：0 ERROR。

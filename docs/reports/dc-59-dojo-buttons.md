# dc-59 道場按鈕清查

| 入口 | 去處 | 結果 |
|---|---|---|
| ☰道場總覽、名將欄道場總覽 | 領頭武將命頁 | 已修：原本停在「傳承」分頁，現在直接開「看其他道場」名單（去錯地方） |
| 同上，名冊沒有武將 | 無 | 已修：原本沒反應，現在提示「名冊裡目前沒有武將」 |
| 傳承／道場分頁鈕、配偶與子女翻頁 | 原頁重畫 | 正常 |
| 看其他道場、返回傳承、上下頁、點道場列、返回名單 | 名單／摘要卡 | 正常 |
| 拜訪 | 更新次數 | 已修：沒成功或出錯時原本只重讀、沒有說明，現在摘要卡帶一句 |
| 抽傳承卡 | 共用轉蛋＋池未定提示 | 正常（讀碼） |
| 傳承頁返回、找人 | 回人物頁／大街 | 正常 |
| 命槽：插入、替換、卸下、設主卡、選卡面板 | 原頁 | 正常 |
| 命槽：查看詳情 | 原本沒有接點擊 | 已修：提示「敬請期待」；詳情頁本身屬新功能，只列出 |
| 和爸媽比一比 | 彈窗，可關 | 正常 |
| 世家捷徑 → 世家總覽 | 主鈕回大廳，彈窗層有關掉 | 只列出：從武將詳情進來的，按主鈕是回大廳流程、不是回原頁（LobbyScene.ts `_mountSpiritFamilyOverviewOnDemand`） |

## 沒驗到
- 沒在實機跑；分頁切換、提示層級只有讀碼與單元測試。
- 轉蛋若是第一次按才補建，提示是否被轉蛋頁蓋住沒有驗。
- 道場資料是本機假資料（LocalFakeDojoTable），拜訪失敗路徑沒有實際觸發。

## 驗證
- DojoDeadButtons：修前 0 過 4 敗，修後 4 過（之後在同一案加了一條名冊空的斷言，仍 4 過）。
- I18nMissingKeys、UiSelfDrawGuard、ResourceBypassGuard、IterableSpreadGuard 全過。
- 傳承／道場／命槽相關既有測試（清單 ../out/dojo-tests.txt，紀錄 ../out/dc-59-related.log）沒有失敗。
- check-ts-syntax、i18n-requests-check、check-resource-bypass、check-api-bypass exit 0；tsc test 0 錯；全檔型別 356（同基底），TS2304/2552 為 0。
- 修改檔：LobbyScene.ts、LineagePagesView.ts、GeneralDetailBloodlineChild.ts。補丁 ../patch/r16-dc-59-dojo-buttons.patch。

## 新分工對 dc-58 的影響
dc-58 沒有改到學府補位／期末考、結拜、存檔狀態、帳號、書信、情報、糧倉、大地圖的檔案或流程，不用撤。

## 以 r17 為底（2026-12-28）
- r16 版補丁在 r17 的 LineagePagesView 有衝突，請用 `docs/patches/r17-dc-59-dojo-buttons.patch`（兩邊新增都保留）。
- r17 上：DojoDeadButtons、傳承／道場／切磋相關測試、四守門、api bypass、tsc 0、TS2304/2552 0。套用順序 56→57→58→59。

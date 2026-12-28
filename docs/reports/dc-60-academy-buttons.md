# dc-60 學府外圍按鈕清查

| 入口 | 去處 | 結果 |
|---|---|---|
| 大廳／培育院「學府」 | 入學或修業畫面 | 正常（今年未開放、宿主未掛都有提示） |
| 同上，修業中但候選名單沒收到該學員 | 原本改導去「找子嗣」 | 已修：修業中一定回修業畫面（防呆，沒有實際重現到這種存檔） |
| 開入學／修業畫面時讀教官卡等出錯 | 無聲 | 已修：提示一句 |
| 入學鈕停用：子嗣培育中等其他擋因 | 沒有原因 | 已修：原因寫在提示列 |
| 入學鈕停用（橫版） | 只有缺入學令才看得到原因 | 已修：主事中、未滿年齡等也顯示 |
| 返回、換子嗣、控制模式、課程偏向、教官格、說明 | 原頁 | 正常 |
| 五所書院 | 只開潁川，其餘灰階標示未開放 | 正常 |
| 入學確認、支援編組、換法窗、前往商城再返回 | 各自視窗 | 正常（讀碼） |
| 修業畫面各按鈕（AcademySessionPage 等） | sessionAction | 正常；只查不改的四類檔沒發現沒接的動作 |
| 學府空狀態卡、少年來訪卡、「回學府繼續」 | 媒人／祠堂／學府 | 正常 |
| 結業結算窗、結業商店、關閉 | 回大廳 | 正常 |
| 支援卡清單、教官卡詳情、借將清單 | 清單／詳情 | 正常（沒卡時有提示） |

## 只列出（沒改）
- core/AcademyFlowController.ts `_fireGraduated`（約 2240 行）：結業寫回失敗時有提示，但同一次遊戲內再進學府按確認只會關掉，不會重試（重開大廳才補結）。建議：失敗時清掉 `_graduationFired`，讓下次進學府再試。屬結算流程，未動。
- 學府組的先生補位、期末考：這次沒有改到，也沒有查出要列的按鈕問題（沒有另外逐一清查這兩塊）。

## 沒驗到
- 沒在實機或畫面上看；橫版提示列的版面只有版面函式測試。
- 支援卡清單讀卡失敗、結業商店存帳本失敗這類例外路徑沒有實際觸發。

## 驗證
- AcademyDeadButtons：修前 0 過 4 敗，修後 4 過。
- DeadButtons、AcademyEnrollTokenNote1228、FirstYearYouthAcademy、I18nMissingKeys、UiSelfDrawGuard、ResourceBypassGuard、IterableSpreadGuard 全過。
- Academy／FirstYear 相關測試共 357 組沒有失敗（另 8 個是輔助檔不是測試；../out/dc-60-related.log）。
- check-ts-syntax、i18n-requests-check、check-resource-bypass、check-api-bypass exit 0；tsc test 0 錯；全檔型別 356（同基底），TS2304/2552 為 0。
- 沒有新字串，所以沒有 i18n-requests/dc-60 檔。
- 補丁 ../patch/r16-dc-60-academy-buttons.patch。

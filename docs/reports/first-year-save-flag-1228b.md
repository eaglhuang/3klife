# 存檔標記：這份存檔走新版第一年

底：cloud/stack-1228-b a7d55c6ccf。
- docs/patches/first-year-save-flag-1228b.patch：直接套底版用。
- **先套了 A 線 battle-resume-claim-fix-1228b 時**（兩支都改 ServiceLoader 同一行）：`git apply --exclude=assets/scripts/core/managers/ServiceLoader.ts` 套上面那支，再套 docs/patches/first-year-save-flag-1228b-loader-after-claimfix.patch。

## 給 Duet 與總PM
| 項目 | 內容 |
|--|--|
|欄位名|`firstYearRework`（存檔頂層，選填布林）|
|存檔版本|不變|
|寫入條件|只寫 `true`：新流程開關開著，且名冊認得出是六少年開局（至少兩位待入學）。寫過就一直帶著，開新局清掉|
|讀檔檢查|只有布林 `true` 算數，其他值丟掉；沒有欄位＝照原本看名冊判斷。總開關關掉時不作用，欄位保留|
|上傳條件|**目前一律不上傳**（整包、delta、409 重送都剝掉）。伺服器白名單含它並部署後，清空 `FirstYearSaveHeldBack.ts` 的清單才開始上傳|
|雲端衝突|伺服器版是同一局（`npcPlayerId` 相同）才把本機標記補回，別局的存檔不貼|

伺服器端要改的（這次沒改）：`server/schema/sync06-patch-whitelist.ts` 的頂層欄位清單加 `firstYearRework`，型別表加 `firstYearRework: 'boolean'`。

## 要知道的
- 不上傳期間，標記只在同一台裝置有效：換裝置或清資料後從伺服器拉回，只能回到看名冊判斷。
- 已經因為少年畢業而掉回舊流程、又沒有標記的舊檔，這支救不回來。
- 改了兩條舊測試（白名單＝客戶端欄位）：暫緩上傳的欄位先扣掉。白名單加了它而清單沒清，這兩條會紅。
- 另改一條舊測試（FirstYearSixYouths）：新版開局的存檔欄位現在比舊開局多 `firstYearRework` 這一個。
- 順手一行：讀檔補登義子也改看標記。

## 驗證
- tsc 過。全套 23616 過、6 敗、4 略過；6 敗裡 5 條是底版就有的（缺圖、圖清單過期、翻譯政策），1 條是上面那支舊測試，改完單獨跑過，之後沒再跑全套。
- 「疊在 A 線之後」的版本：tsc 過，相關五組測試過，沒跑全套。
- 另開子代理挑錯抓到：雲端衝突會把標記貼到別局舊存檔。已修並補測試，修後沒再複審。

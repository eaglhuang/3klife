# B2：死配偶換季後釋放名額（總PM 已裁；底 r45）

## 併入順序
1. docs/patches/dead-spouse-slot-r45.patch（可單獨套純 r45）
2. docs/patches/spouse-cap-level-on-deadspouse-r45.patch（名額改讀領地等級；等確認後才併。取代舊的 spouse-cap-level-r45.patch）
drafts/ 的草稿作廢。

## 判死
- 名冊上看 status；名冊外只認本局靈卡（死因 age、battle）。不靠絕筆文字，不加存檔欄位。
- 舊局殘留、沒標來源的卡不認（寧可漏判）。為此 GeneralArchiver 加了只在記憶體的記名。
- 驗過：老死、戰死；自動存檔與手動存檔；同機重開；換一台讀檔；再換一季後重開。
- 沒存檔就死、重開讀回舊檔：人仍活著，不判死。

## 仍會漏判（死者照樣佔名額）
靈卡被清掉、讀取失敗、沒有 lifecycle。

## 驗證
- DeadSpouseSlot 18 條全過；純版相關 97 個測試 0 失敗（補情境前跑的）；I18nPermission（base r45）5/5；tsc 0。
- 名額疊加版：DeadSpouseSlot 18、SpouseCapHallLevel 2、tsc 0；整批沒重跑。
- 依序可套：B2 三補丁 → dead-spouse → spouse-cap → return-heir → prison-release-i18n。
- 沒開真畫面。知己結親沒動，仍關閉。

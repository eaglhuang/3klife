# 道場信物（切磋彩頭）補丁 1231-a（預覽版限定、預設關）
## 交付
- 補丁：`docs/patches/dojo-token-1231a.patch`（底 fbad04cdd9＋r13；乾淨 r13 上 `git apply --check` 通過）
- 入口：`assets/scripts/ui/components/lineage/LineagePagesView.ts:565-587`（道場頁「切磋」鈕，僅 `?dojoToken=1`）
- 流程：`assets/scripts/ui/coreux/DojoTokenPreview.ts`（`runDojoSparFlow` :100、`runDojoSparPreview` :113）
- 押法結算：`assets/scripts/core/systems/DojoSparModel.ts`（`settleDojoSparPlay`）；道具 `ITEM_DOJO_TOKEN`（item-config.json、ItemConfig.ts）
- 信物存既有道具庫存（`addItem`／`itemCount`），不加存檔欄位。
- 檢查：tsc 0 錯；9 套件 69 項全綠。入口到數量的測試是注入假庫存的流程測試，按鈕點擊與引擎實機未測。
## 規格缺口（待裁，未改規則）
- 押永遠不輸：規格 師門切磋與拜帖規格書.md §4.1 第 4 點「任何結果淨值 ≥ 0」，照規格不扣；不押被支配，押金鎖定在規格裡無代價。
- 勝負：無可直接套用的切磋結果函式（單挑分數需武將數值），目前占位 50/50，待接。
## 未接（停下回報）
- 每季加發上限（§4.2，12 枚）：需每季計數欄位（新存檔欄位），本版以 0 計，上限未生效。
- 道場積分與換積分：道場頁無積分欄位，不做。
## 四題自查
1. 有得選：不足（押不輸）。2. 有回應：有彈窗，勝負為占位。3. 接得上：只到道具數量。4. 可以調：是（dojo-spar-config.json，provisional）。
- 按鈕位置暫定，未實機確認；「切磋」有繁中後備字，譯文未提供（i18n-requests/dojo-token-1231.json）。

# 商店寫死中文改走 i18n（hardcoded-shop-1230a）

提交：`4db0109ec8`（基底 `d8b852c13e`）。匯出：`/tmp/claude-0/s/630551815126/scratchpad/wk/hardcoded-shop-1230a.patch`（`git diff d8b852c13e 4db0109ec8 -- . ':(exclude)*.meta'`）。

## 改了什麼
- `ui/core/ShopMainController.ts`：百寶閣的靈玉提示（不足／再按一次／購得／購買失敗）、列名（持有數）、列價、靈玉數、功能欄，改走 `_t(鍵, 原中文, 參數…)`；`ShopMainDeps` 多一個可選 `translate`，沒給時用原中文並代入 `{0}…`。功能欄抽成 `offerEffectText()`，`OFFER_EFFECT_TEXT` 由同一張表產生（原文不變）。
- `ui/core/ShopChooseController.ts`：功能欄改用 `offerEffectText()`。
- `ui/scenes/lobby/LobbyShopPanels.ts`：百寶閣（橫屏）建構時傳入 `translate: shopChooseTranslator(services().i18n)`。
- 新鍵 `shopMain.effect.*`（6）、`shopMain.notice.*`（4）、`shopMain.row.owned`、`shopMain.row.confirm`，共 12 條，申請檔 `i18n-requests/PROG-hardcoded-shop-1230a.json`，譯文 `…translations.json`（en／ja／zh-CN）。
- 「靈玉 {0}」沿用既有鍵 `shopChoose.jade.price`。

## 未改與理由
- `itemGlyph()` 的單字占位圖（籤、學、職、壽、補）：道具圖未畫好前的 1 格字，之後會換圖；不翻。
- 道具名 `ITEM_DISPLAY_NAMES`（`core/systems/ItemDef`）：資料檔，不在畫面字串範圍。
- 功能欄外層的「（）」：標點，留在程式裡，不進鍵。
- 已走鍵、不需改：`ShopChooseController` 其他 `_t` 呼叫、`ShopHomeText`/`ShopHomeModel`、`GroceryShopPanel`、`LifeCookingShopPanel`、`LifeShopKeeperText`（呼叫端 `LifeProtoScene` 已用 `tr`）、`LifeMarketMapView`、`LifeShopGamePanel`、`LifeListingBoardPanel`。

## 測試
- 新測試 `tests/HardcodedShopI18n1230a.test.ts`：5 項（申請檔有 maxWidth、繁中與程式後備一字不差、佔位符連續、三語佔位符一致、功能欄不給翻譯時仍為原文）。
- `ShopMainController.test.ts`、`ShopMainConfirmGate.test.ts` 全過（與新測試合計 18 項）。
- `npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- `node tools_node/i18n-requests-check.js`：exit 0（新檔只有譯文超寬的警告，交翻譯管理員縮短）。
- 全套 `I18N_BASE_REF=d8b852c13e npm run test:unit`（兩支補丁都在、最終提交）：6 項紅 / 23900 過 / 4 略（共 23906）。紅的 6 項都與本補丁無關：5 項是缺圖（遠端缺約 44 張圖，`ENOENT` 與圖資料清單過期），1 項「價格促銷不讀」是守門測試，它把路徑含 `shop` 的檔案都當成價格檔（本工作樹目錄名 `wt-shop` 觸發，不是程式內容）。

# 轉蛋／招募抽卡寫死中文改走 i18n（hardcoded-gacha-1230a）

提交：`1c5a94c2fd`（疊在商店補丁 `4db0109ec8` 之上）。匯出：`/tmp/claude-0/s/630551815126/scratchpad/wk/hardcoded-gacha-1230a.patch`（`git diff 4db0109ec8 1c5a94c2fd -- . ':(exclude)*.meta'`）。

## 改了什麼
- `core/systems/GachaResultTexts.ts`：結果表加 16 條（結果頁返回、標題摘要、最高稀有度、通用台詞、絕世登場、7 條「…失敗」提示，以及「未召喚」「再{0}一次」等）。`GachaFlowCoordinator` 改用既有 `_text()` 取這些鍵。
- `ui/core/GachaFlowCoordinator.ts`：上述錯誤提示與結果頁文字改走 `_text`；`heroRarityLabel(…, translate)`、`showcaseDesc(…, translate)` 傳入翻譯。
- `ui/core/GachaResultRanking.ts`：新增 `heroRarityLabel(rarity, t?)`；原 `heroRarityText(rarity)` 簽名不變（既有測試依賴）。
- `ui/core/GachaShowcaseBanner.ts`：`showcaseDesc` 多一個可選 `t`，後備句走鍵。
- `ui/core/GachaApiTexts.ts`：`formatRemaining`、`briefTagOf`、`tenNoteOf`、`gachaWalletLabelTexts`、`gachaApiView`、`gachaLoadingView` 多一個可選 `tr`（型別 `ZhTr`，預設 `zhOnly`，沒給時行為與原來相同）；貨幣名 `gachaCurrencyLabel()` 新增，沿用既有鍵（靈玉、黃金、求籤令、教官券、積分）。
- `ui/core/GachaScreenNodes.ts`：`gachaPullBarTexts(tr?)`、`gachaPoolBannerTexts(pool, tr?)`（單抽、十連抽、池橫幅）。
- `ui/core/GachaPoolSwitcher.ts`：`GachaPoolHostPort` 多一個可選 `translate`，切池時傳給上面兩個函式。
- `ui/scenes/LobbyScene.ts`：新增 `gachaTr`（`services().i18n.tr` 包裝），傳給轉蛋的各呼叫點與 `GachaPoolSwitcher` 的 port。
- `ui/core/RecruitHallController.ts`：`recruitHallAccess(…, tr?)` 的「招賢館」名稱走 `ui.recruit.title`（既有鍵，文字相同）。目前 src 內沒有呼叫端，只是讓簽名一致。
- 新鍵 `ui.gacha.*` 共 39 條，申請檔 `i18n-requests/PROG-hardcoded-gacha-1230a.json`：結果表 `ui.gacha.result.*` 9 條、錯誤提示 `ui.gacha.err.*` 7 條、貨幣 `ui.gacha.currency.*` 2 條、其餘 21 條（remain、brief、tier、ten、wallet、pity、chip、hero、loading、pull、banner）。譯文 `…translations.json`（en／ja／zh-CN）。

## 未改與理由
- `GachaFlowCoordinator` 第 196 行 `池未定`：已有 `translate?.(鍵) ?? '池未定'`，後備字保留（同既有寫法）。
- `GachaFlowCoordinator` 第 452、455 行的 `throw new Error(…)`：開發用錯誤訊息，不顯示給玩家。
- 第 403 行 `「${quote}」`：標點包裝，不是文字。
- 價格與數字：`×500`、`150`、`1500`，不是中文。
- 分隔符 `　`、`＋`、`·`：非文字。
- `GachaDevOverlay`、`GachaDs3*Child`：除錯與無中文字串。
- 已走鍵：`DrawResultText`、`CeremonyDrawText`、`InstructorGacha*`、`GachaScreenExtras`（`ui.gacha.wallet.more`）、`LineageCardDraw*`（無中文字串）。
- `GACHA_CURRENCY_LABEL`、`GACHA_LOADING_TEXT` 常數：保留為繁中原文表，既有測試仍比對它們。
- 保底與價格邏輯、存檔、RuleVersion 未動。

## 另外發現（未修，不在本次範圍）
- `ui/core/GachaApiTexts.ts` 的 `tenNoteOf` 內，正規式 `/^SR\x08/` 的 `\x08` 是 backspace 字元，不是單字界 `\b`。結果是 SR 判斷永遠不中，舊池的十連小字一律寫 SSR。行為沒改（本補丁保留原位元組），需要另開修正。

## 測試
- 新測試 `tests/HardcodedGachaI18n1230a.test.ts`：5 項（申請檔有 maxWidth、繁中與程式後備一字不差（含表格與常數形式）、佔位符連續、三語佔位符一致、錢包文字接上翻譯函式且沒給翻譯時仍為原文）。
- 轉蛋相關測試套件（`GachaResultTexts`、`GachaShowcaseBanner`、`GachaPoolSwitcher`、`GachaApiTexts` 等 92 個既有套件）加本測試，合計 93 項全過。
- `npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- `node tools_node/i18n-requests-check.js`：exit 0（新檔的 en／ja 譯文超寬警告，交翻譯管理員縮短；「與既有鍵同字」的 reuse 提示有 2 條，未採用，因為 `dev.res.tickets` 是開發用鍵、`ui.tally.card.owner` 語境不同）。
- 全套 `I18N_BASE_REF=d8b852c13e npm run test:unit`（兩支補丁都在、最終提交）：6 項紅 / 23900 過 / 4 略（共 23906）。紅的 6 項都與本補丁無關：5 項是缺圖（遠端缺約 44 張圖，`ENOENT` 與圖資料清單過期），1 項「價格促銷不讀」是守門測試，它把路徑含 `shop` 的檔案都當成價格檔（本工作樹目錄名 `wt-shop` 觸發，不是程式內容）。

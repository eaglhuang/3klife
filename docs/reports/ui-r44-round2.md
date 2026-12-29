# UI r44 第二輪：提親、統兵評價返回、提親與統兵翻譯鍵

底：cloud/v66-r43（1a919dde5）＋既有六個補丁（prisoner、letters、equip icon、popup reopen、behead、city table scale）。量測檔不進補丁。

## 補丁（各一項，紅測試先行）

1. `docs/patches/ui-marriage-notice-slot-r44.patch`（sha256 007438a9…）
   - 問題：配偶已滿且有提親時，mpNotice（h240）壓住嫁妝列、兩個細查鈕與細查列。
   - T 裁示選 b、不加新列：提示優先，嫁妝列在該狀態隱藏。
   - 改動：`marriageNoticeSlot()`（MarriageProposalLayout.ts）；reflow 把提示放到嫁妝列位置；控制器 `mpGift` 在有提示時設為不顯示。
   - 紅測試：MarriageNoticeSlot.test.ts（直屏、橫屏各 2 條）→ 紅（函式不存在）→ 綠。

2. `docs/patches/ui-rating-back-corner-r44.patch`（sha256 78afa2ba…）
   - 問題：統兵評價彈窗的返回鈕在左下（popup.back）。
   - 改動：只在 CommandRatingPanel.ts 設 `back: false`；右上 × 即返回。共用 kit 不動。
   - 紅測試：CommandRatingBackCorner.test.ts → 紅（左下鈕仍存在）→ 綠。

3. `docs/patches/ui-marriage-rumor-keys-r44.patch`（sha256 b4292170…）
   - 問題：statProbeLine、matchRumorLine、rumorRouteName 寫死繁中。
   - 改動：三個函式加可選翻譯參數（缺省為 zhOnly，繁中一字不變）；提親控制器傳入自己的 tr。新增 5 個鍵：ui.rumor.line、ui.rumor.route_all、ui.rumor.route_total、ui.probe.stat_unprobed、ui.probe.stat_box。
   - 申請檔：i18n-requests/marriage-rumor-keys-r44.json（欄位只用 key、zhTW、screen、maxWidth、note）。i18n-requests-check：OK，無錯誤（417 個既有警告）。
   - 測試：MarriageRumorKeys.test.ts。

## 守門與結果

- 焦點測試：MarriageRumorKeys、MarriageNoticeSlot、MarriageProposal、MatchRumor、PedigreeProbe、BondingSetup、CommandRatingBackCorner、CommandRating、UiKit，加三支守門（IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard）：全綠。
- 補丁鏈：六個既有補丁＋三個新補丁逐一 git apply 通過；鏈上 10 個檔的 blob 與工作樹 sha256 相同。
- tsc：除量測檔 BaseCheckLayout.test.ts（未入庫的量測檔）外 0 錯。

## 翻譯核對（lite-reader）

- 79 個鍵：四語系都沒有的有 73 個；其餘 6 個已有。
- 除了本輪新增的 5 個，其他鍵都已有申請檔，未申請 0 個。
- 已申請的鍵仍需要翻譯落地；在那之前 en／ja／zh-CN 會露出繁中後備。
- 寫死中文的細查與鄉評函式已改走翻譯鍵（上面第 3 項）。

## 未做（T 要求但本輪未完成）

- 書信英文直屏送禮鈕 64%：本輪未找到該鍵的申請檔，未標 maxWidth。
- 量測仍未完成：外交送禮、外交信件與結果頁、情報窗（屬大地圖組，只報告）、監獄頓悟窗、斬首確認窗。
- 行高 42>30 的量測算法：未查清，不當作已確認。
- 使用 uxHeader 的呼叫端（共用標頭，T 裁示不改；返回鍵位置以 UxDraw.ts:208 為準，各頁需個別確認）：
  - ui/coreux/RivalBoard.ts:56、WarehouseLayout.ts:118、YearEndLayout.ts:17、LordsBoardLayout.ts:17、SettingsLayout.ts:83/150/197、DeployFormationLayout.ts:92、GovernorHallLayout.ts:186、BondingPairLayout.ts:340、CeremonyDrawLayout.ts:85、MoreMenuLayout.ts:53、ShopHomeLayout.ts:36、DailyDispatchLayout.ts:131、CityCardLayout.ts:19、DrawResultLayout.ts:98/129/130、MailboxLayout.ts:193、AlbumLayout.ts:314、BattleResultLayout.ts:322/333、ChronicleLayout.ts:17、BagLayout.ts:161、RecruitLayout.ts:51/140/169

子代理：lite-reader 1 次（本輪，翻譯核對）、lite-writer 0 次（本輪；提親量測為上一批的 1 次，已列）、其他 0 次。

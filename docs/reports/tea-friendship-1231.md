# 泡茶好感 +3 與傭兵好感不計上限（tea-friendship-1231）

基準：fbad04cdd9＋r13。補丁 docs/patches/tea-friendship-1231a.patch 已驗證可乾淨套在 r13。未推送、未動遊戲分支。

## 兩題行號（r13＋補丁）
- (10) 泡茶好感：ui/life/TeaBrewWiring.ts:43 teaSeasonFriendship（每季第一杯、在場武將各 +3、不分好壞）；ui/life/cocos/LifeProtoScene.ts:6213-6220 接線；ui/life/cocos/LifeTeaPanel.ts:205 出茶先入帳、:249-255 結果頁說明。
- (9) 傭兵好感：現況已不計上限，未改碼。寫入只在 core/systems/MercenaryTrialDay.ts:22（經 GameSession.ts:2124），不經 FriendshipService。補測試於 tests/TeaSeasonFriendship.test.ts。

## 做法與開法
- 「本季第一杯」沿用現有 lifeStreetDay 泡茶次數，不加存檔欄位。好感走 FriendshipService.add（reason tea_brew），由 GameSession.ts:1739 的季上限夾住。
- 數值在 assets/resources/data/life/tea-brewing.json 的 seasonFriendship: 3（標暫定）。結果文字走 i18n-requests/tea-season-1231.json＋繁中後備字。
- 開法未變：預覽版網址加 ?teaBrew=1。

## 驗證
- tsc 0 錯；i18n-requests 檢查 OK。
- 全套單元測試：24654 條，過 24649，紅 1（翻譯檔管理規則，既有），略 4。I18nMissingKeys、UiSelfDrawGuard 未紅。
- 十年（一次，gentry 種子 1）：走到第 11 年，40 季，卡住 0，錯誤 0，負糧 0，破產 0。驅動不走泡茶面板，泡茶未量到；未驗存讀；未做 8 組對照。沒實看畫面。

## 四題自查
1. 有得選：部分。選茶與停水溫影響請喝茶好感；季獎勵不因好壞而變，無第二種獎勵選擇。
2. 有回應：部分。結果頁即時顯示；好感在既有介面可見。
3. 接得上：是。進 FriendshipService，接既有好感系統與存檔。
4. 可以調：是。資料檔、標暫定。

## 矛盾與缺漏（需裁）
- 「未給獎勵」：全樹、補丁、各分支都找不到此字串，已以三句新說明取代。
- 「不得出現喝酒」：請喝茶反應台詞來自 assets/resources/data/dialogue/gift/zh-TW/tag_tea.json，約 19 句含「酒」，泡茶畫面會顯示。未改（送禮台詞檔）。TEABREW.comment.good.02、bad.04 含酒字，但 commentKeys 無程式使用。
- 季獎勵對象為面板在場武將（最多 3 位），是我的解讀，待確認。
- 第一杯時店裡沒人：次數仍記，本季獎勵失效（無欄位可記）。
- 少年：泡茶與請喝茶原本無年齡判斷，本次未加。酒限制見 core/systems/AdultGate.ts:3-10；未成年酒句換茶句見 resources/data/minor-tea-lines.json。

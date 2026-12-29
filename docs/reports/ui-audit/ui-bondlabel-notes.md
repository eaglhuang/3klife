# 求籤令字被提親機率鈕蓋住（結緣配置，橫屏）

## 根因
- 節點由版面 JSON 定位：assets/resources/ui-spec/layouts/bonding-setup-main.json，父節點 bondCard（1200x880，置中）。
- 執行期入口：ui-spec/screens/bonding-setup-screen.json（layout = bonding-setup-main）。
- oracleTokenLabel 原為 bottom 18、right 220；btnProposalOdds 為 bottom 12、right 216。兩者在卡內座標完全重疊（x 800..980 對 804..984，y 822..862 對 820..868）。
- 與 viewport 無關（卡置中，子節點以卡為錨），所以 1920x1080 也會重疊。

## 修法（只改版面 JSON，不動 LobbyScene.ts）
- oracleTokenLabel：bottom 18 → 72，right 220 → 24。
- 新框：卡內 x 996..1176，y 768..808。位於名士占卜鈕（y 820..868）正上方，不碰任何鈕。
- 直屏檔 bonding-setup-main.portrait.json 未改。

## 測試
- 新檔：tests/BondingOracleTokenOverlap.test.ts。1920x1080、1280x720、844x390 三組，字框與提親機率、名士占卜兩鈕不相交；另測字框在畫布內。
- 修前：3 組紅（相交）。修後：4 綠。
- 相關綠：OracleTokenText、BondingSetup（19）、CoreUxBondingPair、BondingJealousyMount、BondingAvatarSlots、HiddenLineage、PedigreeProbe、IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard；其餘含 bonding-setup 字樣的測試也全綠。
- npx tsc -p tsconfig.test.json --noEmit：error TS 行數 0。
- 單檔語意檢查（新測試檔）：0 錯。

## 殘留（未處理，需使用者決定）
- 新位置仍壓在 MotherTree 面板（x 830..1160、y 554..814）上，屬面板背景疊字，視覺未實機確認。
- hiddenLineageLine（x 834..1150、y 762..812）文字框與新字框有重疊；該行平常為空字串，探查後才有字。測試只管鈕，不管文字框對文字框。
- 若要連這兩處也清，需要重排底部列，範圍較大，未做。

## 補丁
- out/ui-bondlabel-r54.patch：git apply --check 在乾淨 78e744fe1 通過。

## 舊補丁檢查（同一工作樹規則，臨時樹已刪）
- ui-morebtn-r54.patch：可套 r54；單檔語意檢查 HallLandscapeChrome.ts 新錯 0、HallMoreButtonClear1280.test.ts 新錯 0；@ccclass 位置正常。
- ui-generallist-back-r51.patch：不能套 r54（general-list-main.portrait.json、GeneralListLayout.ts 衝突，GeneralListBackSortOverlap.test.ts 已存在於 base）。未能產生套用後檔，單檔檢查無法做。
- ui-nurture-bubble-r51.patch：不能套 r54（NurtureHubModel.ts、tests/NurtureHubModel.test.ts 衝突，NurtureHubBubble.test.ts 已存在於 base；相關修正已在提交 796b73677）。未能做單檔檢查。

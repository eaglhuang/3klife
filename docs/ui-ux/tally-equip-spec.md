# 虎符裝上／換／卸下搬進新版「裝備」分頁（給雲端寫）

寫的人：UI 製作組，2026-12-26。版面 UIUX專家已同意，可以動工。兩份有出入時，以他的 `docs/ui-ux/spec-1227b.md` 第三節（`fix/result-e-1225` 6b3d13c00a）為準；這份補規則出處與驗收。

## 從哪個底開始
`cloud/stack-1226-e` 最新，加上 `feat/detail-data-on-1226e` 的 最新四筆（ca707aae67 起，含小籤門檻那筆，已確認可單揀）。這幾筆動到同樣的檔，先收再寫，免得撞。

## 目標
玩家在新版武將詳情的「裝備」分頁就能給武將裝、換、卸虎符，不必再進舊版「適性」頁。只換畫面，不改規則、存檔、扣忠誠的算法。

## 版面（直 375×812、橫 812×375）
- 位置：「裝備」分頁最上面，古書、秘寶格往下移；橫拿放左欄，裝備格放右欄。
- 已裝：左邊共用虎符卡，右邊名稱、品階、兵種，下面「更換」「卸下」；點卡片看說明。
- 沒裝：一張空格卡，加一顆「裝備虎符」。
- 挑選：開共用虎符清單，一次列出全部。已裝在別人身上的也列出並標那個人的名字，但不能選（舊規則就不能直接搶）。沒有可用的要寫明。
- 更換、卸下：確認窗用左右兩顆大鈕加勾、叉，寫「忠誠 N → M」。更換只扣舊虎符的卸下分數。
- 本季已變更過：說明下季才能再換，再問一次是否強行沒收（忠誠降 30），同樣兩顆大鈕加勾叉、寫「忠誠 N → M」。
- 不在自己名冊的武將：不顯示這一區。
- 可按的地方至少 44×44 css；沿用寶藍琉璃金，不改白瓷。

## UIUX 的四個條件
1. 卡片用戰場同一張標準虎符卡。
2. 更換、卸下、強行沒收的確認窗：左右兩顆大鈕加勾叉，寫「忠誠 N → M」。
3. 清單裡已裝在別人身上的要標名字。
4. 橫直都附實拍（UI 製作組拍）。

「忠誠 N → M」的 M 只能試算，不可先改資料：用純函式 `applyTallyLoyaltyChange`（`assets/scripts/core/systems/TigerTallyLoyalty.ts`）帶目前狀態、品階、季數，它已含連續季加倍和 0～100 限制；不 `ok` 就是本季已換過。`isGachaHero` 的武將固定 100，寫「忠誠不受影響」。沒有紀錄時以初始值算，要和 `GameSession.changeTallyLoyalty` 一致。沒收請用沒收自己的規則試算，並用測試核對試算值等於實際結果。

## 用現成元件，不要自畫
- `assets/scripts/ui/kit/UiTallyCard.ts`：`mountTallyCard`（尺寸用 `slot`）
- `assets/scripts/ui/kit/UiTallyList.ts`：`mountTallyCardList`
- `assets/scripts/ui/kit/UiPopup.ts`（確認窗）、`UiButton.ts`
- 型別在 `UiTallyTypes.ts`；用法看 `docs/ui-ux/ui-tally-card-interface.md`、`ui-kit-interface.md`

## 規則照抄這裡（舊頁現在的行為）
`assets/scripts/ui/components/character-ds3/CharacterDs3AptitudeChild.ts`：
- 可用的虎符：`session.tallyCards` 裡沒被 `session.tallyHoldings` 佔用的（`_onPrimary`）。
- 裝上（`_confirmPick`）：空槽先 `changeTallyLoyalty(id,'equip',新品階)`；更換只做一次 `changeTallyLoyalty(id,'unequip',舊品階)`。`ok` 才 `unequipTally(舊)` 再 `equipTally(新)`。
- 卸下（`_confirmUnequip`）：`changeTallyLoyalty(id,'unequip',品階)` 成功才 `unequipTally`；不 `ok` 就轉沒收確認。
- 沒收（`_confirmConfiscate`）：`session.confiscateTally(id)`。
- 裝上後的插卡演出文字：`EVENT_NAMES.TallySpiritInserted`。
- 顯示字串與說明：`assets/scripts/core/systems/TallySlotView.ts`。按鈕字寫死中文，搬過來要走翻譯鍵。
建議把上面流程抽成一支不依賴 cc 的共用邏輯，舊頁、新頁共用，不要抄成兩份。

## 改哪裡
- `assets/scripts/ui/general-detail/`：`GeneralDetailScreen.ts`（gear 分頁）、`GeneralDetailLayout.ts`（直橫位置）、`GeneralDetailPortraitWire.ts`（接 session；`attachEquip` 是現有裝備嵌入頁）。
- 不動 LobbyScene、存檔、戰鬥規則；翻譯只送 `i18n-requests/`。
- 圖走 ResourceManager，不直接 `resources.load`。不用 `as`，不用裸 console.log。
- 直橫共用同名字節點，描邊、置中會殘留到另一個方向：兩邊樣式不同就取不同名字。

## 驗收
- 測試：空槽裝上、更換（只扣一次忠誠）、卸下、本季已換過→沒收、沒有可用虎符、不在名冊。
- 相關測試離開碼 0，`npx tsc -p tsconfig.test.json --noEmit` 0 錯，`node tools_node/check-ui-selfdraw.js` 通過。
- UI 製作組拍直橫實圖後送 UIUX 蓋章。
- 完成前「更多」鈕不可拿掉。

## 同一批順手
- 忠誠小籤的點擊區至少 44×44 css，而且不和左右換人箭頭重疊（橫拿現在貼得很近）。
- 直拿「舊版頁」鈕先改字叫「更多」，和橫拿一致；虎符等功能都搬完才拿掉，由大地圖組處理。

## 之後同一批
定位、特質、壽命、精力、來源、師承補進資料頁；版本圖鑑併入「資料」。舊頁來源在 `assets/scripts/ui/components/general-detail/`：壽命、精力在 `GeneralDetailBasicsChild.ts`，師承在 `GeneralMentorLine.ts`，定位、特質在 `GeneralDetailOverviewChild.ts`，隱藏因子在 `assets/scripts/ui/core/HiddenFactorText.ts`。
寄宿戰魂、傳承譜與道場之後再搬（等 UIUX 版面）；專家視圖開關不搬。

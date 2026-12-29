# 運氣（LUK）洩漏全專案掃描 r55

基底：cloud/v66-r54（78e744fe1d）。判定函式：core/systems/LuckVisibility.ts `isLukVisible`（只看 isVisible===true）。
狀態：掃描，未改程式。「可同法修」者由名冊補丁處理。

| 畫面／元件 | 檔:行 | 顯示 | 有 isLukVisible | 玩家可達 | 建議 |
|---|---|---|---|---|---|
| 武將名冊列 | ui/components/GeneralListComposite.ts:574、197 | 運數值 `set('Luk', g.luk ?? 0)`，無判定 | 否 | 有：LobbyScene.ts:3661 → :12866 | **可同法修**（名冊補丁） |
| 名冊依運排序 | GeneralListComposite.ts:99；ui/core/GeneralListSort.ts:24-33 | 排序鍵直接用 g.luk，隱藏值仍洩漏順序 | 否 | 有（同上） | **待 T 裁示**：改排序行為，不在本補丁內 |
| 名冊 pickerMode（關係圖選人） | LobbyScene.ts:6001-6011 | 同一個 GeneralListComposite | 否 | 有 | 同名冊一併修 |
| 武將詳情・總覽 | ui/components/GeneralDetailOverviewMapper.ts:347 | 「運」 | 是（r55 LUK v2 已改為「未知」） | 有 | 無需改 |
| 武將詳情・數值（藍底） | ui/components/general-detail/GeneralDetailStatsChild.ts:304-309 | 運列 | 是（r55 LUK v2） | 有 | 無需改 |
| 武將詳情・藍底 Model | ui/general-detail/GeneralDetailModel.ts:161-170 | hidden 旗標 | 是 | 有 | 無需改 |
| 武將詳情・深褐 | ui/components/character-ds3/CharacterDs3StatsChild.ts:103、384 | 未知／條長 0 | 是（r54 已含） | 有 | 無需改 |
| 譜牒／血統比較 | ui/core/LineageCompareModel.ts:128-136；ui/coreux/LineageComparePopup.ts:103 | 父母子三欄，隱藏顯示 ??? | 是 | 有：GeneralDetailComposite.ts:499 → coreux/LineageCompareEntry.ts:22-28 | 無需改（「???」字樣另案統一，見下） |
| 教官／培育場次 | ui/components/NurtureSessionMapper.ts:94；ui/core/NurtureFlowController.ts:1061-1073 | 運列不顯示數值（TrainingKind 不含 luk，core/systems/NurtureSystem.ts:42） | 否（但無值洩漏） | 有：LobbyScene.ts:852、3819 | 無需改 |
| 結緣／提親 EP 預覽「天命 ±N」 | ui/core/BreedingPreviewPresenter.ts:31 | 天命波動由父母平均 LUK 決定（core/systems/BreedingSystem.ts:453、941），間接洩漏 | 否 | **不可達**：BondingSetupController 無呼叫端 | 不改（不可達） |
| 快速檢視 GeneralQuickViewTexts.ts | ui/components/ | 無運相關字串 | — | 戰場 BattleHUD.ts:371 | 不改 |
| 招募／轉蛋 | ui/core/GachaApiTexts.ts | 「天命值」為抽數計數，非 LUK | — | 有 | 不改 |
| 出征選將 DeployComposite／ComboRosterPanel、結算 ResultPopupComposite | ui/components/ | grep 無 luk 字樣 | — | 有 | 不改（未細讀） |
| 戰報 | ui/ 全域 grep | 無數值；說明文字 FieldGlossary.ts:58 | — | 有 | 無需改 |
| 搜尋 GeneralSearch.ts | core/storage/GeneralSearch.ts:35-36 | 僅 GeneralDataDebugPanel.ts:6 引用 | 否 | **不可達**（無掛載） | 不改 |

## 未完成（掃描範圍外）
- 招募抽卡結果卡、MarriageProposalReflow.ts、出征 DeployComposite 細節、結算與戰報逐行讀取。
- ChildFactorExpectation 機率文字是否呈現運相關數值。
- ColLuk 欄頭的實際可見性。

## 另見：「???」字樣不一致（非洩數值）
- 譜牒／血統比較（LineageCompareModel.ts:128-136）隱藏時仍寫「???」，與「未知」不一致。另案統一。

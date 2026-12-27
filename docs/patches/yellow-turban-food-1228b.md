# 黃巾關街坊送糧（commit 8a0eaa4fa8，worktree wt-food，基於 origin/cloud/stack-1228-b，未 push）
- 數值：encounters.json 黃巾關 `sortieFoodFloor: 20`；判定 FirstYearFlow.firstYearSortieFood（開關開＋新流程存檔＋firstYearStory）。
- 做法：戰場帳本用，不入庫。理由：不加存檔欄位時，入庫版可「補到 20→錢莊換黃金→再進場再補」重複領。
- 結果：府庫不因此增加；戰後照舊扣本場消耗、夾 0（原有的糧會先被扣，送的糧不留存）。重打／再戰每場都是下限 20，不累加。
- 路徑：出征帳本組裝處 buildRosterSortieInput；首戰 BattleScene、再戰 BattleSceneFlow 都傳關卡；戰場內代打／手動同一本帳。
- 提示：battle.log.neighbor_food（戰報＋提示條），只在真的補了才出現；申請檔 i18n-requests/PROG-yellow-turban-food-1228b.json。
- 範圍註記：判定看關卡不看年份，黃巾關拖到第二年或打贏後重打同樣有下限；若要嚴格限第一年需另加條件。
- 驗證：tsc 0 錯（測試用 require 載入 BattleSceneFlow）；FirstYearSortieFood 8/8（拿掉下限／關卡條件／開關條件／再戰接線皆轉紅）；
  YellowTurban、SixYouths、Rematch、DeckLoading、SortieDeploy、BattleI18nBatch4、I18nRequests、RuleVersionContract 全過；RULE_VER 指紋一致、未遞增。
- 首次開戰 BattleScene 接線只有原始碼字串測試；未做實機畫面驗證，也沒重量測勝率（先前量測的保底 20 需搭教學保護才 100%）。

> 補充：判定看關卡不看年份。改到 tests/PreviewSortie.test.ts 的接線字串（多一個參數）。出征前面板仍顯示未補的軍糧，戰後明細的扣糧數可能大於府庫實扣。

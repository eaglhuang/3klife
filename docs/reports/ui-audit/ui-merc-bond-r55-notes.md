# ui-bondlabel-r55 筆記（結緣底列 + 密考列避讓）

基底：674c624c53（detach）。補丁：out/ui-bondlabel-r55.patch（已含原補丁內容＋本輪改動）。

## 檔案
- assets/resources/ui-spec/layouts/bonding-setup-main.json
  - oracleTokenLabel：bottom 16 / right 408 / 寬 130，styleSlot 改 bonding.label.oracle（原補丁）。
  - pedigreeProbeLine：bottom 6 → 60（上移 54px，本輪）。直屏未動。
- assets/resources/ui-spec/skins/bonding-setup-screen.skin.json：新增 bonding.label.oracle（原補丁）。
- tests/BondingOracleBottomRow.test.ts：12 項。本輪新增 4 項，測 pedigreeProbeLine 與底列三者、MotherTree、hiddenLineageLine 互不相交（四尺寸）。

## 密考列避讓（本輪）
- 修前（橫屏 1920x1080 設計座標）：pedigreeProbeLine (612,928,520x46)，與 oracleTokenLabel (1022,924,130x40) 相交（x 1022..1132、y 928..964）。
  - 與 MotherTree、hiddenLineageLine、btnOpenOracle、btnProposalOdds 不相交。
  - 直屏修前不相交（只與 hiddenLineageLine 上緣貼齊 y 1204，屬貼邊不算相交）。
- 修後：pedigreeProbeLine (612,874,520x46)，底緣 920 < 字框頂 924。
  - 橫屏 844x390 同樣（x 820.6，y 874..920）。
  - 與 MotherTree (x≥1190)、hiddenLineageLine (x≥1194)、btnProposalOdds (x≥1164)、btnOpenOracle 皆無 x 重疊。
- 紅綠：修前 pedigree 測試 2 項紅（1280x720、844x390）；修後 12/12 綠。

## 驗證
- IterableSpreadGuard 3/3、I18nMissingKeys 4/4、UiSelfDrawGuard 4/4，皆綠。
- bonding 相關測試（Bonding*.test.ts、CoreUxBondingPair、RivalBonding）全綠。
- npx tsc -p tsconfig.test.json --noEmit：0 錯。
- diag2.js：tests/BondingOracleBottomRow.test.ts 0 錯。
- git apply --check：乾淨 674c624c53 通過。
- 疊套：依序套 ui-gacha-fit-r55、ui-merc-opaque-r55、ui-gacha-detail-r55 後，ui-bondlabel-r55 --check 通過。

## 未做／殘留
- 字寬為保守估算（每字 1em），未經引擎實測。
- 直屏 pedigreeProbeLine 與 hiddenLineageLine 只貼邊（y 1204），未重疊，未改。
- 任務卡鎖：派工單寫略過，未提供 task-id，未執行 task-lock（CLAUDE.md 硬規則 #0 要求上鎖，需由派工單方確認）。

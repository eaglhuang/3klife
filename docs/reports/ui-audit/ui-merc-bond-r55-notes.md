# r55 兩個小補丁說明（甲：傭兵面板不透明；乙：結緣底列重排）

## 甲：轉蛋傭兵池面板半透明（out/ui-merc-opaque-r55.patch）
- 根因：面板由 LobbyScene 呼叫 createGachaPlainButton（ui/core/GachaScreenExtras.ts）建立，底色 alpha 寫死 235。LobbyScene 不能改，所以改這個建立函式。
- 修法：底色 alpha 235 → 255。同函式建的 GachaMercenaryEntry、MercenaryPoolBack 已被 dressGachaPage 換成 premium 底，不受影響。
- 紅綠：新測試 tests/GachaMercenaryPanelOpaque.test.ts。修前紅（alpha 235 ≠ 255）；修後綠。
- 測試需要補 cc 列舉（Button.Transition、Label.Overflow、Widget.AlignMode 等），測試內 prepareCcEnums 補上。
- 相關綠：GachaBannerConsistency（10）、SolidBackgroundAlpha（7）、UiSelfDrawGuard、IterableSpreadGuard、I18nMissingKeys。
- git apply --check：乾淨 674c624c5 通過。

## 乙：結緣底列重排（out/ui-bondlabel-r55.patch）
- 目標（橫屏，同一排由右到左）：名士占卜（x 1356..1536）｜提親機率（x 1164..1344）｜求籤令 ×N（字框右緣 = 提親機率左緣 − 12）。
- 改動：
  - bonding-setup-main.json：oracleTokenLabel 由 bottom 18 / right 220 / 寬 180 改為 bottom 16 / right 408 / 寬 130，styleSlot 改為 bonding.label.oracle。
  - bonding-setup-screen.skin.json：新增樣式槽 bonding.label.oracle（同 meta，加 horizontalAlign RIGHT）。舊 bonding.label.meta 不動（portrait 仍用）。
  - 新測試 tests/BondingOracleBottomRow.test.ts（8 個）。
- 數字（橫屏 1920x1080 設計座標，卡內絕對座標）：字框 x 1022..1152、y 924..964；MotherTree x 1190..1520、y 654..914；hiddenLineageLine x 1194..1510、y 862..912。三者互不相交，且與 MotherTree、hiddenLineageLine 不相交。
- 「求籤令 ×99」寬度：以每字 1em 保守估算 7×18 = 126 ≤ 130，放得下。
- 畫布模型：比照 AdaptiveResolution.pickResolutionPolicy（窗比設計窄用 FIXED_WIDTH，否則 FIXED_HEIGHT）。直屏 390x844 為寬固定，820x1180 為高固定。
- 直屏 bonding-setup-main.portrait.json 未改；測試核對 390x844、820x1180 三者互不相交，目前已綠。
- 紅綠：修前 5 項紅（橫屏重疊、順序、12px、靠右對齊樣式槽）；修後 8/8 綠。
- 相關綠：與 bonding-setup 相關的 37 個測試，加上 IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard，全部綠。
- git apply --check：乾淨 674c624c5 通過。

## 殘留（需使用者決定）
- pedigreeProbeLine（譜牒密考結果列，card 內 x 252..772、y 828..874）與新字框（card 內 x 662..792、y 824..864）有重疊。該列平常為空字串，按譜牒密考後才有字。這不在派工單指定的檢查範圍內，測試未涵蓋。若要清掉，需縮窄該列寬度（會影響密考文字換行），未做。
- 字寬為保守估算（每字 1em），未經引擎實測。
- 「直屏 bonding 底列」未改（派工單只要求橫屏同排）。

## 守門與檢查
- npx tsc -p tsconfig.test.json --noEmit：0 錯（log 為空檔 out/tsc-r55-B.log）。
- 單檔語意檢查（diag2.js）：tests/BondingOracleBottomRow.test.ts 0 錯；tests/GachaMercenaryPanelOpaque.test.ts 0 錯。
- 任務卡鎖：依派工單略過（未執行 task-lock）。

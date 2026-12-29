# 13 戰報「戰況摘要」素黑框＋暗紅方鈕，字小，未套正式畫風

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
戰報頁的「戰況摘要」是素黑框，中間只有「尚無自動結算的戰報」一行小字；底下「閉」是暗紅純色鈕，字很小。整體不像大廳的木紋與金邊，像沒做完。

## 重現步驟
1. 大廳右上 ☰ → 戰報（開出「戰況摘要」）。
2. 看黑框內「第 1／1 頁・共 0 筆」與「尚無自動結算的戰報」小字。
3. 看下方「閉」暗紅鈕。

## 嚴重度
難看（字小、像沒做完）

## 建議歸組
戰報黑框與方鈕畫風

## 建議修法
黑框改用大廳同款深棕金邊面板；字級加大到可讀；閉鈕改用大廳的金邊鈕樣式。

## 原始碼檔:行
標題「戰況摘要」：assets/scripts/ui/core/JournalTexts.ts:20（UI_OFFLINE_BATTLE_SNAPSHOT）、assets/scripts/ui/core/BattleReviewController.ts:91。空態「尚無自動結算的戰報」：BattleReviewController.ts:94、:97；assets/resources/ui-spec/layouts/battle-review-main.json:128（reviewEmptyLabel）。暗紅鈕樣式來源：未查到

## r48 是否已修
未驗

## 截圖
shots/13-battle-review-dark-box-390x844.svg


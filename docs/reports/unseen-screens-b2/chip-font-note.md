# 給 UIUX：首訪找人進度小標字級

- 1280×720 小標字級 22，低於 MIN_FONT_CSS 12×2＝24（assets/scripts/ui/life/StreetPanelLayout.ts:22）。
- 22 來自原本基準公式 max(20, 寬高短邊×0.031)，本次補丁沒改它。抬高會碰到小標底緣 21% 上限與舊版面測試。
- T 裁示：維持，交 UIUX 參考。
- 最長名字加地點時尾端以「…」截掉；「還差 n 人」排在名字之前，不會被截（讀程式確認，沒實機看）。
- 390×844 以及 1280×720 英文版會遇到截字。字寬是估算值。
- 補丁：docs/patches/first-visit-count-anywhere.patch

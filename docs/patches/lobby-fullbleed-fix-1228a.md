# lobby-fullbleed-fix-1228a

套用順序：pkg/1228-a3 → lobby-fullbleed-1228a → lobby-thumb-1228a → 本補丁。

直拿 iPhone（沒有網址列時）畫布上緣＝安全區＋留白：其他場景 50（不變），大廳場景 18。

要調整只改一行：`build-templates/web-desktop/responsive-frame.js` 第 12 行 `const LOBBY_TOP_BLUR = 18;`

- 50：大廳退回與其他頁相同
- 0：大廳貼安全區

大廳場景上開的面板沿用大廳的值（逐面板切換會改畫布高度、畫面跳一下）。未用真引擎、真機驗過。

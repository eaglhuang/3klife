# 06 任務板「Lantern Festival」卡缺少「Who's best」列

- 頁面：任務板（Missions / 內政入口）
- 尺寸：1280×720（390 版同樣有四張卡）
- 問題：「Lantern Festival」卡沒有「Who's best」武將列，其他三張都有，版面不一致。
- 嚴重度：低
- 看圖判斷：
- 畫風：任務板與其他頁一致，深色底、金邊卡片。
- 整片空白：無。
- 像沒做完：可能是資料未填（推薦武將為空），需人工確認是否為預期。

- 紅框：紅框 6：「Lantern Festival」卡底部空的「Who's best」區塊。
- 截圖（dpr 2，webp 內嵌於 SVG）：
  - 1280：![06 1280](06-missions-card-1280.svg)（webp 314KB）

- 文字證據：ui-audit-en/txt/ 同名 txt（scene 與可見文字列表）。
- 測試條件：?lang=en，v65 伺服器 127.0.0.1:8765，自動化點擊。

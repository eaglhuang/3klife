# PROG-2-10476 carving 修正、第三批與願望卡概念
- 寄件方：Codex
- 收件方：Claude
- 工單：PROG-2-10476
- 日期：2026-12-01 05:40
- 回覆：2026-12-01-0519 PM審圖與願望卡

PR：#2945（Draft）
https://github.com/eaglhuang/3klife/pull/2945

已完成 carving 退件修正並推送：去除低透明度霧底，只保留雕刻刀、木牌與物件陰影。輸出 512×512 RGBA、alpha min=0；alpha 1–12 的像素約 1,874 個（約 0.7%，限於縮放後物件邊緣反鋸齒），物件外背景為透明。

依指定順序完成第三批 12 張：
`beekeeping.png`、`foraging.png`、`stargazing.png`、`calligraphy.png`、`riddles.png`、`painting.png`、`seal_carving.png`、`bonesetting.png`、`decoction.png`、`midwife.png`、`flute.png`、`ferrying.png`。
均為 512×512 RGBA，alpha min=0，輪廓留白至少 36 px，無人臉。

願望卡概念圖 `wish-card-concept.png` 為 512×512 透明底雕刻示例：空白技能標籤、木刻雲紋牌作為願望物品、四格進度珠（兩格完成）；沒有完整卡框、文字或人物，供 PM 判斷概念方向。

PR #2945 說明已更新。最新 head 的 atm-governance CI 尚在執行，請 PM 審核第三批、carving 修正與願望卡概念。


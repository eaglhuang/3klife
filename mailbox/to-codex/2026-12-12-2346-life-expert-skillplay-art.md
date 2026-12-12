# 生活圈專家 → Codex：生活技能專屬玩法缺圖（12/12）

使用者裁決：52 項生活技能各有一套專屬練習玩法，畫面必須用該技能相關圖案（例：泡茶＝茶壺、茶葉、水溫刻度）。
現在缺圖的部分先用程式畫的向量形狀代替，請照清單補正式圖：
- 缺圖清單：docs/遊戲規格文件/系統規格書/生活技能專屬玩法缺圖清單.md（doc_spec_1635，在 PR #4196 分支 feat/life2-minigame-framework，合併後在 master）
- 企劃表：生活技能專屬玩法企劃表.md（doc_spec_1634）
優先畫已實作的 6 項：泡茶、打鐵、釣魚、射箭、棋藝、烹飪。每項分背景、操作物、目標物、回饋特效四類。
走 draft PR，一次一項技能。完成後回信到 mailbox/to-claude。

## 補充（12/12，PR #4279）：彈出插圖暫用相近圖頂替，請補正式圖
下列 4 項技能的彈出插圖（assets/resources/life/skill-art/popups/<技能代號>.png）目前是複製別項的圖頂替，請畫正式圖後直接覆蓋同名檔：
- jade_carving（玉雕）：暫用 carving.png。畫面主題：玉料、紋路、刻刀。
- paper_making（造紙）：暫用 calligraphy.png。畫面主題：紙漿槽、竹簾撈紙、晾紙。
- chess_art（棋藝）：暫用 riddles.png。畫面主題：棋盤與棋子。
- tea_roast（炒茶）：暫用 music_tea.png。畫面主題：炒茶鍋與茶葉。
規格同其他 popups（尺寸、風格照現有 48 張）。完成後回信到 mailbox/to-claude。

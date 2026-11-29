# 主戰場 UI 規格書 — 文件前言與設計總則（前言 · §1）

> 這是 `主戰場UI規格書.md` 的「文件前言與設計總則（前言 · §1）」分片。完整索引見 `docs/主戰場UI規格書.md`。

> **2026-04-26 覆寫裁定：戰場 HUD 軍勢顯示**
>
> 1. 戰場 HUD 需顯示 `軍勢 Current / Sortie_Max`、`糧草 Current / Max`、`計謀點 Current / Max`、`場上部隊 Current / Limit`。
> 2. 虎符 / 部隊卡顯示 `投入兵力` 與 `糧草消耗`，例如 `投入 1000 兵 / 消耗 8 糧`。兵力不足、糧草不足、場上部隊已滿需各自有明確禁用態與 Toast。
> 3. 場上單位的生命條以 `Current_Troops / Unit_Troop_Cost` 顯示。退場返還剩餘兵力，被打光則全額計入戰損。
> 4. 戰報顯示 `出征軍勢`、`返還兵力`、`本戰損耗`、`城市兵源 Before -> After`、`補兵速度` 與 `預估恢復回合`；不再以抽象戰備損耗作為玩家主文案。
> 5. 後勤官摘要顯示軍糧上限與開局補給；參謀官摘要顯示計謀點上限與開局補點。（**2026-11-29 修訂**：這兩項摘要改由畫面最下方「輔助將領排」承載，見 §2.6，頂部不再放 chip。）
# 主戰場 UI 規格書 (Main Battlefield UI Specification)

> **文件目的**: 定義「三國 2.5D 策略對推遊戲」Demo 的主戰場 UI 佈局、元件樣式與交互邏輯，供 UI 設計師或 AI 生成視覺示意圖使用。
> **參考依據**: `demo_playbook.md` (doc_spec_0161) (v2026-03-15)、`keep.md` (doc_index_0011) (v2026-03-19)。

---

## 1. 設計總則 (Design Principles)

- **視角與構圖**: 遊戲採 **2.5D 俯視角** (Camera Pitch -52°, Yaw -32°)。UI 應配合棋盤「左下往右上延伸」的透視感，避免遮擋核心戰區。
- **裝置目標**: **Mobile First** (手機優先)。按鈕尺寸需適合觸控 (Touch-friendly)，重要操作區避開螢幕邊緣誤觸區。
- **美術風格**: 
  - **核心**: `deep-ink battlefield + cold tactical HUD + gold CTA`。
  - **統一性**: Battle HUD 與大廳 / 人物頁 / 商店仍屬同一套全域 UI 美術系統；差異只在戰場場景下，HUD 必須更低存在感、更強調導視與操作層級。
  - **主次**: 3D 棋盤與單位永遠是第一視覺主體，HUD 只負責框定資訊、指揮操作與戰況導視，不可把戰場蓋成 UI 桌面。
  - **分層**: Top HUD / TigerTally / Action Command 屬於指揮層；BattleLog / ControlBar / utility button 屬於次級工具層，存在感必須更低。
  - **限制**: 主戰場不主用人物頁的 jade-parchment 匾額語言，也不主用 collectible-card / reward-card 的商業框體；這些只在 reward、reveal、結算或特別彈窗層使用。
  - **與地圖解耦**: 全景地圖可以是夜景、清晨、陰天或晴天；那屬於場景底圖氣氛。HUD 常態語言不跟著晨昏換風格，只允許針對可讀性做亮度、透明度、描邊與陰影微調。
  - **配色**: 
    - **我方 (Player)**: 藍色/青色系 (Blue/Cyan) — 代表友軍、安全、可操作。
    - **敵方 (Enemy)**: 紅色/橘色系 (Red/Orange) — 代表敵軍、威脅、目標。
    - **強調 (Accent)**: 金色 (Gold) — 用於勝利、升級、Buff、關鍵技能。
    - **背景面板**: 半透明深色遮罩 (Dark Overlay, Alpha 60-80%)，確保戰場可視度。

---

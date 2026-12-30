# 傳承人物頁 UI 實作規格（e）

> 對應任務：PM 派工（2026-12-04 04:15）(e) ＋ AG-26 審稿修訂  
> 更新於：PR `#3096`（分支 `antigravity/scenario-and-shimen-specs`）  
> 說明：本規格僅供 UI 實作對接，不含美術風格描述；引導官畫面名「阿米」走 `ui.guide.name`。**敵將天生虎符（傳奇＋史詩）不在本次範圍。**  
> 對應資料檔：`assets/resources/data/family-default-art.json`、`assets/resources/data/family-genius-rules.json`

---

## 一、畫面用途與資訊區塊排列（由高到低優先序）

- **畫面用途**：展示子嗣之道場歸屬、傳承師指派、相性評分、奧義與家學承繼狀態（孩子姓自家姓、拜師不改姓）。
- **優先序排列**（上→下／左→右相對比例區塊）：
  1. **道場區塊**（最高優先，頂部橫幅 `y: 0.82..0.96`）
  2. **傳承師區塊**（左欄上 `x: 0.04..0.46, y: 0.48..0.80`）
  3. **相性區塊**（左欄下 `x: 0.04..0.46, y: 0.14..0.46`）
  4. **奧義區塊**（右欄上 `x: 0.50..0.96, y: 0.48..0.80`）
  5. **家學區塊**（右欄下 `x: 0.50..0.96, y: 0.14..0.46`）

---

## 二、各區塊欄位、空值呈現（i18n key）與四語長度上限

| 區塊 | 顯示欄位 | 空值時呈現（i18n key） | 文字長度上限（字元／四語基準） |
|---|---|---|---|
| 1. 道場 | `dojoName`、`dojoBadgeId` | `ui.lineage.dojo.empty` | 中文 `12` 字／en `28` chars |
| 2. 傳承師 | `masterName`、`masterRarity`（N/R/SR/SSR/UR）、`masterRole` | `ui.lineage.master.empty`（顯示選擇按鈕） | 姓名 `8` 字／en `18` chars |
| 3. 相性 | `compatScore`、`compatTier`、`coupleBonusActive` | `ui.lineage.compat.empty`（灰階顯示） | 標籤 `10` 字／en `24` chars |
| 4. 奧義 | `familyArtName`、`artTier`、`artDescKey` | `ui.lineage.art.empty` | 標題 `10` 字／說明 `36` 字（en `80` chars） |
| 5. 家學 | `inheritedSkillIds[]`、`carryRatioPct` | `ui.lineage.family_skill.empty` | 技能名 `8` 字／數值 `6` 字 |

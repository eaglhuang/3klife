# 主戰場 UI 規格書 — AI 繪圖關鍵字、場景戰法變體、修訂記錄（§5–§7）

> 這是 `主戰場UI規格書.md` 的「AI 繪圖關鍵字、場景戰法變體、修訂記錄（§5–§7）」分片。完整索引見 `docs/主戰場UI規格書.md`。

## 5. 給 AI 繪圖的 Prompt 參考關鍵字

若使用 Midjourney / Stable Diffusion 生成示意圖，可參考以下關鍵字：

> **Keywords**: 
> Game UI design, Mobile game interface, Three Kingdoms strategy game, 2.5D isometric view, battle HUD.
> **Left sidebar**: Unit cards, medieval soldier icons (cavalry, infantry, archer), blue and gold borders.
> **Bottom right**: Action buttons, "Skill", "End Turn", gloss effect buttons.
> **Top bar**: Turn counter, resource numbers, health bars (blue vs red).
> **Style**: Clean, semi-realistic, RPG icons, translucent dark panels, high contrast text.
> **Context**: On top of a 3D grid battlefield, grassy terrain, chibi warriors.

---

## 6. 場景戰法視覺主題與立牌比例變體

> **整併來源**：夜襲戰場視覺規格提案.md (doc_spec_0078)、三國傳承 UI 布局說明書.md (doc_spec_0074)、策略戰場視覺與玩法融合設計.md (doc_spec_0082)
> **完整規格**：場景戰法觸發流程、Tile-State 預設、格子戰法區分，詳見 **戰法場景規格書.md (doc_spec_0039)**。

### 6.1 通用原則

- 場景戰法（Scene Gambit）使用 **預繪靜態背景**，背景圖在進場時載入後不再切換。所有動態效果僅透過格子特效（Tile Effect Prefab）呈現。
- 主戰場允許套用不同場景的視覺主題，但不可改動本文件既定的操作區位與 Mobile First 佈局。
- 立牌比例維持「主將約為一般小兵 2 倍高度」，敵營或物資營等戰術目標可使用與小兵接近尺寸的場景立牌呈現。
- 若加入敵營營帳、物資營或夜襲營火等世界物件，需保持頭頂 HUD 與格子可讀性，不能讓裝飾覆蓋部署判定區。

### 6.2 各場景視覺關鍵字

| 場景 | 背景主色調 | 場景物件 | Buff/Debuff 標記風格 |
|---|---|---|---|
| 🌲 森林埋伏戰 | 冷色深綠 + 微弱冷光 | 密林、落葉、濃霧 | 低可見度半透明標記 |
| 🌙 夜襲作戰 | 冷色月光 + 低飽和營火 | 敵營營帳、物資營、營火 | 螢光型高對比度標記 |
| 🪨 峽谷落石戰 | 高對比冷暖光影 | 崖壁、碎石、高處伏兵 | 標準色標記 + 震動警示 |
| 💧 水淹七軍戰 | 深藍水體 + 月光反射 | 斷裂旗幟、半淹石磚 | 藍灰色水流方向標記 |
| 🔥 火燒偷襲戰 | 暗暖橘色火光 | 焦黑地表、燃燒營帳 | 紅橙螢光 + 灰燼粒子 |
| 🏯 攻城戰 | 日間高對比 | 城牆、城門、攻城塔、護城河 | 標準色標記 |

### 6.3 參謀官智謀能量 HUD（場景戰法專用）

- 參謀官頭像 + 「INT 99, 正在執行: 夜襲」文字改在底排參謀官槽（§2.6）顯示，棋盤格上方不再另設狀態欄
- 右下角操作區「發動技能」按鈕左側，垂直排列 **智謀能量條**（金色粒子由下往上填充）
- 能量滿時可觸發場景專屬全局增幅效果
- 戰前偵查 UI 的正式揭露層級為：揭露敵將名稱與主要機制，不直接揭露站位；若要進一步顯示更細資訊，必須由任務 / 關卡配置額外授權。
- 情報需求必須以 `目前情報值 / requiredIntelValue` 顯示，不再使用單一百分比條件文案。
- 地形 / 天氣 / 適性 / 場景增幅應在 HUD 上以「百分點摘要」呈現，例如 `地形 +10%、夜戰 -5%、水戰適性 +15%`，避免玩家誤以為每項都是獨立乘區。

### 6.4 本輪 pending contract 掛點

- `strategist-hud-summary`
  - 定位：軍師／參謀官／後勤官三項摘要改由底排輔助將領排（§2.6）承載；其餘主題風險項（`Theme_Hazard` 等）仍可放 Top HUD 次層摘要帶，或右側可收合資訊抽屜。
  - 內容：`Theme_Hazard`、`Interactive_Object_Status`、`目前情報值 / requiredIntelValue`、`Environment_Bonus_Pct`、`Recommended_Loadout_Gap`、`Strategist_Name`、`Current_Tactic_Points / Max_Tactic_Points`、`Strategist_Bonus`、`Deputy_Name`、`Current_Food / Max_Food`、`Deputy_Food_Cap_Bonus`（欄位名 `Deputy_*` 沿用舊 contract，語意即**後勤官**；11/29 裁決後「副官」不是獨立職位，不得用此欄位新增副官槽）。
  - 限制：只提供主題風險與缺口摘要，不揭露埋伏點與 AI 腳本答案。
- `stage-salvage-summary`
  - 定位：戰中可收合提示條或戰後摘要卡。
  - 內容：石材 / 木材 / 補給 / 情報等 `Stage_Salvage` 類別彙總。
  - 限制：戰中不逐筆刷到帳號資源列，避免 HUD 與經濟責任混線。

## 7. 版本修訂記錄
- **2026-11-29 v9**: §2.1 頂部軍師摘要條只留參謀常駐行／危害／互動物件／回收（新增 3b）；§2.6.3 軍師槽改環境＋缺口並列（PROG-2-10398，併入 PROG-2-1851 軍師摘要條的裁決）。2026-11-30 修正：頂部摘要橫幅改隨內容長高（不截行）；軍師槽環境與缺口改兩行（不再同行），列高下限 60 px。
- **2026-11-29 v8**: 新增 §2.6 底部輔助將領排（軍師／參謀官／後勤官／＋1 預留；運糧官併入後勤官、副官即軍師或參謀官）；§2.1 取消頂部參謀官／後勤官 chip 並新增敵方軍師小 chip（3a）、改寫「不渲染額外部隊頭像」；§2.4 計謀鈕加成明細移至底排；§6.3／§6.4 同步改指底排（PROG-2-10386）。
- **2026-11-29 v7**: 新增 §4.6 戰場提示／橫幅層級優先序（勝敗 ＞ 招式名 ＞ 回合 ＞ 重要提示 ＞ 軍師提示 ＞ 一般提示條，資料驅動 JSON）；戰場重要提示暗幕（不擋操作）；§4.1 位置與行為改為現況（PROG-2-10331）。
- **2026-04-22 v6**: 正式把 `參謀官 / 後勤官` 納入戰場 HUD 規格；Top HUD 與計謀按鈕需顯示計謀點支援、軍糧上限支援與角色摘要。
- **2026-04-11 v5**: 補入 `strategist-hud-summary / stage-salvage-summary` pending contract，作為關卡主題危害、互動物件與回收摘要的 UI 掛點。
- **2026-04-11 v4**: 虎符卡片外框正式改綁 `TigerTallyScore` 品質 band；補上精銳上限提示、固定情報門檻顯示與環境百分點摘要規則。
- **2026-03-30 v3**: 奧義升為大圓(SP環)+3小圓、控制列/日誌上下對調+收合、虎符加兵種符號+尺寸限制、DP→糧草(攜帶上限)、頭像點擊開屬性窗(§4.3)、奧義多招選擇(§4.4)。
- **2026-03-30 v2**: 雙肖像 TopBar、美術底圖卡片、日誌縮短、SP 環、刪除 Hero Info §2.3。
- **2026-03-30 v1**: 依現行 `戰場部署系統.md` (doc_spec_0040) 將 DP 用語改為糧草 / 冷卻顯示，並補入夜襲與立牌比例變體規格。
- **2026-03-19**: 初版建立，整合 Playbook 12.15.7 的按鈕規格與 12.14.5 的佈局佔比。

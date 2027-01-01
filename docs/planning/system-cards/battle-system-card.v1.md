# 系統卡：戰場（v1）

- **一句話說明這個系統**：承載戰場對決、34 支虎符精銳兵種、武將戰法／奧義大招過場、場景戰法節拍與歷史戰役（赤壁樣本）。
- **主規格**：`docs/planning/tiger-tally-34-troops-visual-spec.v2.md`（對齊 `elite-troop-codex-v1.json` 真實兵種名）
- **程式在哪**：未查（待總 PM／程式補戰場主場景與結算檔案）
- **製作人決定**：
  - [待補編號] 34 支虎符兵種唯一名稱來源為 `assets/resources/ui-spec/content/elite-troop-codex-v1.json` 的 `troopName`。
  - [待補編號] 歷史戰役赤壁主線照演義火燒連營；水淹／夜襲為假如分支並標原創。
  - [待補編號] 戰場不可出現「一般人死狀／慘嚎」，未滿 18 歲角色受擊不畫慘嚎。
  - [待補編號] 關羽／趙雲等名將大招視覺區分，分身類型趙雲必須最華麗。
- **補充文件**（什麼時候要看）：
  - `docs/planning/beast-legion-8-candidates-spec.v2.md`：看 8 支猛獸軍團候選（已換下重複戰象／雪狼）時。
  - `docs/planning/scene-tactics-6-beat-sheets-spec.v2.md`：看 6 種場景戰法節拍表（火攻焦痕／水淹亮邊）時。
  - `docs/planning/top30-generals-ult-cutscene-spec.v1.md`：看 30 位名將大招過場時。
  - `docs/planning/ult-shouts-and-22-classification-spec.v1.md`：看大招喊聲與 22 招分類表時。
  - `docs/planning/battle-chatter-and-duel-lines-6samples.v2.md`：看戰場台詞與單挑台詞（讀 `FriendshipService`）時。
  - `docs/planning/v67-battle-precast-shouts.v1.md`：看已採用之 v67 戰場喊話 12 句時。
  - `docs/planning/historical-battles-and-leisure-v2.md`：看歷史戰役赤壁樣本 v2 時。
- **關聯系統**：
  - **武將養成**：五段覺醒與 30 位名將招牌大招表現直接連動。
  - **道具經濟**：產出虎符精華、戰法筆記、武器材料、極限挑戰令、劣質高粱。
  - **人際關係**：單挑與戰場對話讀既有 `FriendshipService` 配對交情。
- **已被取代（已過時）**：
  - `tiger-tally-34-troops-visual-spec.v1.md` → `tiger-tally-34-troops-visual-spec.v2.md`
  - `beast-legion-8-candidates-spec.v1.md` → `beast-legion-8-candidates-spec.v2.md`
  - `scene-tactics-6-beat-sheets-spec.v1.md` → `scene-tactics-6-beat-sheets-spec.v2.md`
  - `battle-chatter-and-duel-lines-6samples.v1.md` → `battle-chatter-and-duel-lines-6samples.v2.md`
  - 舊「戰場垃圾話草案」→ `battle-chatter-and-duel-lines-6samples.v2.md`
- **還沒決定**：
  - 8 支猛獸軍團是否全數實裝。
  - 通用奧義名 21 招候選表＋三位無魅惑候選（黃月英／孫尚香／蔡琰）待製作人挑選。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 34 支虎符兵種以哪個檔為準？→ 總入口 → 戰場卡「製作人決定」→ `elite-troop-codex-v1.json`。
  2. 赤壁假如分支有哪兩條？→ 總入口 → 戰場卡 → `historical-battles-and-leisure-v2.md`（水淹／夜襲）。
  3. 火攻場景戰法節拍在哪？→ 總入口 → 戰場卡 → `scene-tactics-6-beat-sheets-spec.v2.md`。

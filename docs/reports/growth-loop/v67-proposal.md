# v67 提案：傳承奧義、戰法熟練、參謀後勤成長、兵種熟練

狀態：提案，未實作
基底：d7117038d5
範圍：四項皆不改程式、不改存檔版本。本文件只列查到的現況與可調參數。

## 1. 傳承奧義（inheritedFromGeneId、ultimateSlots）

- 玩家做什麼：子嗣覺醒雙親家傳奧義，或武將繼承前代奧義後上場釋放。
- 得到什麼：奧義槽位多一筆「傳承來源」，戰場與詳情頁可見來源武將。
- 需要哪些新存檔欄位：沒有。`inheritedFromGeneId` 已存在於槽位型別，`inheritedUltimates` 已由培育寫入。
  - 現況：`inheritedFromGeneId` 目前只讀未寫（`assets/scripts/core/models/GeneralUnit.ts:24`；寫入點 grep 無結果）。
  - 實際寫入的是 `inheritedUltimates`（`NurtureService.ts:612-638`，含 Source_Parent_UID）。讀取時併進 `ultimateSlots`（`GeneralUnit.ts:153`，`HeirArts.ts:4` 註明不寫回）。
  - 提案若要統一，需決定 `inheritedFromGeneId` 由哪個寫入點補值。這屬實作決策，本文件不定案。
- 會不會影響平衡：
  - 覺醒基礎機率 `P_base = 0.05`（5% 保底）。來源：`子嗣家傳奧義覺醒與因子機率規格書.md` §2。
  - 綠色因子加成 Lv.1 +5%、Lv.3 +15%、Lv.5 +25%。同上規格。
  - 單場最多覺醒 1 個因子（Q52，`GameSession.ts:14083`）。
  - 傳承槽數上限：沒找到規格。預設值為暫定，無規格依據。
- 引用：
  - 程式：`GeneralUnit.ts:24, 107, 153, 479`；`TroopCommandInputs.ts:64, 93`；`BattleController.ts:1782`；`BattleSkillDispatcher.ts:549`；`NurtureService.ts:612-638`；`HeirArts.ts:4, 30-35`；`GameSession.ts:2416`。
  - 規格：`子嗣家傳奧義覺醒與因子機率規格書.md`（找到，§2 有機率；「繼承元數據標記」有提及，欄位名未逐字核對）；`家族子嗣與血統總規格書.md`（列於清單，未深讀）。

## 2. 戰法熟練（tacticExp）

- 玩家做什麼：放走敵將（頓悟）或轉蛋／培育時，重複抽到已持有戰法，戰法等級提升。
- 得到什麼：戰法經驗累加，每 100 點升 1 級，至 `TACTIC_MAX_LEVEL`。
- 需要哪些新存檔欄位：沒有。`tacticExp` 已存在（`GeneralUnit.ts:474`）。
- 會不會影響平衡：
  - 正式戰鬥勝利：現況無寫入。grep 確認 `tacticExp` 寫入只在兩處：放走敵將（`GameSession.ts:6834`）與轉蛋／培育（`GameSession.ts:13481`，經 `_withPulledTactics` 於 `13419`、`13433` 呼叫）。
  - 若提案加入「正式戰鬥勝利 +N 經驗」，N 為暫定：
    - 名稱：`TACTIC_BATTLE_WIN_EXP`，預設 `5`（暫定，無規格依據）。
    - 理由：同類戰鬥經驗基準為 `TALLY_BATTLE_EXP_BASE = 15`（`TigerTallyStar.ts:16`），取約 1/3 作為戰法經驗。此比例為暫定。
  - 既有可調參數（不改）：`TACTIC_DUPLICATE_EXP = 100`（`TacticRandomization.ts:25`）；`TACTIC_EXP_PER_LEVEL = 100`（`:26`）；上限 `(TACTIC_MAX_LEVEL - 1) * 100`（`:62`）。
- 引用：
  - 程式：`GeneralUnit.ts:474`；`TacticRandomization.ts:25-26, 58-65, 81-83`；`ReleaseEpiphany.ts:86-90`；`GameSession.ts:6823, 6834, 13419, 13433, 13479-13481`；`ScoutAutofillBinding.ts:49`。
  - 規格：沒找到規格（`戰法系統.md`、`戰法學習TP門檻智力槽位與世家血脈金戰法保底規格書.md`、`奧義系統.md` 皆無「熟練」「戰法經驗」條文）。僅有程式註解 PROG-2-1168。

## 3. 參謀後勤成長（strategist、deputy）

- 玩家做什麼：派參謀官、後勤官出征並打完一場戰鬥。
- 得到什麼：參謀、後勤各得生平功業（EP），或新增支援經驗。
- 需要哪些新存檔欄位：沒有（沿用既有 `ep`）。若要獨立計「支援經驗」，才需新增欄位，建議 `GeneralConfig.supportExp?: number`（位置：`GeneralUnit.ts` 近 `:474`，暫定）。
- 現況（已查證）：
  - 參謀、後勤只進對話與日誌清單（`GameSession.ts:13928-13929`），不進 `settleBattle` 的 `deployedIds`（`:13980`）。
  - 因此目前不拿勝場功業（`BATTLE_MERIT`，`BattleRoster.ts:60`）與生平功業（`CareerEp.ts:15-18`）。這是由程式推得，未實測。
- 會不會影響平衡：
  - 參謀計謀點：上限加成 `min(30, floor((INT×0.7 + POL×0.5)/10))`（`SortieDeploy.ts:457-462`）；開局加成上限 15（`:105`）。這些是現有數值，不由成長改動。
  - 後勤軍糧加成：`min(0.18, 0.03 + LEA×0.001 + POL×0.0006)`（`SortieDeploy.ts:471-476`；上限 `:118`）。
  - 提案的成長參數：
    - `SUPPORT_EP_PER_WIN = 1`，理由：沿用 `CAREER_EP_PER_WIN = 1`（`CareerEp.ts:15`），暫定。
    - `SUPPORT_EP_RATIO = 0.5`，理由：支援者不計 `BATTLE_MERIT`，取半數，暫定，無規格依據。
- 引用：
  - 程式：`SortieDeploy.ts:104-118, 451-476`；`StrategistHud.ts:37-49`（輸入型別，無經驗欄位）；`GameSession.ts:1137-1145, 1348, 13928-13929, 13980`；`BattleRoster.ts:60, 426-433`；`CareerEp.ts:15-21`。
  - 規格：`參謀官計謀點與後勤官軍糧加成計算模型規格書.md`（找到，DEP-09，有數值公式；無經驗或功業條文）；`戰場參謀官與後勤官出征配置SortieLoadout數值規格書.md`（找到，無經驗或功業條文）。成長部分：沒找到規格。

## 4. 兵種熟練（沒找到欄位）

- 玩家做什麼：提案中為「某兵種用得多，兵種等級提升」。
- 得到什麼：兵種熟練等級，可接戰鬥加成或解鎖。
- 需要哪些新存檔欄位：有。建議新增 `GeneralConfig.troopExp?: Record<string, number>`（位置：`GeneralUnit.ts` 近 `:474`，與 `tacticExp` 同層，暫定）。
- 查證結果：
  - 程式內沒有兵種熟練欄位。`troopExp`、`unitExp`、`troopMastery` 等字 grep 無結果。
  - 近似線索 1：虎符卡片星級經驗 `battleExp`（`TigerTallyCard.ts:17`；`TigerTallyStar.ts:62, 77`）。這是「每張卡」的經驗，不是「每個兵種」的熟練。
  - 近似線索 2：卡片寫入點 `GameSession.ts:4287`、`15045-15051`。
  - 不要把虎符經驗當成兵種熟練，兩者粒度不同。
- 會不會影響平衡（可調參數，全部暫定）：
  - `TROOP_BATTLE_EXP = 15`，理由：參考 `TALLY_BATTLE_EXP_BASE = 15`（`TigerTallyStar.ts:16`）。
  - 升級門檻 `[100, 350]`，理由：參考 `TALLY_STAR_EXP = {2:100, 3:350}`（`TigerTallyStar.ts:13`）。兵種門檻沒找到規格。預設值為暫定，無規格依據。
- 引用：
  - 程式：`TigerTallyStar.ts:13, 16, 38, 43, 48, 62, 77`；`TigerTallyCard.ts:17`；`GameSession.ts:4287, 15045-15051`；`BattleScene.ts:992`；`PlayerSaveService.ts:654-655`；`GeneralUnit.ts:474`。
  - 規格：沒找到規格（兵種熟練）。`兵種（虎符）系統.md` 存在，但內容未找到「熟練」或「兵種經驗」字樣；虎符星級養成的依據由 `TigerTallyStar.ts` 標頭引用 §虎符星級養成系統。

## 查證摘要

- 沒找到規格：第 2 項（戰法熟練）、第 3 項（成長部分）、第 4 項（兵種熟練）。
- 有規格：第 1 項（`子嗣家傳奧義覺醒與因子機率規格書.md`）、第 3 項的數值公式（`參謀官計謀點與後勤官軍糧加成計算模型規格書.md`）。
- 程式引用約 50 處（檔:行）。

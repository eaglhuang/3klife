# 戰場不變量大掃描 2（1230）

## 跑了什麼
- 工作樹：`../scan2`（detach origin/cloud/stack-1230-a，5f43ea508；node_modules 連到 3klife）。未 commit、未改遊戲原始碼。
- 掃描器：`tools_node/cloud-sim/invariant-scan.ts`（未提交）。本次新增：`EQUIP` 強制戰法（走 `GameSession.setGeneralTacticSlots` 放進主將 slot-1）、CAST／BLOCK 計數、委任與友方／敵方目標。靜態表：`tactic-audit.ts`。
- B（強制戰法）：3 戰法 × 名冊 y2／y4／y6 × 14 關 × 3 模式 × 100 種子 = 37,800 場；加 native 基準 12,600 場，共 50,400 場，DET=5 重跑。施放全部經 `triggerPlayerSeedTactic`／委任路徑。
- C（戰法清單）：native 未施放的 41 個庫內戰法，各強制一次，y4，N=10，共 17,220 場。
- 日誌：`/tmp/claude-0/s/975033254750/scratchpad/runs/`（B-*.log、C-y4-*.log、D-shell*.log、casts.json、audit.json）。

## A. 召喚與反擊類為何上次沒觸發
### A1 召喚 tactic-summon-militia
- 取得：`academy-tactic-tiers.json` 列為 small 檔，結業自動學一個 small（`AcademyGraduationPurchase.ts:41`）。來源是學府，不是虎符、不是武將預設槽（generals.json 0 人）。y2／y4／y6 名冊皆 0 次出現。上次報告「找不到來源」不正確。
- 掃描器只施放主將 slot-1（`BattleController.ts:1876` triggerPlayerSeedTactic），名冊沒帶此戰法，所以從未施放。
- 實作完整：`BattleSkillProfiles.ts:410` effectKind=summon，非殼；`SummonSkillResolver.ts` 有實作。
- 強制 slot-1 後 guided 正常施放（y4 共 2,239 次）。
- 委任（auto）少放：`BattleController.ts:1084` 要求 `getPlayerTacticPointState().enabled`，即 TP ≥ 35（TAC_SHIELD，`SortieDeploy.ts:549`）。探針 3 場，委任回合 TP 為 7–27，主戰法被略過，改由 `tryDelegateFallbackTactic`（1088）放較便宜的 insp-haste。另有 411 次 `no-target`，實為無空格（`SummonSkillResolver.ts:54` 把無空格也回報成 no-target）。

### A2 反傷／反擊類
- 庫內沒有「反彈傷害」戰法。反彈只在兵種克制「拒馬槍陣」（`TroopCounterTactics.ts:97,110`、`BattleCombatResolver.ts:533`），不是戰法。
- 上次的「反傷類」應指反擊戰法：tactic-tpl-you-qi-counter（counterRatio 2＋弱化，`BattleSkillProfiles.ts:565`）、tactic-tpl-tally-counter-weak（:712）。
- 來源：you-qi-counter 在劉晨、張郃的戰法槽 idx1（第二槽），tally-counter-weak 在 2 名武將。三個名冊的主將都是 zhao-yun，slot-1 不含，guided 只放 slot-1，所以不施放。native y2 有 11,667 次施放，是劉晨或張郃為主將的關卡。
- 委任疑似 bug（需實機驗證）：`BattleController.ts:1061` 委任目標一律取敵方 uid，`tryDelegateFallbackTactic`（1106）把它傳給友方單體反擊，結果 no-target。B-y4 you-qi：auto 210 次成功、210 次 no-target；guided 2,201 次成功。

## B. 不變量結果
| 組合（每列 14 關×3 模式×100 種子） | hp-over-max（場，約） | 其他違規 |
|---|---|---|
| native y2／y4／y6 | 29／27／29（0.64–0.69%） | 0 |
| 召喚 y2／y4／y6 | 20／17／19（0.40–0.48%） | 0 |
| 反擊 you-qi y2／y4／y6 | 21／26／30（0.50–0.71%） | 0 |
| 反擊 tally-counter-weak y2／y4／y6 | 21／26／30（0.50–0.71%） | 0 |

- 全部違規都是 hp-over-max，對象是玩家主將（player-general-1）。ghost-cell、phase-threw、console、重跑不一致、nosort、超回合皆為 0。
- C 的 17,220 場也只出現 hp-over-max。
- 集中在 yellow-turban-outskirts（最多）、first-year-winter-raid、defense-tier-1～3、theme-flood-fancheng、encounter-001／002 等。
- 表中「場」為每組合各類別最大值，是下界。

根因（與 1229 相同，行號已對照當前分支）：
- `BattleTileBuffLifecycleManager.ts:122` applyHpDivide → `TroopUnit.ts:189–197`（maxHpBonus 縮小、currentHp 被除）。
- `BattleGeneralDuelFlow.ts:516`、`:545` 單挑結束時，把未縮放的 GeneralUnit HP 直接寫回單位。
- 玩家會遇到：會。主將踩到 hp-divide 地塊後進單挑即觸發。
- 會改勝負：會。修法 (a) 讓 GeneralUnit 也吃地塊縮放，是規則變更；(b) 寫回時改依 effective max 重算，改的是場上數值。兩者都要規則決策，未套用。不建議只加 clamp。

## C. 戰法清單
### C0 基準
- 庫內 58 個（`tactic-library.json`）；虎符 42 個 tactic id（TallyCardCatalog 40 卡＋RULED 2）。
- native（y2／y4／y6，12,600 場）實際施放的 battleSkillId 共 15 個：insp-haste、lian-huan-chain、you-qi-counter（僅 y2）、insp-dragon-gall、guo-jia-foresight、zhou-yu-inferno、zhang-he-adaptive-camp；敵方 guan-yu-slash、insp-taunt、lu-bu-rampage、liu-bei-rally、cao-cao-tactics、tally-wei-zhen-hua-xia、zhuge-liang-storm、xiahou-dun-eye-devour。
- 庫內 58 個中 41 個 native 未施放。

### C1 只是掃描沒帶到（40 個）
- 強制 slot-1 後，40 個都施放過（C-y4 每個 420 場）。
- 取得路徑：學府檔位（small 4 個：spear-phalanx、archer-volley、morale-rally、summon-militia；medium 其餘多數；large 1 個：dragon-pierce）、武將預設槽（tpl 類）、奧義（cao-cao-ult-control，見 C2）。
- 掃描器沒帶到的原因：只放推薦主將的 slot-1，名冊主將全為 zhao-yun。
- 施放條件偏嚴、但可放（記為 C1 內註）：insp-empty-fort（no-target 1,819）、tally-link（no-link-target 250）、tally-changban-root（主將不在場 611）、insp-red-cliff（weather-restricted 120）、sow-discord（no-target 498）、insp-heal（無缺血 917）。

### C2 拿不到或放不出（死）
1. tactic-battle-roar：已下架（`academy-tactic-tiers.json` retiredTacticIds，12/26 裁定）。新玩家拿不到，舊存檔保留。強制後可施放。
2. 虎符主動戰法（tiger-tally-* 共 42 個 id）：`triggerTigerTallySkill`（`BattleController.ts:2012`）在 assets/scripts 內沒有生產呼叫端，只有測試與掃描器會呼叫，實戰沒有路徑施放主動招式。此為靜態證據；D-shell 動態測試未把殼卡放進手牌（deck 注入未生效），不採計。
   - 殼（pendingEffect，`BattleSkillProfiles.ts` 約 806–812 行）共 19 張：17 張仍有被動（`TallyPassive.ts` 表，如 dan-yang、long-dan）；2 張 nan-man-yong-shi、nan-man-bao-qi 既無主動也無被動，只有 ×1.1 數值。
3. tactic-tpl-cao-cao-ult-control：secret，取得路徑存在（academy-secret-grant-events.json），但清單待 PM 確認（`_secretNote`）。列為 C1。

### C3 對 1229 報告的修正
- 召喚來源是學府 small 檔（1229 寫找不到）。
- 庫內沒有反彈戰法；反擊戰法有來源，但主將戰法槽位不符。

## 判斷與建議
- A1 委任 TP 閘與 A2 委任反擊 no-target，是委任路徑的實作問題，會改變委任戰況，不屬不變量違規。需 PM 與實機確認後再決定。
- 死戰法清單（battle-roar、42 虎符主動招式）交 PM 裁定：下架、殼、或接線。

## 沒涵蓋
- 學府自動學 small 的抽選規則未深查，無法給出召喚的實際機率。
- 名冊只用 y2／y4／y6 的推薦主將（zhao-yun 系）；劉晨、張郃為主將的關卡只在 native y2 出現。
- 虎符主動路徑的死結論是靜態證據。
- C 的 N=10 偏少，只用來判斷「能不能放」，不做發生率。

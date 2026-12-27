# 給使用者早上看的摘要

結論：33 張不符，覆核後分四類：甲 7、乙 3、丙 6、丁 17（合計 33）。火神符仍無法判定，未計入。每張只算一類；同時符合時依丁、乙、丙、甲的順序歸類。

**甲（招式內容對，只是放不出來）7 張**：陷陣、虎豹、無當、都督（火計連環）、麒麟符、無雙符、都督符

**乙（整組沒效果）3 張**：虎豹騎（手寫）、大戟士（手寫）、連弩手（手寫）

**丙（有作用，但文字說錯）6 張**：陷陣營（手寫）、梟姬符、忠義符、當陽符、烈弓符、連環符

**丁（卡面標「效果待補」，被動其實有效）17 張**：丹陽、常山女、解煩、吳國、錦帆、白耳、元戎、虎痴、惡來、先登、藤甲、南蠻、大喬、鐵騎、龍膽、奉孝、狼顧

覆核時的判斷：
- 都督符：卡面沒有「效果待補」（主動有對應招式設定），被動文字正確，歸甲。主動只燃目標，也放不出來，但那不是文字錯。
- 原表第 18 至 23 列的殼卡全部卡面標「效果待補」且被動有效，歸丁；其中 5 張文字也錯，見②。
- 梟姬符卡面不是「效果待補」（綁定的是被動招式，不在未實作名單），歸丙，不歸丁。
- 原表說 12 張殼卡「標示不可出陣」有誤：玩家看不到「不可出陣」，那只在程式註解。玩家看到的是「效果待補」加灰態，而且殼卡確實能拖上戰場。

② 丙類與丁類文字也錯的，建議文字（只改文字，不改效果；使用者看過才用）：

丙：
- 陷陣營（手寫）｜「韌性：長時間纏戰時維持穩定戰力」→「韌性：控制效果抗性 50%」（「盾牆」特性與主動招都沒有效果，另行移除或標示）
- 梟姬符｜「與男性武將並肩時，射擊次數更多」→「主將為男性、部隊在主將前一排時，每次攻擊次數 +1」
- 忠義符｜「首擊傷害 ×2，擊殺後回滿行動」→「戰鬥第 1 回合傷害 ×2；擊殺後可再行動 1 次」
- 當陽符｜「周圍敵軍恐懼並後退 1 格」→「周圍敵軍定身 1 回合」
- 烈弓符｜「射程 +2，遠距目標爆擊 +50%」→「射程 +2，爆擊率 +50%」
- 連環符｜「多個敵方單位受到的傷害同步」→「1 格內最多 2 名敵軍的傷害同步，各分擔 50%」

丁（文字也錯）：
- 大喬｜「全隊魅力 +20、士氣不降」→「己方回合開始，無士氣計時的部隊士氣 +20」（戰場沒有魅力；「士氣不降」目前只擋鐵騎的恐懼衝鋒，其他來源未核）
- 鐵騎｜「恐懼衝鋒：衝鋒時周圍敵軍士氣 -20」→「恐懼衝鋒：攻擊時周圍 1 格敵軍士氣 -20」
- 龍膽｜「移動無視阻擋穿透障礙物」→「移動可穿過敵軍」
- 奉孝｜「陣亡時引發全場敵軍混亂」→「陣亡時全場敵軍暈眩 1 回合」
- 狼顧｜「每回合隨機使一名敵軍叛變」→「每回合隨機使一名血量 30% 以下的敵軍叛變」
- 待核（文字與實作可能不符，需使用者決定）：藤甲「火攻 ×3」只套技能傷害，不含火場；南蠻「無視輕型步兵阻擋」程式註解寫未做，與原表說法不一；先登「攻城 ×2」註解寫待攻城戰落地；常山女「治療友軍能力」註解寫未做。

③ 丁類標示：17 張卡面的「效果待補」改為「主動待補」，且不灰態（被動已生效）。南蠻勇士、南蠻豹騎（裁定，不在 33 張內）同樣卡面標「效果待補」但數值有效，可一併處理。另外，程式註解寫「殼卡不會出陣」，但實際沒有擋，殼卡可出陣，註解應更正。

④ v64 也是這樣：同樣有這 33 張問題。兩版之間和虎符有關的差異只影響大喬的一個邊界情形（建議文字採新版說法），其他卡的效果與標示沒有差別。

---

# 虎符文字與實作不符清單（1230）

結論：40 張目錄卡（手寫 6＋規格 32＋裁定 2）中，文字與實作不符 33 張、無法判定 1 張（火神符）、相符 6 張；主動招全部沒有放招路徑，所以主動類不符都標「目前不會放出」。

範圍：唯讀 `afb396dd18`（origin/pkg/1229-a），未改程式、未 commit。路徑未註明者皆在 `assets/scripts/` 下。玩家文字來源：目錄 `core/config/TallyCardCatalog.ts`（手寫卡用 `abilityDetails`，規格卡用 `TigerTallySpecTactics.ts` 的 `effect`，見 `TallyCardCatalog.ts:227`）；zh-TW i18n 沒有 `battle.tally.<id>.*` 覆蓋，玩家看到的就是目錄繁中原文。被動表 `battle/shared/TallyPassive.ts`（下稱 TP）。

## 通則（跨卡問題）
1. 主動招沒有放招路徑：`triggerTigerTallySkill`（`battle/controllers/BattleController.ts:2012`）在正式程式沒有呼叫端，只有測試（`tests/BattleControllerSkillTargeting.test.ts:279`）與 journal 名單。戰法庫另有 8 個 `tactic-tpl-tally-*` 用同樣的 battleSkillId，走武將戰法路徑（`BattleController.ts:1103-1106`），那不是虎符卡本身；是否會被配上未追。
2. 殼只看 `pendingEffect`（`core/systems/BattleSkillProfiles.ts:801-812, 831-833`）。手寫 4 張主動（tiger-charge、shield-wall-slam、fortress-line、volley-barrage）沒有 profile，`isBattleSkillImplemented` 回 true，卡面不標「效果待補」。
3. 殼不擋出陣：除 `TallyCardStyle.ts:77` 的註解外，沒有任何出陣路徑檢查 `pendingEffect`（UI 拖曳、`tryDeployTroop`、`bindTallyAffinity` 都不查）。「效果待補」只出現在卡面（`core/systems/TallyCardStyle.ts:210`）與偷看（`core/systems/TallyCardPeek.ts:63`）。詳情面板（`ui/components/TigerTallyDetailComposite.ts:138-147`、`ui/core/TallyDetailPortraitModel.ts:66`）直接印規格原文，殼 19 張（規格 17＋裁定 2，`TigerTallySpecTactics.ts` 的 `reusesProfile: false`）都是這樣。
4. 戰法庫 `assets/resources/data/master/tactic-library.json`（`tactic-tpl-tally-changban-root`）與 zh-TW `tactic.desc.tactic-tpl-tally-changban-root`（`assets/resources/i18n/zh-TW.json:1888`）寫「自己定身 1 回合」，與實作不符（見 No.11）。
5. 目錄規格卡的 targetMode／timing 寫死 `self`／`start-of-battle`（`TallyCardCatalog.ts:238-239`），與 profile 不一致；派發器不讀，不影響玩家文字，只註記。

## 不符清單
| No | 卡（tacticId） | 玩家看到的文字（來源:行） | 實際效果（檔案:行） | 差多少 | 建議（⚑＝改效果會影響勝負） |
|---|---|---|---|---|---|
| 1 | 虎豹騎·手寫（tiger-tally-cavalry-shock） | 奔襲突破「部署後第一輪若未受阻，可獲得額外位移與傷害」；鐵騎威懾；特性「衝鋒」「剋步兵」（目錄:91-92） | 無 profile、無被動；`tiger-charge` 不在 BattleSkillProfiles；特性字串無程式（全 repo grep 無命中）。目前不會放出 | 整組無效果 | 改文字標殼；或補 profile ⚑。與 No.7 同名異卡 |
| 2 | 陷陣營·手寫（tiger-tally-infantry-wall） | 堅陣不退、戰線錨定；特性「盾牆」、「韌性：長時間纏戰時維持穩定戰力」（目錄:129-134） | `shield-wall-slam` 無 profile；「盾牆」無程式；韌性＝控制抗性 50%（TP.ts:390-391），無「纏戰」條件。目前不會放出 | 主動無效果；韌性少條件 | 韌性文字改「控制抗性 50%」；主動同 No.1 |
| 3 | 大戟士·手寫（tiger-tally-shield-line） | 盾陣推進「壓縮敵方射擊空間」；拒止火力「削弱弓兵輸出節奏」；特性「重甲」「剋弓兵」（目錄:167-168） | `fortress-line` 無 profile；特性無程式。目前不會放出 | 整組無效果 | 同 No.1 |
| 4 | 連弩手·手寫（tiger-tally-archer-volley） | 弩陣齊射「短時間內輸出高密度箭雨，迅速壓低血線」；特性「穿透」「遠程」（目錄:205-206） | `volley-barrage` 無 profile；特性無程式。目前不會放出 | 整組無效果 | 同 No.1 |
| 5 | 巾幗軍·手寫（tiger-tally-xiao-ji-fu，梟姬符） | 結姻連射「與男性武將相鄰時，每次攻擊次數 +1」（目錄:281） | 條件＝主將為男性且部隊在主將排的前一排、任一列（`battle/runtime/BattleCombatResolver.ts:393-398`，TP.ts:99）；不看左右相鄰 | 相鄰 → 同排前一排（任意列）；+1 次相符 | 改文字為「主將為男性、部隊在主將前一排時」⚑（若要真相鄰則改效果） |
| 6 | 陷陣·規格（tiger-tally-xian-zhen） | 「無視防禦：攻擊穿透 50% 防禦」（規格:39） | 主動 `tally-defense-pierce` 穿透 0.5（profile:638-649，`BattleSkillDamageResolver.ts:56`）；無被動。目前不會放出 | 內容相符，只差「不放出」；與 No.1 同名「陷陣營」 | 補放招路徑 ⚑ 或改文字標殼 |
| 7 | 虎豹·規格（tiger-tally-hu-bao） | 「精銳突擊：衝鋒傷害 ×2」（規格:40） | 主動 chargeMultiplier 2（profile:650-663，`BattleSkillDamageResolver.ts:97-116`），同直線即乘，無距離。目前不會放出 | 內容相符，只差「不放出」；名與 No.1 重疊 | 同 No.6 |
| 8 | 無當·規格（tiger-tally-wu-dang，毒箭） | 「攻擊附帶持續中毒」（規格:43） | 主動實際每回合 5%（`DotSkillResolver.ts:31` 讀 `BuffStackHeal.ts:14` 的 0.05）；profile `dotMaxHpRatio: 0.1`（profile:260-270）無人讀；`dotDamagePerTurn` 10%（`SkillEffectFormulas.ts:20`）無呼叫端。目前不會放出 | 文字無數字；註解 5%、欄位 10%、實際 5% | 刪 `dotMaxHpRatio`，註解與數值統一 5% |
| 9 | 都督·規格（tiger-tally-du-du，火計連環） | 「弩箭附帶標記，命中後引燃周圍草叢」（規格:50） | 主動 `tally-fire-chain`（profile:664-676）fire 標籤、hazardCross；無被動。目前不會放出 | 內容相符，只差「不放出」 | 同 No.6 |
| 10 | 忠義符（tiger-tally-zhong-yi-fu，威震華夏） | 「首擊傷害 ×2，擊殺後回滿行動」（規格:59） | 主動 `firstTurnDamageMultiplier` ＝「戰鬥第 1 回合」（`BattleSkillDamageResolver.ts:119-128`），非首擊；擊殺後「再行動 1 次」（`ProjectedDamageSkillResolver.ts:87-93`）。目前不會放出 | 首擊 → 第 1 回合；回滿行動 → 多 1 次行動 | 文字改「戰鬥第 1 回合傷害 ×2；擊殺後可再行動 1 次」 |
| 11 | 當陽符（tiger-tally-dang-yang-fu，長坂雄咆） | 「周圍敵軍恐懼並後退 1 格」（規格:60） | 主動 `tally-changban-root` ＝3x3 內**敵軍**定身 1 回合（`battle/skills/resolvers/RootSkillResolver.ts:22-43`）；無恐懼；後退 `tally-changban-push` 沒有接到任何卡。目前不會放出。戰法庫寫「自己定身」，與實作不同 | 無恐懼、無後退；定身對象是周圍敵軍（非自己） | 文字改「周圍敵軍定身 1 回合」；要後退則接 push ⚑ |
| 12 | 烈弓符（tiger-tally-lie-gong-fu，百步穿楊） | 「射程 +2，遠距目標爆擊 +50%」（規格:61） | 射程 +2 ✓（`BattleSkillTargetSelector.ts:209-213`）；爆擊 `critRateBonus 0.5`＝爆擊率 +50 個百分點、所有目標（`BattleSkillDamageResolver.ts:89-92`，`core/systems/CombatCrit.ts:19-22`，基礎 5%）；無距離門檻。目前不會放出 | 缺「遠距」；實際 5%→55%，非 ×1.5 | 文字改「射程 +2，爆擊率 +50%」，或補距離門檻 ⚑ |
| 13 | 麒麟符（tiger-tally-qi-lin-fu，幼麒天算） | 「反擊傷害加倍，附帶虛弱效果」（規格:63） | 主動 counterRatio 2、虛弱 1 回合、限近戰（profile:707-720）。目前不會放出 | 內容相符，只差「不放出」 | 同 No.6 |
| 14 | 無雙符（tiger-tally-wu-shuang-fu，無雙亂舞） | 「範圍攻擊周圍 8 格並擊退」（規格:67） | 主動 AroundSelf 係數 1.0、推 1 格（profile:249-258；`PushSkillResolver.ts:56-60` 先傷後推）。目前不會放出 | 內容相符，只差「不放出」 | 同 No.6 |
| 15 | 連環符（tiger-tally-lian-huan-fu，連環計） | 「多個敵方單位受到的傷害同步」（規格:68） | 主動 link：1 格內最多 2 名各分擔 50%（profile:721-733，`LinkSkillResolver.ts:66,79`）。目前不會放出 | 「多個」實為最多 2 名（含主目標共 3） | 文字改「1 格內最多 2 名敵軍分擔 50%」 |
| 16 | 火神符（tiger-tally-huo-shen-fu，火神狩獵） | 「騎乘巨獸，附帶火傷與擊退」（規格:72） | 主動 push-fire 擊退 1 格、原格設火場、`burnOnHit`（profile:446-457）；「火傷」是否對 push-fire 生效未核（`BattleSkillExecutor.ts:75-95`）。目前不會放出 | 無法判定 | 核完 BattleSkillExecutor 後定 |
| 17 | 都督符（tiger-tally-du-du-fu，火燒連營） | 「普攻引燃目標及周圍 1 格」（規格:58） | 被動 `igniteOnAttack` radius 1 ✓（TP.ts:153、`tallyIgniteCellsOf` TP.ts:288-300，`BattleCombatResolver.ts:598-603`），3x3 含目標，相符。但主動 `tally-du-du-fu` 只燃目標、3%、2 回合（profile:695-705），無周圍，且目前不會放出 | 被動相符；主動只燃目標 | 主動改為 3x3 火場或刪除；文字不動 |
| 18 | 大喬（tiger-tally-da-qiao，殼） | 「全隊魅力 +20、士氣不降」（規格:48） | 戰場無魅力；被動 teamMoraleAura 20＝己方回合開始，**無士氣計時**的部隊 +20 士氣（TP.ts:416-428，`BattleTileEffectPhase.ts:106`）；「士氣不降」只擋鐵騎恐懼衝鋒（TP.ts:247），其他扣士氣來源未核 | 「魅力」→士氣；「全隊」→無士氣計時者；「不降」只一處 | 文字改「己方回合開始，無士氣加成的部隊士氣 +20」⚑ |
| 19 | 鐵騎（tiger-tally-tie-qi，殼） | 「恐懼衝鋒：衝鋒時周圍敵軍士氣 -20」（規格:42） | 被動 fearCharge：**每次攻擊**都觸發（`BattleCombatResolver.ts:383`），周圍 1 格（含斜角），-20 乘冷靜係數（TP.ts:242-255） | 「衝鋒時」→「每次攻擊時」；-20 會被冷靜減 | 文字改「攻擊時」，或改效果為衝鋒限定 ⚑ |
| 20 | 龍膽（tiger-tally-long-dan，殼） | 「移動無視阻擋穿透障礙物」（規格:57） | ghostMove（`BattleAutoMovePhase.ts:133-134`）只穿過敵軍；遇 `blocksMovement` 格或友軍即擋（`battle/shared/GhostMovePath.ts:32-33`）。閃避後反擊 50%（`BattleCombatResolver.ts:1242`） | 障礙物仍擋；只穿敵軍 | 文字改「移動可穿過敵軍」⚑ |
| 21 | 奉孝（tiger-tally-feng-xiao-fu，殼） | 「陣亡時引發全場敵軍混亂」（規格:69） | 陣亡時全場敵軍**暈眩（Stun）1 回合**（`BattleCombatResolver.ts:1028-1034`，TP.ts:448） | 「混亂」→「暈眩」 | 文字改「暈眩 1 回合」（不改效果） |
| 22 | 狼顧（tiger-tally-lang-gu-fu，殼） | 「每回合隨機使一名敵軍叛變」（規格:70） | 每回合策反 1 名，**限血量 ≤30%**、非主將（TP.ts:462-485，`BattleTileEffectPhase.ts:108`） | 文字缺「殘血 ≤30%」 | 文字補上 ⚑ |
| 23 | 殼標示組（丹陽、常山女、解煩、吳國、錦帆、白耳、元戎、虎痴、惡來、先登、藤甲、南蠻；殼） | 卡面「效果待補」＋灰態（`TallyCardStyle.ts:189,210`）；註解「不可出陣」（`TallyCardStyle.ts:77`） | 實際可出陣：拖曳到部署（`ui/components/DeployComposite.ts:473,501` 取 tally 不查殼）→ `BattleController.tryDeployTroop`（:646-668 無殼檢查）→ `bindTallyAffinity` 呼叫 `applyTallyPassive`（:609-610）。被動在戰鬥中生效（TP.ts:97-160 表：丹陽 106、常山女 142、解煩 104、吳國 112、錦帆 124、白耳 134、元戎 135-139、虎痴 121-123、惡來 153-154、先登 144、藤甲 119-121、南蠻 150）。「灰態」只是遮罩（`TigerTallyComposite.ts:842`），不擋拖曳 | 標示與實際相反：12 張標「不可出陣」卻能出陣、被動照常生效 | 刪「不可出陣」與灰態，或改標「主動待補、被動已生效」；若要真的擋出陣，會直接取消這 12 張的被動 ⚑。另：藤甲「火攻 ×3」只套技能傷害（`BattleSkillDamageResolver.ts:84`），火場傷害未乘；南蠻「輕型步兵」實作為所有步兵且後一格須空（TP.ts:490）；先登「攻城 ×2」只在 `BattleSpecialResolvePhase.ts:51` 條件下，未核 |

## 修正草案的既有說法
- 當陽符「只定身自己」不對：實作是定身周圍 3x3 敵軍（No.11）；「自己定身」只出現在戰法庫說明。
- 都督符「只燃目標」只對主動 profile 成立；被動已燃目標及周圍 1 格（No.17）。
- 毒箭實際為 5%（`BuffStackHeal.ts:14`），10% 是無人讀的欄位（No.8）。
- 百步穿楊無距離門檻，確認（No.12）。
- 殼數為 19（非 23）。`TigerTallySpecTactics.ts:77-80` 與 `BattleSkillProfiles.ts:803` 的註解仍寫 23，已過時。

## 相符或無法判定（一行列名）
- 相符：白馬義從（騎射合一，TP.ts:97）、神威符（被動每格 +15%、上限 4 格、無視地形；主動 8%／40% 與被動不一致，但文字無數字）、工甲符（被動穿透 30%、連擊 +20%×2 層）、止啼符（被動後排兩列 ×1.5）、南蠻勇士、南蠻豹騎（裁定，基礎攻防血 ×1.1，`TigerTallySpecTactics.ts:91-92`，文字「特殊戰法待定」與實作一致）。
- 無法判定：火神符（No.16）、先登「攻城 ×2」（列於 No.23）。

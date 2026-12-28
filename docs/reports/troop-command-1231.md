# 統軍加成第 1 項（純函式＋資料檔＋測試）

底版：origin/cloud/v66-r17 實際 HEAD 54cee8098a（裁定給的 3754cee809 不存在，已依實際 HEAD）。
補丁：docs/patches/troop-command-1231a.patch（相對 54cee8098a，只新增 3 檔）。r17 上 git apply --check 通過；tsc -p tsconfig.test.json 0 錯；全套單元測試 exit 0，新套件 13 條全過。

新增檔：
- assets/scripts/core/systems/TroopCommandBonus.ts（純函式，不 import cc，不讀 session）
- assets/resources/data/troop-command.provisional.json（全部 coef = 0，totalCap 0.3，單項 cap 0.05，戰功稱號 0.02）
- tests/TroopCommandBonus.test.ts
- .meta：未產生（依指示不手寫），三個新檔都缺 .meta。

算式：x_i = 正規化(原始值) ∈ [0,1]；bonus_i = min(cap_i, coef_i·x_i)；total = min(Σbonus, totalCap)；乘數 = 1 + total。全 0 時乘數恰為 1。負值、NaN、缺值一律為 0。開關 troopCommandEnabled(preview, search) 需 preview 且 ?troopCommand=1，預設關（preview 由呼叫端傳入 PREVIEW）。

來源共 16 項（名聲與官階分開計）。「已生效」以 r17 查證，戰鬥結算檔相對基準未改動，行號沿用。

| 來源 | 正規化 | 資料位置 | 戰場已生效？ |
|---|---|---|---|
| 學府評級 | S/A/B/C → 1/.75/.5/.25 | core/systems/nurture/AcademyGraduation.ts:130 | 未生效（戰場無引用） |
| 六圍 | 六項 ÷100 取平均 | core/models/GeneralUnit.ts（str..pol） | 部分：lea 統率 battle/runtime/BattleUnitSpawner.ts:64；str/int 士氣下限 :75；cha/pol 未生效 |
| 裝備 | applyEquipBonuses 增量總和 ÷600 | core/systems/EquipmentBonus.ts:59 | 未生效（只有測試呼叫） |
| 戰法 | 已裝備數 ÷4 | core/systems/TacticLoadout.ts:13 | 已生效：battle/runtime/BattleTileBuffLifecycleManager.ts:117 |
| 傳承奧義 | 已傳承數 ÷3 | core/systems/HeirArts.ts（GameSession.ts:2323） | 奧義傷害已生效 battle/runtime/BattleSkillDispatcher.ts:550；子嗣奧義未接小兵攻防 |
| 世家 | 同族出陣數 ÷3 | core/systems/KinBattleEffects.ts:113 | 已生效：core/models/TroopUnit.ts:132,137（×1.25）；battle/controllers/BattleController.ts:505-508 |
| 虎符 | 品質 × 星/5 | battle/runtime/BattleCombatResolver.ts:117-126 | 已生效：TroopUnit.ts:145-146，BattleCombatResolver.ts:143-150 |
| 道具 | 出陣道具數 ÷3 | core/systems/ItemEffectDispatcher.ts | 攻防未生效（戰場只用天氣道具 WeatherItemUseFlow.ts:30） |
| 人脈 | 關係數 ÷10 | 無來源（BeautyContest.ts:9 的人脈池屬選美活動，非武將屬性） | 無來源 |
| 心情 | 0~100 ÷100 | 無武將心情欄位；GameSession.ts:2675 adjustMood 只作配偶 | 未生效 |
| 名聲 | 功績點 ÷1500 | core/models/GeneralUnit.ts:95；core/systems/GeneralRankProgress.ts:21 | 升階已生效 battle/shared/InBattleAscension.ts:92；攻防未生效 |
| 官階 | 1～10 → 0～1 | core/systems/GeneralRankProgress.ts:13,16（現為 6 階，0～5） | 已生效於帶兵上限 InBattleAscension.ts:86、移動與暴擊 battle/runtime/BattleAscensionRuntime.ts:63-64、BattleCombatResolver.ts:363；攻防未生效 |
| 戰功稱號 | 稱號數 ÷10 | 無來源（找不到稱號資料；core/systems/BattleFeats.ts 是每場小目標） | 無來源 |
| 血脈因子 | 因子數 ÷6 | 無直接資料；戰場讀的是狂怒基因 core/systems/WhiteFactorTraits.ts:27 | 狂怒基因已生效 BattleCombatResolver.ts:122,145；是否等同血脈因子未確認 |
| 兵種適性 | S～D → 1～0 | core/systems/BattleAptitude.ts（resolveAptitude） | 已生效 BattleCombatResolver.ts:166 |
| 精力 | 0~100 ÷100 | core/systems/StaminaBurn.ts | 攻防未生效（只在殘局燃燒 BattleController.ts:1891-1904） |

接戰場前必須扣除的重複計算：統率、武力與智力（出生時已乘進小兵）、適性、虎符、世家（已在 getEffectiveAttack/Defense）、戰法地格加攻、官階暴擊。統軍只能補「未生效」的來源。

其他注意：
- calculateBattlePowerRating 只被 core/systems/SortiePrediction.ts:55 用於預測，不進戰場傷害。
- 「名聲與官階」依裁定拆成兩個來源，合計 16 項。
- 官階資料仍是 6 階（GeneralRankProgress.ts:16），與裁定的 1～10 階不符，是資料缺口。
- 單項上限、總上限與正規化除數皆為暫定值，未經數值平衡。
- 未動存檔欄位，未推送，未改戰場。

// @spec-source → 戰法場景規格書.md (doc_spec_0039)、主戰場UI規格書.md (doc_ui_0001)；PROG-2-1429 依建檔紀錄補標出處
import { BattleTactic } from "../../core/config/Constants";

export interface BattleSceneGambitSummary {
  label: string;
  description: string;
}

const SCENE_GAMBIT_LABELS: Partial<Record<BattleTactic, string>> = {
  [BattleTactic.FireAttack]: "火攻場勢",
  [BattleTactic.FloodAttack]: "水淹場勢",
  [BattleTactic.RockSlide]: "落石封路",
  [BattleTactic.AmbushAttack]: "森林伏兵",
  [BattleTactic.NightRaid]: "夜襲奇襲",
  [BattleTactic.Siege]: "攻城戰",
};

const SCENE_GAMBIT_DESCRIPTIONS: Partial<Record<BattleTactic, string>> = {
  [BattleTactic.FireAttack]: "中線火海已展開，停留其中的部隊會持續受傷。",
  [BattleTactic.FloodAttack]: "河道激流已成形，進入水域的部隊會被順流推移。",
  [BattleTactic.RockSlide]: "前方落石封鎖部分路線，部隊將被迫繞行。",
  [BattleTactic.AmbushAttack]: "前 2 回合我方伏兵隱匿，敵軍索敵會忽略我方潛伏單位。",
  [BattleTactic.NightRaid]: "前 2 回合夜襲生效：我方先制增傷，敵軍遠程視野受限。",
  [BattleTactic.Siege]: "城前護城河減緩行軍，我方衝車破門增傷，城牆守軍受地利加成。",
};

/** 翻譯函式（與 battleTr 同簽名）；未傳時回傳繁中預設字串 */
export type GambitTr = (key: string, fallback: string) => string;

const SCENE_GAMBIT_ID: Partial<Record<BattleTactic, string>> = {
  [BattleTactic.FireAttack]: "fire",
  [BattleTactic.FloodAttack]: "flood",
  [BattleTactic.RockSlide]: "rock",
  [BattleTactic.AmbushAttack]: "ambush",
  [BattleTactic.NightRaid]: "night_raid",
  [BattleTactic.Siege]: "siege",
};

const identityTr: GambitTr = (_key, fallback) => fallback;

export function buildSceneGambitSummary(battleTactic: BattleTactic, tr: GambitTr = identityTr): BattleSceneGambitSummary | null {
  if (battleTactic === BattleTactic.Normal) {
    return null;
  }

  const id = SCENE_GAMBIT_ID[battleTactic];
  if (!id) {
    return {
      label: tr("battle.gambit.default.label", "場景戰法"),
      description: tr("battle.gambit.default.desc", "場景戰法已生效"),
    };
  }
  return {
    label: tr(`battle.gambit.${id}.label`, SCENE_GAMBIT_LABELS[battleTactic] ?? "場景戰法"),
    description: tr(`battle.gambit.${id}.desc`, SCENE_GAMBIT_DESCRIPTIONS[battleTactic] ?? "場景戰法已生效"),
  };
}

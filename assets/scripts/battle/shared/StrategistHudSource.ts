// @spec-source → 關卡設計系統.md (doc_spec_0049) §D-4 軍師 HUD、§I 互動物件回收（PROG-2-1599）
/**
 * StrategistHudSource — 從戰場狀態組出軍師 HUD 的輸入（純邏輯，不依賴 cc）
 *
 * 只讀已在場上的格子效果與回收累計：落石 → 落石機關、營帳 → 營帳、埋伏陷阱 → 陷阱；
 * 本回合危害只列場上正在作用的（火場、水流、深水／陷阱）。對策缺口目前沒有資料來源，由呼叫端補。
 * 場景戰法戰鬥另帶參謀常駐行（主戰場UI §6.3，PROG-2-1758）：由呼叫端傳入出征參謀官（strategist）；沒派則顯示「未派軍師」。
 * 戰場 HUD 尚無欄位節點；PROG-2-1744 先由 BattleUIBridge 每回合以 strategistHudLogLine 寫進戰場日誌（內容沒變不重寫）。
 *
 * Unity 對照：像 HUD Presenter 的資料轉接器，把 BattleState 轉成 ViewModel。
 */
import type { BattleState } from '../models/BattleState';
import type { InteractiveObjectKind, InteractiveObjectView, StrategistHudInput } from '../../core/systems/StrategistHud';
import { FIRE_RAID_TILE_NOTE, FLOODGATE_TILE_NOTE, ROCK_SLIDE_TILE_NOTE } from './StageSalvage';
import { AMBUSH_TRAP_TILE_NOTE } from './BattleTacticBehavior';
import { BattleTactic } from '../../core/config/Constants';
import { identityTranslate, type BattleLabelTranslate } from './BattleDamageSourceLabel';
import { battleTacticLabel, TERRAIN_LABEL, WEATHER_LABEL } from '../../shared/BattleEntryParams';
import { Faction, TerrainType, Weather } from '../../shared/CommonEnums';
import { battleAptitudeProfileOf, terrainGradeOf, weatherGradeOf } from '../../core/systems/BattleAptitude';
import { environmentBonusText, type EnvironmentFactor } from '../../core/systems/EnvironmentBonus';
import { sceneGambitGateOf } from './SceneGambitTrigger';
import { counterTagLabel } from '../../core/systems/LoadoutCheck';
import { toPower } from '../../core/systems/StatLayers';

/** 格子備註 → 互動物件類別 */
const OBJECT_KIND_BY_NOTE: Readonly<Record<string, InteractiveObjectKind>> = {
  [ROCK_SLIDE_TILE_NOTE]: 'Rockfall_Node',
  [FLOODGATE_TILE_NOTE]: 'Floodgate',
  'scene-gambit:camp': 'Camp_Target',
  [AMBUSH_TRAP_TILE_NOTE]: 'Trap_Cluster',
};

/** playerIntel：玩家累積情報（GameSession.intel）；有傳且戰法設情報門檻時，參謀常駐行附「情報 目前 / 門檻」（PROG-2-1760） */
export function strategistHudInputOf(state: BattleState, missingCounters: readonly string[] = [], playerIntel?: number, tr: BattleLabelTranslate = identityTranslate, strategist?: { name: string; int: number } | null): StrategistHudInput {
  const interactiveObjects: InteractiveObjectView[] = [];
  const hazards = new Set<string>();
  for (const effect of state.tileEffects.values()) {
    const kind = effect.notes ? OBJECT_KIND_BY_NOTE[effect.notes] : undefined;
    if (kind) interactiveObjects.push({ kind, state: 'alive' });
    if (effect.notes === FIRE_RAID_TILE_NOTE || effect.state === 'hazard-fire') hazards.add(tr('battle.hazard.fire_spread', '火場延燒'));
    else if (effect.state === 'river-current' && (effect.damagePerTurn ?? 0) > 0) hazards.add(tr('battle.hazard.deep_water', '深水'));
    else if (effect.state === 'river-current' && effect.notes === 'scene-gambit:flood-attack') hazards.add(tr('battle.hazard.water_push', '水流推移'));
    else if (effect.notes === AMBUSH_TRAP_TILE_NOTE) hazards.add(tr('battle.hazard.ambush_trap', '埋伏陷阱'));
  }
  // 已擊破的落石格已從場上移除，依累計數補列「已回收」（PROG-2-1745）
  for (let i = 0; i < (state.recoveredRockSlides ?? 0); i++) interactiveObjects.push({ kind: 'Rockfall_Node', state: 'recovered' });
  // 已佔領的水門已從場上移除，依累計數補列「已回收」（PROG-2-1863）
  for (let i = 0; i < (state.capturedFloodgates ?? 0); i++) interactiveObjects.push({ kind: 'Floodgate', state: 'recovered' });
  // 已被敵軍踩中的陷阱已從場上移除，依累計數補列「已觸發」（PROG-2-1750）
  for (let i = 0; i < (state.triggeredAmbushTraps ?? 0); i++) interactiveObjects.push({ kind: 'Trap_Cluster', state: 'triggered' });
  const gate = sceneGambitGateOf(state.battleTactic);
  const intel = gate && gate.intelThreshold > 0 && playerIntel !== undefined && Number.isFinite(playerIntel)
    ? { current: Math.max(0, Math.floor(playerIntel)), required: gate.intelThreshold }
    : undefined;
  const environmentBonus = environmentBonusOf(state, tr);
  return {
    ...(environmentBonus ? { environmentBonus } : {}),
    hazardsThisTurn: Array.from(hazards),
    interactiveObjects,
    salvage: { ...state.stageSalvage },
    missingCounters: missingCounters.map((g) => counterTagLabel(g, tr)),
    executing: state.battleTactic !== BattleTactic.Normal
      // 守城戰時我方非攻城，不顯示「攻城戰」；沒派參謀官（strategist 為空）顯示「未派軍師」且不寫智力
      ? { name: strategist ? strategist.name : tr('battle.strategist.unassigned', '未派軍師'), ...(strategist && typeof strategist.int === 'number' ? { int: toPower(strategist.int) } : {}), tactic: state.siegeDefender === Faction.Player && state.battleTactic === BattleTactic.Siege ? tr('battle.tactic.defense_siege', '守城戰') : battleTacticLabel(state.battleTactic), ...(intel ? { intel } : {}) }
      : undefined,
  };
}

/** 我方主將對本場天氣與場上各地形的適性加成（主戰場UI §6.3，PROG-2-1893）；地形依棋盤出現順序 */
const TERRAIN_TR_KEY: Partial<Record<TerrainType, string>> = {
  [TerrainType.Plain]: 'plain', [TerrainType.River]: 'river', [TerrainType.Mountain]: 'mountain',
  [TerrainType.Fortress]: 'fortress', [TerrainType.Desert]: 'desert', [TerrainType.Forest]: 'forest',
};
const WEATHER_TR_KEY: Partial<Record<Weather, string>> = {
  [Weather.Clear]: 'clear', [Weather.Rain]: 'rain', [Weather.Fog]: 'fog', [Weather.Windy]: 'windy',
  [Weather.Night]: 'night', [Weather.Thunder]: 'thunder', [Weather.Snow]: 'snow', [Weather.Sandstorm]: 'sandstorm',
};

/** 地形／天氣名稱走 i18n battle.terrain.* 與 battle.weather.*；沒對應鍵時退回原本的中文標籤 */
function terrainLabelOf(terrain: TerrainType, tr: BattleLabelTranslate): string {
  const key = TERRAIN_TR_KEY[terrain];
  return key ? tr(`battle.terrain.${key}`, TERRAIN_LABEL[terrain]) : String(terrain);
}
function weatherLabelOf(weather: Weather, tr: BattleLabelTranslate): string {
  const key = WEATHER_TR_KEY[weather];
  return key ? tr(`battle.weather.${key}`, WEATHER_LABEL[weather]) : String(weather);
}

function environmentBonusOf(state: BattleState, tr: BattleLabelTranslate = identityTranslate): string {
  const profile = battleAptitudeProfileOf(state.playerGeneral);
  if (!profile) return '';
  const factors: EnvironmentFactor[] = [{ label: weatherLabelOf(state.weather, tr), grade: weatherGradeOf(profile, state.weather) }];
  for (const cell of state.cells) factors.push({ label: terrainLabelOf(cell.terrain, tr), grade: terrainGradeOf(profile, cell.terrain) });
  return environmentBonusText(factors, tr('battle.log.list_sep', '、'));
}

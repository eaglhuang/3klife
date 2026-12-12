// @spec-source → 天氣對戰法強約束規則與UI灰化提示規格書.md（doc_spec_0388）；兵種地形強弱勢（doc_spec_0386）；五大地形格特殊效果（doc_spec_0387）
/**
 * WeatherTerrainHint — 戰場內點天氣名稱／地格時，顯示「程式目前真的生效的效果」一行說明（純邏輯，不依賴 cc）
 *
 * 原則：
 *   - 只寫程式真的有做的效果；規格有寫但程式沒做的一律不列（例如雷暴機械損毀、雨天機械故障、大霧視野 -3）。
 *   - 數字一律從現有規則函式取（WeatherTacticRestriction／TerrainTroopRules／BattleAptitude／DesertVitality），
 *     效果數值改了，說明自動跟著變，不另外寫死一份。
 *   - 文字全走 i18n（t 由呼叫端注入）；這裡只組出 key 與參數。
 *
 * Unity 對照：像 ScriptableObject 上的效果描述欄，讀規則資料產生 tooltip 文字，不手寫數字。
 */
import { Weather, TerrainType, TroopType } from '../../shared/CommonEnums';
import {
    checkTacticWeather,
    FIRE_TAG,
    fireDamageMultiplier,
    floodDepthBonus,
    weatherRangedHitDelta,
    weatherRangedRangeDelta,
} from './WeatherTacticRestriction';
import { WATER_D_ATTACK_FACTOR, WATER_D_MOVE_SET_TO } from './BattleAptitude';
import { FOREST_D_ATTACK_RANGE_CAP, FOREST_S_EVASION_BONUS, getTerrainTroopEffect } from './TerrainTroopRules';
import { DESERT_BASE_VITALITY_DRAIN } from './DesertVitality';

export type HintTranslate = (key: string, ...args: string[]) => string;

const pct = (v: number): string => String(Math.round(Math.abs(v) * 100));
const signed = (v: number): string => (v > 0 ? `+${v}` : `${v}`);

/** 天氣效果片段（i18n key + 參數）；沒有效果回空陣列 */
function weatherEffectKeys(t: HintTranslate, weather: Weather): string[] {
    const parts: string[] = [];
    const hit = weatherRangedHitDelta(weather);
    if (hit !== 0) parts.push(t('battle.hint.weather.ranged_hit', signed(Math.round(hit * 100))));
    const range = weatherRangedRangeDelta(weather);
    if (range !== 0) parts.push(t('battle.hint.weather.ranged_range', signed(range)));
    if (!checkTacticWeather([FIRE_TAG], weather).allowed) parts.push(t('battle.hint.weather.fire_ban'));
    const fire = fireDamageMultiplier([FIRE_TAG], weather);
    if (fire !== 1) parts.push(t('battle.hint.weather.fire_mult', String(fire)));
    const flood = floodDepthBonus(weather);
    if (flood > 0) parts.push(t('battle.hint.weather.flood', String(flood)));
    // 夜戰：遠程 -25% 只在一般夜戰生效；夜襲場景改為全軍命中 -25%（見 BattleCombatResolver 夜襲分支）
    if (weather === Weather.Night) parts.push(t('battle.hint.weather.night_raid', pct(weatherRangedHitDelta(Weather.Night))));
    return parts;
}

/**
 * 點天氣名稱時的一行說明：「大霧：遠程命中 -30%、火計禁用」；沒有效果時「晴天：無額外戰場效果」。
 * weather 為 null（尚未設定）時回傳 null。
 */
export function weatherBattleHint(t: HintTranslate, weather: string | null): string | null {
    if (!weather) return null;
    const name = t(`battle.env.weather.${weather}`);
    const parts = weatherEffectKeys(t, weather as Weather);
    const body = parts.length > 0 ? parts.join(t('battle.hint.join')) : t('battle.hint.weather.none');
    return t('battle.hint.line', name, body);
}

const TERRAIN_NAME_KEY: Readonly<Record<TerrainType, string>> = {
    [TerrainType.Plain]: 'battle.hint.terrain_name.plain',
    [TerrainType.River]: 'battle.hint.terrain_name.river',
    [TerrainType.Mountain]: 'battle.hint.terrain_name.mountain',
    [TerrainType.Fortress]: 'battle.hint.terrain_name.fortress',
    [TerrainType.Desert]: 'battle.hint.terrain_name.desert',
    [TerrainType.Forest]: 'battle.hint.terrain_name.forest',
};

/** 地格效果片段（不分部隊的通用描述）；適性 S／D 的效果以「適性」字樣標明對象 */
function terrainEffectKeys(t: HintTranslate, terrain: TerrainType): string[] {
    const parts: string[] = [];
    const cavalry = getTerrainTroopEffect(TroopType.Cavalry, terrain);
    if (cavalry.moveDelta !== 0) parts.push(t('battle.hint.terrain.cavalry_move', signed(cavalry.moveDelta)));
    const infantry = getTerrainTroopEffect(TroopType.Infantry, terrain);
    if (infantry.defenseMult !== 0) parts.push(t('battle.hint.terrain.infantry_def', pct(infantry.defenseMult)));
    const archer = getTerrainTroopEffect(TroopType.Archer, terrain);
    if (archer.attackRangeDelta !== 0) parts.push(t('battle.hint.terrain.archer_range', signed(archer.attackRangeDelta)));
    if (archer.stealthBonus !== 0) parts.push(t('battle.hint.terrain.archer_stealth', pct(archer.stealthBonus)));
    if (terrain === TerrainType.River) {
        parts.push(t('battle.hint.terrain.water_d', String(WATER_D_ATTACK_FACTOR), String(WATER_D_MOVE_SET_TO)));
    }
    if (terrain === TerrainType.Desert) {
        parts.push(t('battle.hint.terrain.desert_drain', String(DESERT_BASE_VITALITY_DRAIN), String(DESERT_BASE_VITALITY_DRAIN * 0.5)));
    }
    if (terrain === TerrainType.Forest) {
        parts.push(t('battle.hint.terrain.forest_s', pct(FOREST_S_EVASION_BONUS)));
        parts.push(t('battle.hint.terrain.forest_d', String(FOREST_D_ATTACK_RANGE_CAP)));
    }
    return parts;
}

/**
 * 點地格（沒有 buff）時的一行說明：「林地：騎兵移動 -1、弓兵被攻擊時敵方命中 -20%、…」；
 * 沒有任何地形效果（例如關隘）時「關隘：無額外地形效果」。
 */
export function terrainBattleHint(t: HintTranslate, terrain: string | null | undefined): string | null {
    if (!terrain) return null;
    const type = terrain as TerrainType;
    const nameKey = TERRAIN_NAME_KEY[type];
    if (!nameKey) return null;
    const parts = terrainEffectKeys(t, type);
    const body = parts.length > 0 ? parts.join(t('battle.hint.join')) : t('battle.hint.terrain.none');
    return t('battle.hint.line', t(nameKey), body);
}

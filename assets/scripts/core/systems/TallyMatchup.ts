// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §9 剋制推薦
/**
 * TallyMatchup — 一張虎符這場有利還是不利（純邏輯，不依賴 cc）。
 * 只看戰場真的會用到的三件事：兵種相剋、天氣對遠程、虎符的地形適性；倍率沿用戰場那幾張表，不另訂數字。
 * 結果只給畫面「推薦／優勢／劣勢」與一行原因，不給分數。
 */
import { TROOP_COUNTER_TUNING } from '../../battle/shared/TroopCounterTactics';
import { TerrainType, TroopType, Weather } from '../../shared/CommonEnums';
import type { TallyAffinityProfile } from '../../shared/TallyCardContract';
import { APTITUDE_MODIFIERS, normalizeAptitudeGrade } from './BattleAptitude';
import { FormulaSystem } from './FormulaSystem';
import { weatherRangedHitDelta, weatherRangedRangeDelta } from './WeatherTacticRestriction';

export type TallyVerdict = 'recommend' | 'good' | 'even' | 'bad';

export interface TallyMatchReason { key: string; zh: string; arg?: { troop: string } | { terrain: string }; good: boolean }
export interface TallyMatch { verdict: TallyVerdict; reasons: TallyMatchReason[] }

export interface TallyMatchField {
    /** 敵方部隊的兵種，一支一筆；沒資料就空的 */
    enemyTroops: readonly string[];
    weather: Weather | null;
    /** 佔戰場最多的特殊地形；大多是平地就 null */
    terrain: TerrainType | null;
}

export interface TallyMatchCard { cardId: string; unitType: string; affinity?: TallyAffinityProfile }

/** 特殊地形至少佔幾成才算這場的地形 */
const TERRAIN_SHARE = 0.25;
/** 有利與不利要差多少才標出來 */
const MARK_GAP = 0.08;
/** 遠程射程少一格，大約少打一成 */
const RANGE_STEP = 0.1;

/** 佔最多的非平地地形 */
export function mainTerrainOf(grid: ReadonlyArray<ReadonlyArray<TerrainType>> | null | undefined): TerrainType | null {
    const count = new Map<TerrainType, number>();
    let total = 0;
    for (const row of grid ?? []) for (const cell of row) { total += 1; count.set(cell, (count.get(cell) ?? 0) + 1); }
    let best: TerrainType | null = null;
    for (const [terrain, n] of count) {
        if (terrain !== TerrainType.Plain && n >= total * TERRAIN_SHARE && n > (best ? count.get(best)! : 0)) best = terrain;
    }
    return best;
}

interface Scored { cardId: string; score: number; reasons: Array<TallyMatchReason & { weight: number }> }

function score(card: TallyMatchCard, field: TallyMatchField): Scored {
    const formula = new FormulaSystem();
    const own = card.unitType.toLowerCase() as TroopType;
    const reasons: Scored['reasons'] = [];
    const add = (weight: number, key: string, zh: string, arg?: TallyMatchReason['arg']): void => {
        if (weight !== 0) reasons.push({ key, zh, arg, good: weight > 0, weight });
    };
    const share = 1 / Math.max(1, field.enemyTroops.length);
    const gains = new Map<string, number>();
    for (const raw of field.enemyTroops) {
        const foe = raw.toLowerCase() as TroopType;
        const edge = formula.getCounterMultiplier(own, foe) - formula.getCounterMultiplier(foe, own);
        gains.set(foe, (gains.get(foe) ?? 0) + edge * share);
    }
    for (const [foe, gain] of gains) {
        if (gain > 0 && TROOP_COUNTER_TUNING.pikeInterceptRange > 0 && own === TroopType.Pikeman && foe === TroopType.Cavalry) add(gain, 'sortie.match.intercept', '槍兵能攔住騎兵');
        else if (gain > 0) add(gain, 'sortie.match.counter', '剋敵方{0}', { troop: foe });
        else add(gain, 'sortie.match.countered', '被敵方{0}剋', { troop: foe });
    }
    if (own === TroopType.Archer && field.weather) {
        add(weatherRangedHitDelta(field.weather) + weatherRangedRangeDelta(field.weather) * RANGE_STEP, 'sortie.match.weather.archer', '這種天氣弓箭難命中');
    }
    if (field.terrain) {
        const mod = APTITUDE_MODIFIERS[normalizeAptitudeGrade(card.affinity?.terrainGrades?.[field.terrain])].atk;
        if (mod > 0) add(mod, 'sortie.match.terrain.good', '擅長{0}', { terrain: field.terrain });
        else add(mod, 'sortie.match.terrain.bad', '不擅長{0}', { terrain: field.terrain });
    }
    reasons.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
    return { cardId: card.cardId, score: reasons.reduce((sum, r) => sum + r.weight, 0), reasons };
}

/** 每張卡的評語；最有利的前 topCount 張標「推薦」。回傳順序＝推薦順序（同分照原順序） */
export function judgeTallies(cards: readonly TallyMatchCard[], field: TallyMatchField, topCount: number): Array<{ cardId: string } & TallyMatch> {
    return cards.map((card, order) => ({ ...score(card, field), order }))
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .map((s, rank) => {
            const side = s.score >= MARK_GAP ? 'good' : s.score <= -MARK_GAP ? 'bad' : 'even';
            const verdict: TallyVerdict = side === 'good' && rank < topCount ? 'recommend' : side;
            // 先講跟結論同方向的原因
            const reasons = [...s.reasons].sort((a, b) => Number(b.good === (s.score > 0)) - Number(a.good === (s.score > 0)))
                .map(({ weight: _weight, ...reason }) => reason);
            return { cardId: s.cardId, verdict, reasons };
        });
}

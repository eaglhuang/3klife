/**
 * RivalGrowth — 諸侯坐大（只有預覽版網址帶 ?rivalGrowth=1 才生效）。
 * 一、各家每季兵糧隨城數成長（地盤大的養得起更多兵）。
 * 二、霸主傾向（資料預設空白）：指定的那一家更積極——多徵兵、不必師出有名、一季可多路開戰。
 * 占城到上限就停；誰是霸主由資料與家族代號推得，不另存。
 */
import data from '../../../resources/data/rival-growth.provisional.json';
import { lordHash } from '../../shared/lords/LordStamp';
import { type LordRules, type WorldState } from '../../shared/lords/WorldState';
import { nationDef } from './RivalNations';
import { previewSearch } from './PreviewUrl';

export interface CityGrowthTuning {
    readonly troopsPerCity: number;
    /** 城數平方項：大者成長得更快；0＝只算線性 */
    readonly troopsPerCitySquared: number;
    readonly foodPerCity: number;
    readonly maxTroops: number;
    readonly capRatio: number;
}

export interface TendencyTuning {
    /** 空白＝不指定；一家＝固定他；多家＝照 pick 挑 */
    readonly candidates: readonly string[];
    /** seed：依家族代號挑；troops：開局兵力最多的 */
    readonly pick: string;
    readonly startSeason: number;
    readonly troopsPerCity: number;
    readonly troopsFlat: number;
    readonly maxTroops: number;
    readonly warsPerSeason: number;
    readonly maxWars: number;
    readonly capRatio: number;
    /** 候選空白時，每局從全部諸侯裡依家族代號抽一家 */
    readonly drawEachGame?: boolean;
    /** strengths 裡的一檔；空白＝照 tendency 本身的值 */
    readonly strength?: string;
}

export type HegemonStrength = Pick<TendencyTuning, 'troopsPerCity' | 'troopsFlat' | 'warsPerSeason' | 'maxWars' | 'capRatio'>;

export interface RivalGrowthTuning {
    readonly growth: CityGrowthTuning;
    readonly tendency: TendencyTuning;
    readonly newsThresholds: readonly number[];
    readonly strengths?: Readonly<Record<string, HegemonStrength>>;
}

export const RIVAL_GROWTH_TUNING: RivalGrowthTuning = data;

export function rivalGrowthFlagged(search: string = previewSearch()): boolean {
    return /[?&]rivalGrowth=1(&|$)/.test(search);
}

export interface RivalSurge {
    readonly state: WorldState;
    /** 這一季的霸主；沒指定、還沒到時間、候選都滅了或已到上限時沒有 */
    readonly hegemonId?: string;
    readonly warsPerSeason: number;
}

/** 套上選定強度後的霸主係數 */
export function tendencyOf(tuning: RivalGrowthTuning = RIVAL_GROWTH_TUNING): TendencyTuning {
    const preset = tuning.tendency.strength ? tuning.strengths?.[tuning.tendency.strength] : undefined;
    return preset ? { ...tuning.tendency, ...preset } : tuning.tendency;
}

/** 照資料挑一家；他滅了就換名單上的下一家。名單空白回 undefined */
export function hegemonCandidate(state: WorldState, saveKey: string, tuning: TendencyTuning = tendencyOf()): string | undefined {
    const candidates = tuning.candidates.length === 0 && tuning.drawEachGame ? Object.keys(state.lords).sort() : tuning.candidates;
    const n = candidates.length;
    if (n === 0) return undefined;
    const opening = (id: string): number => nationDef(id)?.troops ?? 0;
    const order = tuning.pick === 'troops'
        ? [...candidates].sort((a, b) => opening(b) - opening(a) || (a < b ? -1 : 1))
        : candidates.map((_c, i) => candidates[(lordHash(saveKey) + i) % n]);
    return order.find((id) => state.lords[id] && !state.lords[id].fallen);
}

export function hegemonRules(rules: LordRules, tuning: TendencyTuning = tendencyOf()): LordRules {
    return {
        ...rules,
        war: { ...rules.war, loserRestSeasons: 0, maxFatigue: 100, maxSimultaneousWars: Math.max(rules.war.maxSimultaneousWars, tuning.maxWars) },
        // 一季可多路開戰：剛宣過戰不算「要休息」
        pace: { ...rules.pace, boldMinSeasons: 0 },
    };
}

export function applyRivalSurge(state: WorldState, saveKey: string, tuning: RivalGrowthTuning = RIVAL_GROWTH_TUNING): RivalSurge {
    const count = new Map<string, number>();
    let owned = 0;
    for (const c of Object.values(state.worldCities)) {
        if (!c.ownerId) continue;
        owned += 1;
        count.set(c.ownerId, (count.get(c.ownerId) ?? 0) + 1);
    }
    const under = (id: string, cap: number): number => {
        const mine = count.get(id) ?? 0;
        return owned > 0 && mine / owned < cap ? mine : 0;
    };
    const lords = { ...state.lords };
    const g = tuning.growth;
    for (const lord of Object.values(state.lords)) {
        const n = lord.fallen ? 0 : under(lord.id, g.capRatio);
        if (n === 0) continue;
        const more = n * g.troopsPerCity + n * n * g.troopsPerCitySquared;
        lords[lord.id] = { ...lord, troops: Math.max(lord.troops, Math.min(g.maxTroops, lord.troops + more)), food: lord.food + n * g.foodPerCity };
    }
    const t = tendencyOf(tuning);
    const id = state.season >= t.startSeason ? hegemonCandidate(state, saveKey, t) : undefined;
    const mine = id ? under(id, t.capRatio) : 0;
    if (!id || mine === 0) return { state: { ...state, lords }, warsPerSeason: 1 };
    const lord = lords[id];
    const troops = Math.max(lord.troops, Math.min(t.maxTroops, lord.troops + t.troopsFlat + mine * t.troopsPerCity));
    // 兵多要吃糧：補到養得起（糧上限另有存檔裁切，每季補一次）
    lords[id] = { ...lord, troops, food: Math.max(lord.food, 10000), warAnyway: true };
    return { state: { ...state, lords }, hegemonId: id, warsPerSeason: t.warsPerSeason };
}

/**
 * RivalGrowth — 諸侯坐大（只有預覽版網址帶 ?rivalGrowth=1 才生效）。
 * 從某一季起固定一家當霸主：多徵兵、不必師出有名、一季可多路開戰；占城到上限就停。
 * 霸主由家族代號推得，不另存。
 */
import data from '../../../resources/data/rival-growth.provisional.json';
import { lordHash } from '../../shared/lords/LordStamp';
import { type LordRules, type WorldState } from '../../shared/lords/WorldState';
import { previewSearch } from './PreviewUrl';

export interface RivalGrowthTuning {
    readonly startSeason: number;
    readonly candidates: readonly string[];
    readonly troopsPerCity: number;
    readonly troopsFlat: number;
    readonly maxTroops: number;
    readonly warsPerSeason: number;
    readonly maxWars: number;
    readonly capRatio: number;
}

export const RIVAL_GROWTH_TUNING: RivalGrowthTuning = data;

export function rivalGrowthFlagged(search: string = previewSearch()): boolean {
    return /[?&]rivalGrowth=1(&|$)/.test(search);
}

export interface RivalSurge {
    readonly state: WorldState;
    /** 這一季的霸主；還沒到時間、候選都滅了或已到上限時沒有 */
    readonly hegemonId?: string;
    readonly warsPerSeason: number;
}

/** 霸主下令看的規則：打輸不用休養、可同時打更多場 */
export function hegemonRules(rules: LordRules, tuning = RIVAL_GROWTH_TUNING): LordRules {
    return {
        ...rules,
        war: { ...rules.war, loserRestSeasons: 0, maxFatigue: 100, maxSimultaneousWars: Math.max(rules.war.maxSimultaneousWars, tuning.maxWars) },
        // 一季可多路開戰：剛宣過戰不算「要休息」
        pace: { ...rules.pace, boldMinSeasons: 0 },
    };
}

/** 依家族代號固定挑一家；他滅了就換名單上的下一家 */
export function hegemonCandidate(state: WorldState, saveKey: string, tuning = RIVAL_GROWTH_TUNING): string | undefined {
    const start = lordHash(saveKey) % tuning.candidates.length;
    for (let i = 0; i < tuning.candidates.length; i++) {
        const id = tuning.candidates[(start + i) % tuning.candidates.length];
        if (state.lords[id] && !state.lords[id].fallen) return id;
    }
    return undefined;
}

export function applyRivalSurge(state: WorldState, saveKey: string, tuning = RIVAL_GROWTH_TUNING): RivalSurge {
    const none: RivalSurge = { state, warsPerSeason: 1 };
    if (state.season < tuning.startSeason) return none;
    const id = hegemonCandidate(state, saveKey, tuning);
    if (!id) return none;
    const owned = Object.values(state.worldCities).filter((c) => c.ownerId && c.ownerId !== '');
    const mine = owned.filter((c) => c.ownerId === id).length;
    if (mine === 0 || owned.length === 0 || mine / owned.length >= tuning.capRatio) return none;
    const lord = state.lords[id];
    const troops = Math.max(lord.troops, Math.min(tuning.maxTroops, lord.troops + tuning.troopsFlat + mine * tuning.troopsPerCity));
    // 兵多要吃糧：補到養得起（糧上限另有存檔裁切，每季補一次）
    const food = Math.max(lord.food, 10000);
    return {
        state: { ...state, lords: { ...state.lords, [id]: { ...lord, troops, food, warAnyway: true } } },
        hegemonId: id,
        warsPerSeason: tuning.warsPerSeason,
    };
}


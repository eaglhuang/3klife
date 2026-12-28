/**
 * MeritBadge — 戰功里程碑的小牌與帶兵加成（純函式）。開關 ?meritBadge=1，預設關。
 * 只算數字，不接戰場；出征編制（?troopCommand=1）要用時呼叫 meritCommandBonus。
 * 數值在 data/merit-badge.json（暫定）。
 */
import { PREVIEW } from 'cc/env';
import { isAdultAge } from '../../shared/rules/AgeGate';
import config from '../../../resources/data/merit-badge.json';
import { BATTLE_MILESTONES } from './BattleRecordStats';

const PCT = config.commandCapacityPct as Readonly<Record<string, number>>;
export const MERIT_BONUS_CAP_PCT: number = config.maxCommandCapacityPct;
/** 未滿 18（或年齡不明）不顯示這類稱號 */
const ADULT_ONLY_TITLE = /斬|修羅/;

/** 只有預覽建置且網址帶 ?meritBadge=1 才打開 */
export function meritBadgeFlagged(preview: boolean = PREVIEW, search?: string): boolean {
    if (!preview) return false;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]meritBadge=1(&|$)/.test(query);
}

export interface MeritGeneral {
    age?: number;
    battleRecord?: { milestones?: readonly string[] };
}

/** 已達成且認得的里程碑（照里程碑表順序、不重複） */
function earned(general: object | null | undefined): typeof BATTLE_MILESTONES[number][] {
    const ids = (general as MeritGeneral | null | undefined)?.battleRecord?.milestones ?? [];
    return BATTLE_MILESTONES.filter((m) => ids.indexOf(m.id) >= 0);
}

export interface MeritCommandBonus {
    /** 帶兵上限加成百分比（已套總上限）；開關關閉為 0 */
    commandCapacityPct: number;
}

/** 武將的帶兵加成；戰功是本人掙的，未成年也照算，只是部分稱號不顯示 */
export function meritCommandBonus(general: object | null | undefined, enabled: boolean = meritBadgeFlagged()): MeritCommandBonus {
    const sum = enabled ? earned(general).reduce((total, m) => total + (PCT[m.id] ?? 0), 0) : 0;
    return { commandCapacityPct: Math.min(MERIT_BONUS_CAP_PCT, sum) };
}

/** 名字旁要掛的稱號 id，加成高的排前面；開關關閉為空 */
export function meritBadgeIds(general: object | null | undefined, enabled: boolean = meritBadgeFlagged()): string[] {
    if (!enabled) return [];
    const adult = isAdultAge((general as MeritGeneral | null | undefined)?.age);
    return earned(general)
        .filter((m) => adult || !ADULT_ONLY_TITLE.test(m.displayName))
        .sort((a, b) => (PCT[b.id] ?? 0) - (PCT[a.id] ?? 0))
        .map((m) => m.id);
}

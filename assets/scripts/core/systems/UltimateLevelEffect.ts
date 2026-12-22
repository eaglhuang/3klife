/**
 * UltimateLevelEffect.ts — 奧義升級對這一招有沒有用（純函式，不依賴 cc）
 *
 * 奧義等級只進傷害公式（UltimateDamage.ultimateAttackOf），所以要同時符合：
 * 實際施放的戰法是直接傷害招，而且主屬性是武力或智力。其他招（控場、補血、增益、統率／政治／魅力系）升級不會變強。
 */
import type { GeneralUltimateSlotConfig } from '../models/GeneralUnit';
import { isBattleSkillImplemented, isDirectDamageBattleSkill, resolveBattleSkillProfile } from './BattleSkillProfiles';
import { grantNextExclusiveUltimate, type ExclusiveUltimateGrant } from './UltimateSlotUnlock';

export interface UltimateLevelDef { scalingStat?: string | null; battleSkillId?: string | null }

/** primarySkillId：奧義沒有自己的戰法時，戰場改放武將主技能 */
export function ultimateLevelHasEffect(def: UltimateLevelDef | undefined, primarySkillId?: string | null): boolean {
    if (!def || (def.scalingStat !== 'str' && def.scalingStat !== 'int')) return false;
    const skillId = def.battleSkillId ?? primarySkillId;
    return !!skillId && isBattleSkillImplemented(skillId) && isDirectDamageBattleSkill(skillId);
}

/** 學府注入用：帶好奧義定義表的送法，簽名與 grantNextExclusiveUltimate 前兩個參數相同 */
export function exclusiveUltimateGranter(
    defs: ReadonlyMap<string, UltimateLevelDef>,
    primarySkillId?: string | null,
): (slots: readonly GeneralUltimateSlotConfig[] | undefined, rebirthCount: number | undefined) => ExclusiveUltimateGrant {
    return (slots, rebirthCount) => grantNextExclusiveUltimate(slots, rebirthCount, (id) => ultimateLevelHasEffect(defs.get(id), primarySkillId));
}

export interface UltimateLevelEffectDef {
    readonly scalingStat?: string | null;
    readonly battleSkillId?: string | null;
}

/** 查不到定義（母表沒載入）時回 true：照原規則升級，不因載入失敗改送別的東西 */
export function ultimateLevelHelps(def: UltimateLevelEffectDef | undefined): boolean {
    if (!def) return true;
    if (def.scalingStat !== 'str' && def.scalingStat !== 'int') return false;
    const kind = def.battleSkillId ? resolveBattleSkillProfile(def.battleSkillId)?.effectKind : undefined;
    return kind === undefined || kind === 'damage';
}

export type UsefulUltimateGrant = Omit<ExclusiveUltimateGrant, 'kind'> & { kind: ExclusiveUltimateGrant['kind'] | 'points' };

/**
 * 沿用 grantNextExclusiveUltimate：還有沒開的招照送；全開時只在「升了有用」的招裡挑等級最低的升，
 * 一招都沒有就回 points（呼叫端改送學識點）。
 */
export function usefulUltimateGrant(helps: (ultimateId: string) => boolean) {
    return (slots: readonly GeneralUltimateSlotConfig[], rebirthCount: number | undefined): UsefulUltimateGrant => {
        const base = grantNextExclusiveUltimate(slots, rebirthCount);
        if (base.kind !== 'level') return base;
        const useful = slots.filter((slot) => slot.isExclusive && !!slot.ultimateId && helps(slot.ultimateId));
        if (useful.length === 0) return { slots: [...slots], kind: 'points', ultimateId: null, level: 0 };
        const picked = grantNextExclusiveUltimate(useful, rebirthCount);
        return { ...picked, slots: slots.map((slot) => { const at = useful.indexOf(slot); return at < 0 ? slot : picked.slots[at]; }) };
    };
}

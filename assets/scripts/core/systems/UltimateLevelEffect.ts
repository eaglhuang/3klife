// @spec-source → 奧義系統.md §奧義傷害公式；結業送奧義規則（總PM 2026-12-22 裁定，PROG-2-12508）
/**
 * UltimateLevelEffect — 奧義升級對戰場有沒有實際作用（純邏輯，不依賴 cc）
 *
 * 升級只會提高 UltimateDamage.ultimateAttackOf 的攻擊基準，所以要同時滿足：
 *   1. 主屬性是武力或智力（其他屬性不走這條公式）；
 *   2. 招式是傷害招（控制、治療、增益等招不讀攻擊基準）。
 * 結業時若能升的招全都升了沒用，就改送學識點，不送一個看不出差別的等級。
 */
import type { GeneralUltimateSlotConfig } from '../models/GeneralUnit';
import { resolveBattleSkillProfile } from './BattleSkillProfiles';
import { grantNextExclusiveUltimate, type ExclusiveUltimateGrant } from './UltimateSlotUnlock';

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

/**
 * UltimateUsage — 奧義選單「本場已用」標記（E-9 每場每個奧義限用 1 次，PROG-2-1512）
 * 純函式、不依賴 cc，供選單與測試共用。
 */
import { canPerformAction, vitalityBandOf } from '../../core/systems/VitalityBattleGate';

/** 已用紀錄的 key：同一戰法可對應多個奧義，有 ultimateId 就用它區分（與戰場端 E-9 限用 key 一致） */
export function ultimateUsageKey(item: { skillId: string; ultimateId?: string | null }): string {
    return item.ultimateId ? item.ultimateId : item.skillId;
}

/** 依本場已施放的奧義 key（ultimateUsageKey）標記選單項目 */
export function markUsedUltimates<T extends { skillId: string; ultimateId?: string | null }>(skills: readonly T[], usedKeys: ReadonlySet<string>): Array<T & { used: boolean }> {
    return skills.map((skill) => ({ ...skill, used: usedKeys.has(ultimateUsageKey(skill)) }));
}

/**
 * 奧義還差多少 SP 才能發動（百分比，整數）；0 代表已滿可發動。
 * 判定與 GeneralUnit.canUseSkill() 同一條件（currentSp >= maxSp），上限無效時以 100 計。
 */
export function ultimateSpShortfallPct(sp: number, maxSp: number): number {
    const max = Number.isFinite(maxSp) && maxSp > 0 ? maxSp : 100;
    const cur = Number.isFinite(sp) ? Math.max(0, sp) : 0;
    if (cur >= max) return 0;
    return Math.max(1, Math.ceil(((max - cur) / max) * 100));
}

/**
 * 精力不夠發動奧義時回傳目前精力百分比（整數），可發動回 null。
 * 判定直接用戰場閘門 VitalityBattleGate（與實際施放同一條件），不在 UI 另寫門檻。
 */
export function ultimateVitalityBlockedPct(vitality: number, maxVitality: number): number | null {
    const band = vitalityBandOf(vitality, maxVitality);
    if (canPerformAction(band, 'ultimate-tactic')) return null;
    return maxVitality > 0 && Number.isFinite(vitality) ? Math.max(0, Math.floor((vitality / maxVitality) * 100)) : 0;
}

/**
 * 精力不足原因的設計字級：面板倍數 k 與視窗比例推得實際字高（812x375 時 k=2、s≈0.347，16×2×0.347≈11px）。
 * 原因獨立成行、寬度由列寬推算，長字串靠換行與縮字不溢出，不寫死實際像素。
 */
export const ULTIMATE_REASON_FONT_DESIGN = 16;

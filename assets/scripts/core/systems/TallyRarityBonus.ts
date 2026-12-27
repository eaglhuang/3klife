// @spec-source → docs/reports/tally-final-1228b.md（稀有度倍率與特長一；開關預設關）
/**
 * TallyRarityBonus — 玩家虎符的稀有度倍率、特長一、SSR／UR 出場費（純資料，不依賴 cc）
 * enabled=false 時所有行為與原本相同。倍率乘在攻、防、血上，疊在星級與灌注之後；敵軍原生虎符不吃。
 */
import { starStatMultiplier } from './TigerTallyStar';

export const TALLY_RARITY_BONUS = {
    enabled: false,
    multiplier: { R: 1.75, SR: 1.72, SSR: 2.4, UR: 2.4 } as Record<string, number>,
    /** 有戰鬥被動的 SSR */
    passiveSsrMultiplier: 1.38,
    cavalryCharge: { perCell: 0.25, maxCells: 4 },
    archerRangeBonus: 1,
    /** 步、盾、槍受到的物理傷害倍率 */
    meleePhysicalDamageTaken: 0.5,
};

/** 品質缺漏或不認得視為 R */
export function tallyRarityMultiplier(quality: string | undefined, hasPassive: boolean): number {
    if (!TALLY_RARITY_BONUS.enabled) return 1;
    if (quality === 'SSR' && hasPassive) return TALLY_RARITY_BONUS.passiveSsrMultiplier;
    return TALLY_RARITY_BONUS.multiplier[quality ?? 'R'] ?? TALLY_RARITY_BONUS.multiplier.R;
}

/** 戰力評分用的品質與星級乘數：開關關著時回傳呼叫端原本的值；打開時與戰場同一來源 */
export function ratingTallyMods(quality: string, star: number, qualityMod: number, starMod: number): number {
    return TALLY_RARITY_BONUS.enabled ? tallyRarityMultiplier(quality, false) * starStatMultiplier(star) : qualityMod * starMod;
}

// @spec-source → docs/reports/tally-final-1228b.md（稀有度倍率與特長一；開關預設關）
/**
 * TallyRarityBonus — 玩家虎符的稀有度倍率、特長一、SSR／UR 出場費（純資料，不依賴 cc）
 * enabled=false 時所有行為與原本相同。倍率乘在攻、防、血上，疊在星級與灌注之後；敵軍原生虎符不吃。
 */
import { starStatMultiplier } from './TigerTallyStar';

export const TALLY_RARITY_BONUS = {
    enabled: false,
    /** R 這一格是攻防倍率（另有下限與固定血量倍率，見下兩項） */
    multiplier: { R: 1.45, SR: 1.78, SSR: 2.4, UR: 2.4 } as Record<string, number>,
    /** R 的攻防總倍率（星級×灌注×稀有度）下限，讓 1★ 不輸普通兵 */
    rStatFloor: 1.89,
    /** R 的血量倍率固定：跟著下限反推的話，升級會讓血變少 */
    rHpMultiplier: 1.45,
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

/**
 * 部署時實際乘上去的攻防與血量倍率。starTotal＝已套上的星級×灌注。
 * R（含品質缺漏）：攻防總倍率＝max(starTotal×1.45, 下限)，血量固定；其他品質攻防與血同一個倍率。
 */
export function tallyRarityStats(quality: string | undefined, hasPassive: boolean, starTotal: number): { stat: number; hp: number } {
    if (!TALLY_RARITY_BONUS.enabled) return { stat: 1, hp: 1 };
    const k = tallyRarityMultiplier(quality, hasPassive);
    if (quality === 'SR' || quality === 'SSR' || quality === 'UR') return { stat: k, hp: k };
    return { stat: Math.max(k, TALLY_RARITY_BONUS.rStatFloor / starTotal), hp: TALLY_RARITY_BONUS.rHpMultiplier };
}

/** 戰力評分用的品質與星級乘數：開關關著時回傳呼叫端原本的值；打開時與戰場同一來源 */
export function ratingTallyMods(quality: string, star: number, qualityMod: number, starMod: number): number {
    if (!TALLY_RARITY_BONUS.enabled) return qualityMod * starMod;
    const starTotal = starStatMultiplier(star);
    return tallyRarityStats(quality, false, starTotal).stat * starTotal;
}

// @spec-source → docs/reports/tally-per-level-1228b.md（稀有度倍率與特長一；開關預設關）
/**
 * TallyRarityBonus — 玩家虎符的稀有度倍率、特長一、SSR／UR 出場費（純資料，不依賴 cc）
 * enabled=false 時所有行為與原本相同。倍率乘在攻、防、血上，疊在星級與灌注之後；敵軍原生虎符不吃。
 */
import { QUALITY_STAR_CAP, starStatMultiplier } from './TigerTallyStar';
import { TALLY_INFUSION_MAX_LEVEL, tallyInfusionStatMultiplier } from './TallyInfusionBonus';

export const TALLY_RARITY_BONUS = {
    enabled: false,
    /** 滿級（品質封頂星級、灌注滿）的攻防倍率；低段另由 statFloor 墊高。R 的血量倍率見 rHpMultiplier */
    multiplier: { R: 1.27, SR: 1.5, SSR: 1.75, UR: 1.75 } as Record<string, number>,
    /** 1★ 未灌注的攻防總倍率（星級×灌注×稀有度），往上線性升到滿級值，每升一級都變強 */
    statFloor: { R: 1.75, SR: 2.2, SSR: 2.25, SSRP: 1.9 } as Record<string, number>,
    /** R 的血量倍率固定 */
    rHpMultiplier: 1.27,
    /** 有戰鬥被動的 SSR */
    passiveSsrMultiplier: 1.15,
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
 * 攻防總倍率在「statFloor（1★ 未灌注）」與「倍率×滿級星級灌注」之間按 starTotal 線性內插，所以每升一星、每灌一層都變強。
 * 血量不隨星級：R（含品質缺漏）用 rHpMultiplier，其他用品質倍率。
 */
export function tallyRarityStats(quality: string | undefined, hasPassive: boolean, starTotal: number): { stat: number; hp: number } {
    if (!TALLY_RARITY_BONUS.enabled) return { stat: 1, hp: 1 };
    const k = tallyRarityMultiplier(quality, hasPassive);
    const q = quality === 'SR' ? 'SR' : quality === 'SSR' || quality === 'UR' ? 'SSR' : 'R';
    const base = starStatMultiplier(1);
    const cap = starStatMultiplier(QUALITY_STAR_CAP[q]) * tallyInfusionStatMultiplier(TALLY_INFUSION_MAX_LEVEL);
    const low = TALLY_RARITY_BONUS.statFloor[quality === 'SSR' && hasPassive ? 'SSRP' : q];
    const total = low + (starTotal - base) * (k * cap - low) / (cap - base);
    return { stat: total / starTotal, hp: q === 'R' ? TALLY_RARITY_BONUS.rHpMultiplier : k };
}

/** 戰力評分用的品質與星級乘數：開關關著時回傳呼叫端原本的值；打開時用同一個函式（但不分有無被動、不含灌注） */
export function ratingTallyMods(quality: string, star: number, qualityMod: number, starMod: number): number {
    if (!TALLY_RARITY_BONUS.enabled) return qualityMod * starMod;
    const starTotal = starStatMultiplier(star);
    return tallyRarityStats(quality, false, starTotal).stat * starTotal;
}

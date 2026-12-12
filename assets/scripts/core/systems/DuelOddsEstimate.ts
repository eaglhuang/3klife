/** 單挑勝算估計：供畫面顯示與自動代打接戰判斷，不參與勝負判定。雙方用同一套算法，互換後相加為 1。 */
export interface DuelOddsSide {
    hp: number;
    maxHp: number;
    attack: number;
    critChance: number;
    dodgeChance: number;
}

export interface DuelOddsRules {
    /** 敗逃血量比（一般戰鬥） */
    fleeRatio: number;
    /** 生命下限比（教學戰）；大於 0 時取代敗逃線 */
    floorRatio: number;
    critMultiplier: number;
}

const ODDS_EXPONENT = 4;
export const DUEL_ODDS_MIN = 0.05;
export const DUEL_ODDS_MAX = 0.95;

const finite = (v: number): number => (Number.isFinite(v) ? v : 0);
const ratio = (v: number, max: number): number => Math.min(max, Math.max(0, finite(v)));

/** 離落敗還差多少血；與 resolveAcceptedGeneralDuel 的 floorOf / fleeLineOf 同口徑 */
function marginOf(side: DuelOddsSide, rules: DuelOddsRules): number {
    const hp = Math.max(0, finite(side.hp));
    const maxHp = Math.max(0, finite(side.maxHp));
    const floor = ratio(rules.floorRatio, 0.9);
    if (floor > 0) return hp - Math.min(hp, Math.ceil(maxHp * floor));
    const flee = ratio(rules.fleeRatio, 0.9);
    const line = flee > 0 ? Math.max(0, Math.min(hp - 1, Math.ceil(maxHp * flee))) : 0;
    return Math.max(0, hp - line);
}

/** attacker 每次出手對 defender 的期望傷害 */
function expectedDamage(attacker: DuelOddsSide, defender: DuelOddsSide, rules: DuelOddsRules): number {
    const atk = Math.max(0, finite(attacker.attack));
    const normal = Math.max(1, Math.round(atk));
    const crit = Math.max(1, Math.floor(atk * rules.critMultiplier));
    const c = ratio(attacker.critChance, 1);
    const d = ratio(defender.dodgeChance, 0.99);
    return (1 - d) * (normal * (1 - c) + crit * c);
}

/**
 * 自動代打接受敵方叫陣的最低勝算（畫面上的整數百分比，暫定）。
 * 取 60 而非 50：估計不計先手，叫陣方先出手，畫面 50% 時防守方實際勝率只有約兩到三成，敗了還可能被擒而直接戰敗。
 */
export const DUEL_AUTO_ACCEPT_MIN_PERCENT = 60;

/** odds 為我方勝算 0~1；比較與畫面相同的四捨五入百分比，NaN 視為不接 */
export function shouldAutoAcceptDuel(odds: number): boolean {
    return Math.round(odds * 100) >= DUEL_AUTO_ACCEPT_MIN_PERCENT;
}

/** 回傳 side 的勝算 0~1 */
export function estimateDuelOdds(side: DuelOddsSide, foe: DuelOddsSide, rules: DuelOddsRules): number {
    const mine = marginOf(side, rules);
    const theirs = marginOf(foe, rules);
    // 開打前就已落敗（只會出現在血量下限或 0 血）
    if (mine <= 0 || theirs <= 0) {
        if (mine <= 0 && theirs <= 0) return 0.5;
        return mine <= 0 ? 0 : 1;
    }
    const myTurns = mine / expectedDamage(foe, side, rules);
    const foeTurns = theirs / expectedDamage(side, foe, rules);
    const odds = 1 / (1 + Math.pow(foeTurns / myTurns, ODDS_EXPONENT));
    return Math.min(DUEL_ODDS_MAX, Math.max(DUEL_ODDS_MIN, odds));
}

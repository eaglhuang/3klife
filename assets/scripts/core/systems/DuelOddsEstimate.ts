/**
 * 單挑勝算：供畫面顯示與自動代打判斷，不參與勝負判定。
 * 不是估計公式——照 resolveAcceptedGeneralDuel 的回合流程把每種閃避／暴擊的機率算完，分先後手
 * （挑戰方先出手）。那邊的回合、傷害取整或落敗條件一改，這裡要跟著改（tests/DuelOddsEstimate 有對照）。
 */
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
    maxRounds: number;
}

const finite = (v: number): number => (Number.isFinite(v) ? v : 0);
const ratio = (v: number, max: number): number => Math.min(max, Math.max(0, finite(v)));

/** 落敗線：血量掉到這個數（含）以下就輸；與 resolveAcceptedGeneralDuel 的 floorOf／fleeLineOf 同口徑 */
function lineOf(side: DuelOddsSide, rules: DuelOddsRules): number {
    const floor = ratio(rules.floorRatio, 0.9);
    if (floor > 0) return Math.min(side.hp, Math.ceil(side.maxHp * floor));
    const flee = ratio(rules.fleeRatio, 0.9);
    return flee > 0 ? Math.max(0, Math.min(side.hp - 1, Math.ceil(side.maxHp * flee))) : 0;
}

/** 一次出手的傷害分布 [傷害, 機率] */
function blows(attacker: DuelOddsSide, defender: DuelOddsSide, rules: DuelOddsRules): Array<[number, number]> {
    const atk = Math.max(0, finite(attacker.attack));
    const c = ratio(attacker.critChance, 1);
    const d = ratio(defender.dodgeChance, 1);
    const all: Array<[number, number]> = [
        [0, d],
        [Math.max(1, Math.round(atk)), (1 - d) * (1 - c)],
        [Math.max(1, Math.round(Math.floor(atk * rules.critMultiplier))), (1 - d) * c],
    ];
    return all.filter(([, p]) => p > 0);
}

/** 第 n 次出手剛好把對方打到落敗線的機率（索引 1～maxRounds）；索引 0 不用 */
function finishAt(attacker: DuelOddsSide, defender: DuelOddsSide, line: number, rules: DuelOddsRules): number[] {
    const hits = blows(attacker, defender, rules);
    const at = new Array<number>(rules.maxRounds + 1).fill(0);
    let live = new Map<number, number>([[defender.hp, 1]]);
    for (let n = 1; n <= rules.maxRounds && live.size > 0; n += 1) {
        const next = new Map<number, number>();
        for (const [hp, p] of live) {
            for (const [damage, q] of hits) {
                const left = hp - damage;
                if (left <= line) at[n] += p * q;
                else next.set(left, (next.get(left) ?? 0) + p * q);
            }
        }
        live = next;
    }
    return at;
}

/** side 打贏 foe 的機率（0~1）；sideFirst＝side 是挑戰方（先出手）。打滿回合仍沒分出勝負不算贏。 */
export function estimateDuelOdds(side: DuelOddsSide, foe: DuelOddsSide, rules: DuelOddsRules, sideFirst: boolean): number {
    const clean = (s: DuelOddsSide): DuelOddsSide => ({ ...s, hp: Math.max(0, Math.round(finite(s.hp))), maxHp: Math.max(0, finite(s.maxHp)) });
    const first = clean(sideFirst ? side : foe);
    const second = clean(sideFirst ? foe : side);
    const firstLine = lineOf(first, rules);
    const secondLine = lineOf(second, rules);
    const firstDown = first.hp <= firstLine;
    const secondDown = second.hp <= secondLine;
    if (firstDown || secondDown) {
        if (firstDown && secondDown) return 0; // 結算沒有人贏
        return (sideFirst ? secondDown : firstDown) ? 1 : 0;
    }
    const firstAt = finishAt(first, second, secondLine, rules);
    const secondAt = finishAt(second, first, firstLine, rules);
    let firstWins = 0;
    let secondWins = 0;
    let firstDone = 0;
    let secondDone = 0;
    for (let n = 1; n <= rules.maxRounds; n += 1) {
        firstWins += firstAt[n] * (1 - secondDone); // 對方前 n-1 次都沒打完
        firstDone += firstAt[n];
        secondWins += secondAt[n] * (1 - firstDone); // 對方前 n 次都沒打完
        secondDone += secondAt[n];
    }
    return sideFirst ? firstWins : secondWins;
}

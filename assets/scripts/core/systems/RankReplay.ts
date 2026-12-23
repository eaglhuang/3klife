/**
 * RankReplay — 全球排行的伺服器重演與計分（PROG-2-11676，doc_spec_1611 SRV-03 第 3.2 節）
 *
 * 客戶端與伺服器（server-cf PlayerAuthority）共用同一份：
 * - `rankRosterHash`：rank.begin 綁定的陣容雜湊
 * - `replayRankBattle`：用戰票種子跑極速決戰，回戰果、殺敵分數與戰果雜湊（與 11675 黃金檔同一套）
 * - `maxPlausibleKillScore`：依陣容算出的分數上限，超過就 E752
 *
 * 殺敵分數是暫定算法（Q-SRV-32 只先做戰鬥類）：勝＝敵方戰力、平手＝一半、敗＝0。
 * Unity 對照：像把 Physics.Simulate 包成純函式，Server 與 Client 用同一顆種子各跑一次比雜湊。
 */
import { battleOutcomeHash, sha256Hex, stableStringify, type BattleInputLog } from '../../shared/battle/BattleInputLog';
import { DeterministicRngSession } from '../../shared/foundation/DeterministicRng';
import { verifyBondMoraleInput } from './BondMoraleBonus';
import { quickResolveOutcome, sidePower, troopCounterMultiplier, type AutoResolveOutcome, type AutoResolveSide } from './AutoResolve';

/** 第一批只有殺敵榜（Q-SRV-32） */
export const RANK_BOARDS = Object.freeze(['kills'] as const);
export type RankBoard = typeof RANK_BOARDS[number];

/** 戰票有效期限 24 小時（Q-SRV-31） */
export const RANK_TICKET_TTL_MS = 24 * 60 * 60 * 1000;

/** 敵我浮動上限（AutoResolve.resolveByPower：0.85～1.15） */
const POWER_SWING_MAX = 1.15;

export interface RankRoster {
    readonly player: AutoResolveSide;
    readonly enemy: AutoResolveSide;
}

export interface RankReplayResult {
    readonly result: AutoResolveOutcome['result'];
    readonly score: number;
    readonly outcomeHash: string;
    /** 伺服器重算的感情加成（0～2）；log 沒有 bondMorale 就是 0。不進 outcomeHash（極速決戰目前不吃士氣） */
    readonly bondMoraleBonus: number;
    /** 警示碼；只警示、不判輸、不失敗。'bond_morale_mismatch'（有資料但不符）或 'bond_morale_unverified'（伺服器沒資料可核對） */
    readonly warnings: readonly string[];
}

/** 伺服器提供的配對好感查詢（必須來自伺服器自己的存檔／好感資料，不可用客戶端送來的值） */
export type BondPairValueFn = (a: string, b: string) => number;
export const BOND_MORALE_MISMATCH_WARNING = 'bond_morale_mismatch';
/** 伺服器沒有該玩家的好感資料（從沒同步或舊檔）：無從核對，不算作假；仍用重算值（無資料＝0） */
export const BOND_MORALE_UNVERIFIED_WARNING = 'bond_morale_unverified';

export type RankRosterCheck = { ok: true } | { ok: false; reason: string };

const STAT_MAX = 999;
const HP_MAX = 10_000_000;
const TROOPS_MAX = 40;

function finiteIn(n: unknown, max: number): boolean {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
}

function checkSide(side: unknown): string | null {
    if (!side || typeof side !== 'object') return 'side';
    const s = side as Record<string, unknown>;
    if (!finiteIn(s.fortressHp, HP_MAX)) return 'fortressHp';
    if (s.reserveTroops !== undefined && !finiteIn(s.reserveTroops, HP_MAX)) return 'reserveTroops';
    if (s.general !== null) {
        const g = s.general as Record<string, unknown> | undefined;
        if (!g || typeof g !== 'object') return 'general';
        for (const k of ['str', 'int', 'lea']) if (!finiteIn(g[k], STAT_MAX)) return `general.${k}`;
        if (g.cha !== undefined && !finiteIn(g.cha, STAT_MAX)) return 'general.cha';
        if (!finiteIn(g.currentHp, HP_MAX) || !finiteIn(g.maxHp, HP_MAX)) return 'general.hp';
        if (g.name !== undefined && (typeof g.name !== 'string' || g.name.length > 32)) return 'general.name';
    }
    if (!Array.isArray(s.troops) || s.troops.length > TROOPS_MAX) return 'troops';
    for (const t of s.troops as unknown[]) {
        const tr = t as Record<string, unknown> | null;
        if (!tr || typeof tr !== 'object' || !finiteIn(tr.currentHp, HP_MAX) || !finiteIn(tr.attack, HP_MAX)) return 'troop';
        if (tr.type !== undefined && (typeof tr.type !== 'string' || tr.type.length > 24)) return 'troop.type';
    }
    return null;
}

export function validateRankRoster(roster: unknown): RankRosterCheck {
    if (!roster || typeof roster !== 'object') return { ok: false, reason: 'not-object' };
    const r = roster as Record<string, unknown>;
    for (const k of ['player', 'enemy']) {
        const bad = checkSide(r[k]);
        if (bad) return { ok: false, reason: `${k}.${bad}` };
    }
    return { ok: true };
}

export function rankRosterHash(roster: RankRoster): string {
    return sha256Hex(`rr1:${stableStringify(roster)}`);
}

export function rankKillScore(outcome: AutoResolveOutcome): number {
    if (outcome.result === 'player-win') return outcome.enemyPower;
    if (outcome.result === 'draw') return Math.floor(outcome.enemyPower / 2);
    return 0;
}

/** 依陣容算出的殺敵分數上限：敵方基礎戰力（含兵種剋制）乘浮動上限 */
export function maxPlausibleKillScore(roster: RankRoster): number {
    const base = sidePower(roster.enemy) * troopCounterMultiplier(roster.enemy.troops, roster.player.troops);
    return Math.round(base * POWER_SWING_MAX);
}

/** 用戰票種子重演；戰果雜湊與 tests/fixtures/battle-replay-golden 同算法 */
export function replayRankBattle(log: BattleInputLog, roster: RankRoster, serverPairValue: BondPairValueFn = () => 0, serverHasBondData = true): RankReplayResult {
    const warnings: string[] = [];
    let bondMoraleBonus = 0;
    if (log.bondMorale) {
        const verified = verifyBondMoraleInput(log.bondMorale, serverPairValue);
        bondMoraleBonus = verified.bonus; // 以重算值為準
        if (!verified.claimedMatches) warnings.push(serverHasBondData ? BOND_MORALE_MISMATCH_WARNING : BOND_MORALE_UNVERIFIED_WARNING);
    }
    const rng = new DeterministicRngSession(log.seed);
    const random = () => rng.nextUint32('battle') / 4294967296;
    const outcome = quickResolveOutcome(roster.player, roster.enemy, random);
    return { result: outcome.result, score: rankKillScore(outcome), outcomeHash: battleOutcomeHash(log, outcome), bondMoraleBonus, warnings };
}

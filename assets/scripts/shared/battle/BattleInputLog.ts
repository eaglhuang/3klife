// @spec-source → 戰鬥決定性重演與雙排行榜規格書.md (doc_spec_1611) §2.2 戰鬥輸入紀錄、§2.3 一致性驗收（PROG-2-11675）
/**
 * BattleInputLog — 一場戰鬥的完整輸入：種子、配表版本、規則版本與玩家每一步操作（以戰鬥內 tick 計，不用實際時間）。
 * 客戶端與伺服器用同一份輸入、同一個種子重演，戰果雜湊必須逐位元相同。純函式，不 import cc，伺服器可直接用。
 *
 * Unity 對照：像錄下 Input System 的事件序列（replay file），重播時餵同樣的事件與 Random.InitState 種子。
 */
import { isValidSeedHex } from '../foundation/DeterministicRng';
import { sha256, toHex, utf8Encode } from '../foundation/Sha256';

export const BATTLE_INPUT_LOG_VERSION = 1;

/** 封閉的動作列舉；新增動作要升 BATTLE_INPUT_LOG_VERSION */
export const BATTLE_INPUT_ACTIONS = ['deploy', 'skill', 'tactic', 'retreat', 'auto', 'speed'] as const;
export type BattleInputAction = typeof BATTLE_INPUT_ACTIONS[number];

export interface BattleInputStep {
    /** 戰鬥內 tick（整數，不倒退） */
    tick: number;
    side: 'player' | 'enemy';
    action: BattleInputAction;
    lane?: number;
    unitId?: string;
    skillId?: string;
    targetId?: string;
}

export interface BattleInputLog {
    v: number;
    battleId: string;
    /** 64 字元小寫 hex，戰場種子亂數源的根種子 */
    seed: string;
    configVer: string;
    ruleVer: number;
    steps: BattleInputStep[];
    /** 感情加成紀錄（kind／roster／bonus）：伺服器只信 kind 與 roster，自行重算 bonus；沒有就是無加成 */
    bondMorale?: { kind: string | null; roster: string[]; bonus: number };
}

export type BattleInputLogCheck = { ok: true } | { ok: false; reason: string };

export function validateBattleInputLog(log: Readonly<BattleInputLog>): BattleInputLogCheck {
    if (!log || typeof log !== 'object') return { ok: false, reason: 'not-object' };
    if (log.v !== BATTLE_INPUT_LOG_VERSION) return { ok: false, reason: 'version' };
    if (typeof log.battleId !== 'string' || log.battleId.length === 0) return { ok: false, reason: 'battleId' };
    if (!isValidSeedHex(log.seed)) return { ok: false, reason: 'seed' };
    if (typeof log.configVer !== 'string' || !Number.isInteger(log.ruleVer)) return { ok: false, reason: 'version-fields' };
    if (!Array.isArray(log.steps)) return { ok: false, reason: 'steps' };
    let last = 0;
    for (const s of log.steps) {
        if (!s || !Number.isInteger(s.tick) || s.tick < last) return { ok: false, reason: 'tick' };
        if (s.side !== 'player' && s.side !== 'enemy') return { ok: false, reason: 'side' };
        if (!(BATTLE_INPUT_ACTIONS as readonly string[]).includes(s.action)) return { ok: false, reason: 'action' };
        if (s.lane !== undefined && !Number.isInteger(s.lane)) return { ok: false, reason: 'lane' };
        last = s.tick;
    }
    const bm = log.bondMorale;
    if (bm !== undefined) {
        if (!bm || typeof bm !== 'object' || !Array.isArray(bm.roster) || bm.roster.length > 3 || bm.roster.some((id) => typeof id !== 'string')
            || !(bm.kind === null || typeof bm.kind === 'string') || !Number.isInteger(bm.bonus)) return { ok: false, reason: 'bondMorale' };
    }
    return { ok: true };
}

/** 穩定序列化：物件鍵排序、略過 undefined；數字必須是有限值 */
export function stableStringify(value: unknown): string {
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new Error('stableStringify: 非有限數字不可進雜湊');
        return JSON.stringify(value);
    }
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/** UTF-8 文字的 SHA-256（小寫十六進位） */
export function sha256Hex(text: string): string {
    return toHex(sha256(utf8Encode(text)));
}

const hashOf = sha256Hex;

/** 輸入雜湊（排行提交時用來對應伺服器重演的那一份輸入） */
export function battleInputLogHash(log: Readonly<BattleInputLog>): string {
    return hashOf(`bil1:${stableStringify(log)}`);
}

/** 戰果雜湊：輸入雜湊＋戰果；客戶端送 localResultHash，伺服器重演後比對（不一致 E750） */
export function battleOutcomeHash(log: Readonly<BattleInputLog>, outcome: unknown): string {
    return hashOf(`bor1:${battleInputLogHash(log)}:${stableStringify(outcome)}`);
}

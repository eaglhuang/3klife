// @spec-source → 學府培育機制拆解_賽馬娘對照.md §2「傳承提示：傳承師遺留」（PROG-2-12219）
/**
 * AcademyLegacyHint — 傳承提示：父母已學的戰法，轉成孩子入學時的起手提示（純邏輯，不依賴 cc）。
 *
 * - 奧義不傳（奧義只走事件／傳承師）；重複 id 只算一次。
 * - 同一組輸入（父母戰法＋種子）結果固定，不用 Math.random。
 * - 最多 maxLegacyHints 個，起手提示級數 startHintCount（讀 academy-legacy-hint.json）。
 */
import legacyHintJson from '../../../../resources/data/academy-legacy-hint.json';
import { ACADEMY_TACTIC_TIER_TABLE } from './AcademyGraduationPurchase';

export interface AcademyLegacyHintConfig {
    schemaVersion: number;
    maxLegacyHints: number;
    startHintCount: number;
}

export const ACADEMY_LEGACY_HINT_CONFIG = legacyHintJson as unknown as AcademyLegacyHintConfig;

/** 小型字串雜湊（FNV-1a），只用來排序挑選，結果固定。 */
function fnv(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/**
 * 從父母已學戰法挑出傳承提示的戰法 id。
 * parentTactics 可含多位父母的戰法，重複只算一次；seed 通常用孩子 id 或入學種子。
 */
export function legacyHintTacticIds(
    parentTactics: readonly string[],
    seed: string,
    options: { secretIds?: readonly string[]; max?: number } = {},
): string[] {
    const cap = Math.max(0, Math.floor(options.max ?? ACADEMY_LEGACY_HINT_CONFIG.maxLegacyHints));
    if (cap === 0) return [];
    const secret = new Set<string>([...ACADEMY_TACTIC_TIER_TABLE.secretTacticIds, ...(options.secretIds ?? [])]);
    const pool: string[] = [];
    const seen = new Set<string>();
    for (const id of parentTactics) {
        if (typeof id !== 'string' || id.trim().length === 0 || seen.has(id) || secret.has(id)) continue;
        seen.add(id);
        pool.push(id);
    }
    return pool
        .map((id) => ({ id, key: fnv(`${seed}|${id}`) }))
        .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1))
        .slice(0, cap)
        .map((e) => e.id);
}

/** 傳承提示的起手提示次數表：{ tacticId: startHintCount }。 */
export function legacyHintCounts(ids: readonly string[]): Record<string, number> {
    const n = Math.max(1, Math.floor(ACADEMY_LEGACY_HINT_CONFIG.startHintCount));
    const out: Record<string, number> = {};
    for (const id of ids) out[id] = n;
    return out;
}

// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3.2「機會與點數並重」；12/15 總 PM 裁決（期中達標 1 個、不達標不給、結業 2 個、本屆戰法、上限 3、預設開）
/**
 * AcademyMidtermHint — 期中考達標與結業時給的技能提示（純邏輯，不依賴 cc）。
 *
 * - 來源：本屆已學的戰法（learnedTactics），排除奧義（奧義只走事件／傳承師）。
 * - 同一戰法的提示級數疊加，封頂 maxHintLevel。
 * - 挑選用注入的 pick(n) 回傳 0..n-1，同一組輸入結果固定，不用 Math.random。
 * - 開關與數量讀 academy-midterm-hint.json；enabled 為 false 時一律不給。
 */
import midtermHintJson from '../../../../resources/data/academy-midterm-hint.json';

export interface AcademyMidtermHintConfig {
    schemaVersion: number;
    enabled: boolean;
    midtermMetHints: number;
    graduationHints: number;
    maxHintLevel: number;
}

export const ACADEMY_MIDTERM_HINT_CONFIG = midtermHintJson as unknown as AcademyMidtermHintConfig;

/**
 * 從本屆已學戰法挑出一個要加提示的戰法 id；沒有可挑（全是奧義、或全部已達封頂）回 null。
 * 偏好：提示級數較低的先挑，讓提示分散到不同戰法；同級時依 pick 決定。
 */
export function pickLearnedHintOffer(
    learnedTactics: readonly string[],
    hintCounts: Readonly<Record<string, number>>,
    secretIds: readonly string[],
    pick: (n: number) => number,
    maxHintLevel: number = ACADEMY_MIDTERM_HINT_CONFIG.maxHintLevel,
): string | null {
    const secret = new Set(secretIds);
    const seen = new Set<string>();
    const pool: string[] = [];
    for (const id of learnedTactics) {
        if (typeof id !== 'string' || id.trim().length === 0 || seen.has(id) || secret.has(id)) continue;
        seen.add(id);
        const level = Math.max(0, Math.floor(hintCounts[id] ?? 0));
        if (level < maxHintLevel) pool.push(id);
    }
    if (pool.length === 0) return null;
    const lowest = Math.min(...pool.map((id) => Math.max(0, Math.floor(hintCounts[id] ?? 0))));
    const best = pool.filter((id) => Math.max(0, Math.floor(hintCounts[id] ?? 0)) === lowest);
    const index = Math.min(best.length - 1, Math.max(0, Math.floor(pick(best.length))));
    return best[index];
}

/** 加一級提示（封頂 maxHintLevel），回傳新物件，不改傳入的 counts。 */
export function addHintLevel(
    hintCounts: Readonly<Record<string, number>>,
    tacticId: string,
    maxHintLevel: number = ACADEMY_MIDTERM_HINT_CONFIG.maxHintLevel,
): Record<string, number> {
    const next = { ...hintCounts };
    next[tacticId] = Math.min(maxHintLevel, Math.max(0, Math.floor(next[tacticId] ?? 0)) + 1);
    return next;
}

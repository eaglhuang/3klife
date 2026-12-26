/**
 * AcademyHintSource — 學府支援卡的「技能提示」來源（純函式庫，不 import cc）。
 *
 * 規格：學府培育機制拆解_賽馬娘對照 §3（期末加點）與 §4 P0「事件技能（機會）＋點數並重」。
 * 支援卡每張帶兩個學府戰法 id（hintTactics），是玩家取得技能提示的來源之一；
 * 同一技能每多一級提示，學費再打折（§1.2 版本 C：Lv1–5）。
 *
 * 本檔只做三件事：從卡取候選、合併多卡候選、依提示次數算級數與抽一個可給的提示。
 * 不讀存檔、不做扣點；抽選用注入的 rng，保證可重現（不用 Math.random）。
 */

/** 提示級數範圍（§1.2 版本 C：Lv1–5） */
import { knowsTactic } from '../InspiredTacticMap';
export const HINT_LEVEL_NONE = 0;
export const HINT_LEVEL_MIN = 1;
export const HINT_LEVEL_MAX = 5;

/** 只需要 hintTactics 欄位的最小結構，SupportCardV1 可直接傳入 */
export interface HintTacticsCardLike {
    readonly hintTactics?: readonly unknown[] | null;
}

/** 回傳 [0,1) 的亂數函式，由呼叫端注入 */
export type HintRng = () => number;

function isUsableTacticId(v: unknown): v is string {
    return typeof v === 'string' && v.trim().length > 0;
}

/** 一張卡的提示戰法 id（去掉空值，保持原順序）；卡缺欄位或為空時回空陣列 */
export function hintCandidatesFromCard(card: HintTacticsCardLike | null | undefined): string[] {
    const list = card?.hintTactics;
    if (!Array.isArray(list)) return [];
    return list.filter(isUsableTacticId);
}

/** 多卡合併：同一 id 只出現一次，保留第一次出現的順序 */
export function hintCandidatesFromCards(cards: readonly (HintTacticsCardLike | null | undefined)[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const card of cards) {
        for (const id of hintCandidatesFromCard(card)) {
            if (seen.has(id)) continue;
            seen.add(id);
            out.push(id);
        }
    }
    return out;
}

/**
 * 某戰法目前的提示級數。hintCountMap 為 {tacticId: 已提示次數}。
 * PM 裁定 12/07（暫定，傳承專家代裁）：未提示（缺值、0、負數、非有限數）回 HINT_LEVEL_NONE（0）＝不給折扣；
 * 提示 1 次起為 Lv1；超過 5 clamp 到 5。
 */
export function hintLevelFor(hintCountMap: Readonly<Record<string, number>>, tacticId: string): number {
    const has = Object.prototype.hasOwnProperty.call(hintCountMap, tacticId);
    const raw = has ? hintCountMap[tacticId] : undefined;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return HINT_LEVEL_NONE;
    const n = Math.floor(raw);
    if (n < HINT_LEVEL_MIN) return HINT_LEVEL_NONE;
    return Math.min(HINT_LEVEL_MAX, n);
}

/**
 * 從尚未學會的候選中用 rng 選一個提示。沒有可選時回 null。
 * 候選先去重（保留順序），再以 floor(rng() * 數量) 取索引；索引夾在合法範圍內。
 */
export function pickHintOffer(
    candidates: readonly string[],
    learnedSet: ReadonlySet<string>,
    rng: HintRng,
): string | null {
    const pool: string[] = [];
    const seen = new Set<string>();
    for (const id of candidates) {
        if (!isUsableTacticId(id) || seen.has(id) || knowsTactic(learnedSet, id)) continue;
        seen.add(id);
        pool.push(id);
    }
    if (pool.length === 0) return null;
    const r = rng();
    const frac = Number.isFinite(r) ? r : 0;
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(frac * pool.length)));
    return pool[idx];
}

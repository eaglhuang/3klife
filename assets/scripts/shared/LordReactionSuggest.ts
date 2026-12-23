/**
 * LordReactionSuggest — 主公與武將互動後，武將「反應」代號的唯讀查詢（純函式，不寫任何狀態、不碰 cc）。
 *
 * 輸入：武將 id、最近互動（LordDeedsStore.recent 的回傳，最新在前）、個性（可省略）、當前季（可省略）。
 * 輸出：反應代號 `ACT_<動作>/OUT_<結果>/P_<個性>`（規格 hero-interaction-reaction-rules.json 的一格），或 null。
 *
 * 規則（見 反應規則對照-1223.md 第 4 節）：
 *   - 只用紀錄上有的事；資料不足、認不得、個性缺 → null（不猜、不預設 P_CALM）。
 *   - 只看最近一筆；不累加、不合併多筆。
 *   - 紀錄動作 → 規格動作；紀錄結果 → 規格結果（對照見 OUTCOME_OF）。結果缺或 r → null。
 *   - 被略過（passedOver）不看結果碼：距上次 passedOver 的季數，1 → OUT_SHORT，≥2 → OUT_LONG；沒有上一筆 → null。
 *   - 有 nowSeason 時，超過 durationSeasons（含 0）即 null；沒給 nowSeason 則不做時效判斷。
 *   - 不讀喜愛度、停留推算值，不回任何付費或禮包觸發；送禮、聽話拒絕、卸除、抓放、出巡突發、學府授課、欠薪 → null。
 *   - 不展開 Set／Map（用 Array.from）。輸入陣列與物件不被修改。
 */
import type { LordDeedRecord } from './LordDeedsCodec';

/** 規格個性代號 */
export const REACTION_PERSONAS: readonly string[] = Object.freeze(['P_BOLD', 'P_CALM', 'P_WITTY', 'P_PROUD']);

/** 紀錄動作代號 → 規格動作代號（未列者不回應） */
const ACTION_OF: Readonly<Record<string, string>> = Object.freeze({
    battle: 'ACT_BATTLE',
    duel: 'ACT_DUEL',
    task: 'ACT_QUEST',
    promoted: 'ACT_PROMOTE',
    passedOver: 'ACT_IGNORE',
    praised: 'ACT_PRAISE',
    equip: 'ACT_EQUIP',
    payroll: 'ACT_PAY',
    practice: 'ACT_SKILL_TRAIN',
    work: 'ACT_PARTTIME',
    outing: 'ACT_PATROL',
    academy: 'ACT_ACADEMY',
    comfort: 'ACT_COMFORT',
});

/** 紀錄（動作名稱, 結果名稱）→ 規格結果；未列者不回應（passedOver 另算） */
const OUTCOME_OF: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
    battle: Object.freeze({ success: 'OUT_WIN', fail: 'OUT_LOSE' }),
    duel: Object.freeze({ success: 'OUT_WIN', fail: 'OUT_LOSE', even: 'OUT_DRAW' }),
    task: Object.freeze({ success: 'OUT_OK', fail: 'OUT_FAIL' }),
    promoted: Object.freeze({ success: 'OUT_OK' }),
    praised: Object.freeze({ success: 'OUT_OK' }),
    equip: Object.freeze({ success: 'OUT_UPGRADE' }),
    payroll: Object.freeze({ success: 'OUT_FULL' }),
    practice: Object.freeze({ success: 'OUT_LEVELUP', even: 'OUT_NORMAL' }),
    work: Object.freeze({ success: 'OUT_GREAT', even: 'OUT_NORMAL', fail: 'OUT_FAIL' }),
    outing: Object.freeze({ success: 'OUT_OK' }),
    academy: Object.freeze({ success: 'OUT_GRAD_HIGH' }),
    comfort: Object.freeze({ success: 'OUT_CALMED', fail: 'OUT_OVERDONE' }),
});

/** 被略過的結果（依距上次 passedOver 的季數） */
const IGNORE_SHORT = 'OUT_SHORT';
const IGNORE_LONG = 'OUT_LONG';

/** 持續季數（規格 durationSeasons），以「動作|結果」為鍵、個性為子鍵 */
const DURATION: Readonly<Record<string, Readonly<Record<string, number>>>> = Object.freeze({
    'ACT_BATTLE|OUT_WIN': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_BATTLE|OUT_LOSE': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_DUEL|OUT_WIN': Object.freeze({ P_BOLD: 2, P_CALM: 1, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_DUEL|OUT_LOSE': Object.freeze({ P_BOLD: 2, P_CALM: 1, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_DUEL|OUT_DRAW': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_QUEST|OUT_OK': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_QUEST|OUT_FAIL': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_PROMOTE|OUT_OK': Object.freeze({ P_BOLD: 3, P_CALM: 3, P_WITTY: 2, P_PROUD: 3 }),
    'ACT_IGNORE|OUT_SHORT': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_IGNORE|OUT_LONG': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 2, P_PROUD: 3 }),
    'ACT_PRAISE|OUT_OK': Object.freeze({ P_BOLD: 1, P_CALM: 2, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_EQUIP|OUT_UPGRADE': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_PAY|OUT_FULL': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_SKILL_TRAIN|OUT_NORMAL': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_SKILL_TRAIN|OUT_LEVELUP': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 2, P_PROUD: 2 }),
    'ACT_PARTTIME|OUT_GREAT': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_PARTTIME|OUT_NORMAL': Object.freeze({ P_BOLD: 0, P_CALM: 0, P_WITTY: 0, P_PROUD: 0 }),
    'ACT_PARTTIME|OUT_FAIL': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_PATROL|OUT_OK': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 1 }),
    'ACT_ACADEMY|OUT_GRAD_HIGH': Object.freeze({ P_BOLD: 2, P_CALM: 2, P_WITTY: 2, P_PROUD: 2 }),
    'ACT_COMFORT|OUT_CALMED': Object.freeze({ P_BOLD: 1, P_CALM: 1, P_WITTY: 1, P_PROUD: 2 }),
    'ACT_COMFORT|OUT_OVERDONE': Object.freeze({ P_BOLD: 0, P_CALM: 0, P_WITTY: 0, P_PROUD: 1 }),
});

/** 查表只認自有鍵（避免 constructor 之類的原型鍵） */
function own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
    return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/** 規格反應代號：動作/結果/個性 */
function reactionCode(action: string, outcome: string, persona: string): string {
    return `${action}/${outcome}/${persona}`;
}

/** 距上次 passedOver 的季數對應的被略過結果；沒有上一筆或不合規則 → null */
function ignoreOutcome(recent: readonly LordDeedRecord[]): string | null {
    let prev: LordDeedRecord | null = null;
    for (let i = 1; i < recent.length; i++) {
        if (recent[i].kind === 'passedOver') {
            prev = recent[i];
            break;
        }
    }
    if (!prev) return null;
    const gap = recent[0].season - prev.season;
    if (gap === 1) return IGNORE_SHORT;
    if (gap >= 2) return IGNORE_LONG;
    return null;
}

/**
 * 查反應代號。回傳規格代號（如 `ACT_BATTLE/OUT_WIN/P_BOLD`）或 null。
 * @param generalId 武將 id（空字串或保留鍵 → null）
 * @param recent 最近互動，最新在前；只看第一筆
 * @param persona 規格個性代號（P_BOLD…）；缺或不認得 → null
 * @param nowSeason 當前季；有給才做 durationSeasons 時效判斷
 */
export function suggestLordReaction(
    generalId: string,
    recent: readonly LordDeedRecord[],
    persona?: string,
    nowSeason?: number,
): string | null {
    if (typeof generalId !== 'string' || generalId === '' || generalId.includes('~kept')) return null;
    if (persona === undefined || !REACTION_PERSONAS.includes(persona)) return null;
    if (!Array.isArray(recent) || recent.length === 0) return null;
    const top = recent[0];
    if (!top || !Number.isInteger(top.season)) return null;

    let action: string | undefined;
    let outcome: string | null | undefined;
    if (top.kind === 'passedOver') {
        action = own(ACTION_OF, 'passedOver');
        outcome = ignoreOutcome(recent);
    } else {
        action = own(ACTION_OF, top.kind);
        const table = own(OUTCOME_OF, top.kind);
        outcome = table ? own(table, top.result) : undefined;
    }
    if (!action || !outcome) return null;

    const row = own(DURATION, `${action}|${outcome}`);
    const dur = row ? own(row, persona) : undefined;
    if (dur === undefined) return null;
    if (nowSeason !== undefined && nowSeason - top.season >= dur) return null;
    return reactionCode(action, outcome, persona);
}

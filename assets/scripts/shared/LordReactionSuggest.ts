/**
 * LordReactionSuggest — 主公與武將互動後，武將「反應」代號的唯讀查詢（純函式，不寫任何狀態、不碰 cc）。
 *
 * 輸入：武將 id、最近互動（LordDeedsStore.recent 的回傳，最新在前）、個性（可省略）、當前季（可省略）、
 *       閒置計時輸入（可省略；nowSec 為當前牆上秒，enlistSec 為入伍的牆上秒）。
 * 輸出：{ code, reason } 或 null。code 為規格反應代號 `ACT_<動作>/OUT_<結果>/P_<個性>`；
 *       reason 為原因代號（見 REACTION_REASON），用來區分「剛被略過」與「閒置被略過」。
 *
 * 規則（見 反應規則對照-1223.md 第 4 節，本檔為其後續修正）：
 *   - 只用紀錄上有的事；資料不足、認不得、個性缺 → null（不猜、不預設 P_CALM）。
 *   - 只看最近一筆；不累加、不合併多筆。
 *   - 紀錄動作 → 規格動作；紀錄結果 → 規格結果（對照見 OUTCOME_OF）。結果缺或 r → null。
 *   - 有 nowSeason 時，超過 durationSeasons（含 0）即 null；沒給 nowSeason 則不做時效判斷。
 *   - 「剛被略過」（REASON PASSED_OVER_NOW）：最近一筆是 passedOver（玩家剛選了別人），當場回 ACT_IGNORE/OUT_SHORT。
 *     與閒置分開計，不看上一筆 passedOver。
 *   - 「閒置被略過」（IDLE_*）：天數從上次被派用（battle、task、order 任一紀錄，取最新）起算；
 *     沒派過則從入伍起算（入伍時間不在紀錄內，由 idle.enlistSec 傳入）。兩者都沒有 → null。
 *     天數 ≥ IGNORE_LONG_DAYS → OUT_LONG；≥ IGNORE_SHORT_DAYS → OUT_SHORT；否則 null。
 *     閒置不查 durationSeasons（它是狀態，不是事件）。
 *   - 最近一筆的紀錄反應過期（或無對應）時，才改看閒置。
 *   - 不讀喜愛度、停留推算值，不回任何付費或禮包觸發；送禮、聽話拒絕、卸除、抓放、出巡突發、學府授課、欠薪 → null。
 *   - 不展開 Set／Map（用 Array.from）。輸入陣列與物件不被修改。
 *
 * 未支援（反應規則對照 第 1 節「對不上」11 列）：紀錄缺資料或沒有對應動作代號，不回應，也不加新動作代號。
 *   - 12、13 ACT_SCOLD（輕責／重責）：紀錄無輕重欄；scolded 未被記錄。
 *   - 14、15、16 ACT_GIFT（投其所好／尋常／不合所好）：需武將喜好清單與禮物 id；送禮不回應（付費風險）。
 *   - 18 OUT_REMOVE（卸除裝備）：與裝上同 equip 代號，無結果碼可分。
 *   - 20 ACT_UNPAID（欠薪延發）：codec 沒有欠薪動作代號；payroll 只有 y/n/r/e。
 *   - 27 OUT_INCIDENT（出巡突發變故）：需事件 id。
 *   - 28 OUT_CLASS（學府授課／聽講）：academy 只有結業結果。
 *   - 30、31 ACT_DRAG_DROP（置於所好／所惡之處）：需地點與地點喜好；紀錄無地點欄。
 *   本次沒有任何一列能用現有動作代號合併，全部列為未支援。
 */
import type { LordDeedRecord } from './LordDeedsCodec';

/** 規格個性代號 */
export const REACTION_PERSONAS: readonly string[] = Object.freeze(['P_BOLD', 'P_CALM', 'P_WITTY', 'P_PROUD']);

/** 原因代號（回傳結構的 reason 欄） */
export const REACTION_REASON = Object.freeze({
    /** 反應來自最近一筆紀錄 */
    RECORD: 'RECORD',
    /** 玩家剛選了別人，當場被略過 */
    PASSED_OVER_NOW: 'PASSED_OVER_NOW',
    /** 閒置被略過：天數從上次被派用起算 */
    IDLE_SINCE_DISPATCH: 'IDLE_SINCE_DISPATCH',
    /** 閒置被略過：從未被派用，天數從入伍起算 */
    IDLE_SINCE_ENLIST: 'IDLE_SINCE_ENLIST',
} as const);
export type LordReactionReason = typeof REACTION_REASON[keyof typeof REACTION_REASON];

export interface LordReactionResult {
    /** 規格反應代號，如 ACT_BATTLE/OUT_WIN/P_BOLD */
    code: string;
    /** 原因代號 */
    reason: LordReactionReason;
}

/** 閒置計時輸入（選填）。nowSec、enlistSec 皆為牆上秒（與 LordDeedRecord.minute × 60 同單位） */
export interface LordIdleInput {
    nowSec: number;
    /** 入伍時間（牆上秒）；沒派過用它起算，沒傳則沒派過時不回應 */
    enlistSec?: number;
}

/** 閒置天數門檻（暫定，待數值定案） */
export const IGNORE_SHORT_DAYS = 3;
export const IGNORE_LONG_DAYS = 7;
const DAY_SEC = 86400;

/** 算作「被派用」的紀錄動作 */
const DISPATCH_KINDS: readonly string[] = Object.freeze(['battle', 'task', 'order']);

const IGNORE_ACTION = 'ACT_IGNORE';
const IGNORE_OUT_SHORT = 'OUT_SHORT';
const IGNORE_OUT_LONG = 'OUT_LONG';

/** 紀錄動作代號 → 規格動作代號（未列者不回應） */
const ACTION_OF: Readonly<Record<string, string>> = Object.freeze({
    battle: 'ACT_BATTLE',
    duel: 'ACT_DUEL',
    task: 'ACT_QUEST',
    promoted: 'ACT_PROMOTE',
    praised: 'ACT_PRAISE',
    equip: 'ACT_EQUIP',
    payroll: 'ACT_PAY',
    practice: 'ACT_SKILL_TRAIN',
    work: 'ACT_PARTTIME',
    outing: 'ACT_PATROL',
    academy: 'ACT_ACADEMY',
    comfort: 'ACT_COMFORT',
});

/** 紀錄（動作名稱, 結果名稱）→ 規格結果；未列者不回應 */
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

/** 持續季數（規格 durationSeasons），以「動作|結果」為鍵、個性為子鍵。閒置（ACT_IGNORE|OUT_SHORT/LONG 狀態）不在此查 */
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

/** 紀錄的反應（非 passedOver）；無對應、結果缺或過期 → null */
function recordReaction(top: LordDeedRecord, persona: string, nowSeason: number | undefined): string | null {
    const action = own(ACTION_OF, top.kind);
    const table = own(OUTCOME_OF, top.kind);
    const outcome = table ? own(table, top.result) : undefined;
    if (!action || !outcome) return null;
    const row = own(DURATION, `${action}|${outcome}`);
    const dur = row ? own(row, persona) : undefined;
    if (dur === undefined) return null;
    if (nowSeason !== undefined && nowSeason - top.season >= dur) return null;
    return reactionCode(action, outcome, persona);
}

/** 閒置被略過：天數門檻 → 結果；天數不足 → null */
function ignoreOutcomeByDays(days: number): string | null {
    if (days >= IGNORE_LONG_DAYS) return IGNORE_OUT_LONG;
    if (days >= IGNORE_SHORT_DAYS) return IGNORE_OUT_SHORT;
    return null;
}

/** 閒置計時：起點 = 最新一筆被派用（battle、task、order）；沒有則入伍時間；都沒有 → null */
function idleReaction(recent: readonly LordDeedRecord[], persona: string, idle: LordIdleInput | undefined): LordReactionResult | null {
    if (!idle || !Number.isFinite(idle.nowSec)) return null;
    const lastDispatch = recent.find(r => DISPATCH_KINDS.includes(r.kind));
    let startSec: number;
    let reason: LordReactionReason;
    if (lastDispatch) {
        startSec = lastDispatch.minute * 60;
        reason = REACTION_REASON.IDLE_SINCE_DISPATCH;
    } else if (idle.enlistSec !== undefined && Number.isFinite(idle.enlistSec)) {
        startSec = idle.enlistSec;
        reason = REACTION_REASON.IDLE_SINCE_ENLIST;
    } else {
        return null;
    }
    const days = Math.floor((idle.nowSec - startSec) / DAY_SEC);
    const outcome = ignoreOutcomeByDays(days);
    if (!outcome) return null;
    return { code: reactionCode(IGNORE_ACTION, outcome, persona), reason };
}

/**
 * 查反應代號。回傳 { code, reason } 或 null。
 * @param generalId 武將 id（空字串或保留鍵 → null）
 * @param recent 最近互動，最新在前；反應只看第一筆，閒置會找最新的被派用紀錄
 * @param persona 規格個性代號（P_BOLD…）；缺或不認得 → null
 * @param nowSeason 當前季；有給才做 durationSeasons 時效判斷（剛被略過與紀錄反應）
 * @param idle 閒置計時輸入（選填）；沒給則不回閒置被略過
 */
export function suggestLordReaction(
    generalId: string,
    recent: readonly LordDeedRecord[],
    persona?: string,
    nowSeason?: number,
    idle?: LordIdleInput,
): LordReactionResult | null {
    if (typeof generalId !== 'string' || generalId === '' || generalId.includes('~kept')) return null;
    if (persona === undefined || !REACTION_PERSONAS.includes(persona)) return null;
    if (!Array.isArray(recent) || recent.length === 0) return null;
    const top = recent[0];
    if (!top || !Number.isInteger(top.season)) return null;

    if (top.kind === 'passedOver') {
        // 剛被略過：當場反應，不看上一筆 passedOver
        const row = own(DURATION, `${IGNORE_ACTION}|${IGNORE_OUT_SHORT}`);
        const dur = row ? own(row, persona) : undefined;
        if (dur !== undefined && (nowSeason === undefined || nowSeason - top.season < dur)) {
            return { code: reactionCode(IGNORE_ACTION, IGNORE_OUT_SHORT, persona), reason: REACTION_REASON.PASSED_OVER_NOW };
        }
    } else {
        const code = recordReaction(top, persona, nowSeason);
        if (code) return { code, reason: REACTION_REASON.RECORD };
    }
    return idleReaction(recent, persona, idle);
}

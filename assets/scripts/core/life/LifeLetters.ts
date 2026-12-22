/**
 * LifeLetters — 武將寫信給主公（純 TS，不依賴 cc、不碰存檔、不改事件簿）。
 *
 * 主公不在時，武將自己鬧出的事由當事人寫信來告狀或炫耀。
 * - 離線事件（makeAwayHappenings）只產生武將與武將之間的事，不代表主公行為。
 * - 選信（planLetters）只讀 LifeHappening 的種類、結果、extra，不再依 effects 結算一次。
 * - 樣板只帶翻譯鍵（bodyKey），本模組不放任何顯示文字。
 * - 同樣輸入、同樣種子，結果必定相同；輸入陣列不會被改動。
 */
import type {
    LifeHappening,
    LifeHappeningKind,
    LifeHappeningOutcome,
    LifeHappeningWeight,
} from './LifeHappening';
import { makeRng } from './LifeSeedRng';

/** 離開時數門檻（小時）→ 來信封數。由大到小排，取第一個符合的。門檻沿用離線互動的 4 小時 */
export const LIFE_LETTER_AWAY_TIERS: ReadonlyArray<{ readonly minHours: number; readonly count: number }> = [
    { minHours: 48, count: 5 },
    { minHours: 24, count: 4 },
    { minHours: 12, count: 3 },
    { minHours: 8, count: 2 },
    { minHours: 4, count: 1 },
];

/** 離線事件的兩人關係 */
export type LifeLetterRelation = 'sworn' | 'spouse' | 'rival' | 'comrade';

/** 離線事件用的武將關係對（由呼叫端給，模組不自己查關係資料） */
export interface LifeLetterPair {
    readonly a: string;
    readonly b: string;
    readonly relation: LifeLetterRelation;
}

/** 離線事件可用的種類，依關係分組。只含武將之間的事，不含主公行為（treat／splurge／scammed／lord_step_in） */
export const LIFE_LETTER_AWAY_KINDS: Readonly<Record<LifeLetterRelation, readonly LifeHappeningKind[]>> = {
    sworn: ['chat', 'banter', 'spar', 'befriend', 'gift'],
    spouse: ['chat', 'gift', 'banter', 'quarrel', 'jealous', 'reconcile'],
    rival: ['spar', 'brawl', 'quarrel', 'banter'],
    comrade: ['chat', 'spar', 'banter', 'befriend', 'gift'],
};

/** 離線事件中屬於大事的種類 */
const LIFE_LETTER_AWAY_BIG_KINDS: ReadonlySet<LifeHappeningKind> = new Set<LifeHappeningKind>([
    'brawl', 'break_up_fight', 'quarrel',
]);

const OUTCOMES: readonly LifeHappeningOutcome[] = ['success', 'fail', 'refused', 'even'];

/** 信件樣板。kind 可以是單一種類或多個種類 */
export interface LifeLetterTemplate {
    readonly id: string;
    readonly kind: LifeHappeningKind | readonly LifeHappeningKind[];
    /** actor：寫信的人是事件當事人；target：寫信的人是對象（自己的事只會用 actor） */
    readonly side: 'actor' | 'target';
    /** 個人專屬：只有這位武將會用 */
    readonly senderId?: string;
    /** 性格通用：寄信人的性格要相同（忠義、勇猛、智謀、活潑…） */
    readonly persona?: string;
    /** 結果條件；省略表示任何結果 */
    readonly outcome?: LifeHappeningOutcome;
    /** 事件 extra 的條件：每一項都要相等才符合（例 { spendKind: 'flower' }） */
    readonly extraMatch?: Readonly<Record<string, string | number>>;
    /** 翻譯鍵（i18n-requests），模組內不放顯示文字 */
    readonly bodyKey: string;
}

/** 選出的一封信。不存文字，只有代號與對象 */
export interface LifeLetterPlan {
    readonly id: string;
    readonly templateId: string;
    readonly senderId: string;
    /** 信裡提到的另一方；自己的事為 null */
    readonly targetId: string | null;
    readonly season: number;
    readonly happeningKey: string;
    readonly bodyKey: string;
    readonly args: Readonly<Record<string, string | number>>;
}

export interface MakeAwayHappeningsInput {
    readonly leftAtMs: number;
    readonly returnedAtMs: number;
    readonly season: number;
    readonly slotSeq: number;
    readonly pairs: readonly LifeLetterPair[];
    /** 目前可以參與離線事件的武將 id；pairs 裡任一人不在這裡就跳過 */
    readonly cast: readonly string[];
    readonly seed: string;
}

export interface PlanLettersInput {
    readonly happenings: readonly LifeHappening[];
    readonly templates: readonly LifeLetterTemplate[];
    readonly count: number;
    readonly personaOf: (generalId: string) => string | undefined;
    /** 晨報已用過的武將對（不分順序）不選 */
    readonly excludePairs: ReadonlyArray<{ readonly a: string; readonly b: string }>;
    /** 最近用過的樣板 id，不再選 */
    readonly recentTemplateIds: readonly string[];
    readonly seed: string;
}

/** 離開多久可以收到幾封信。負數或非有限值為 0 */
export function letterCountFor(awayMs: number): number {
    if (!Number.isFinite(awayMs) || awayMs < 0) return 0;
    const hours = awayMs / 3600000;
    for (const tier of LIFE_LETTER_AWAY_TIERS) {
        if (hours >= tier.minHours) return tier.count;
    }
    return 0;
}

/** 離線期間武將之間發生的事，回傳舊到新。effects 一律空物件（沒有發生結算） */
export function makeAwayHappenings(input: MakeAwayHappeningsInput): LifeHappening[] {
    const windowMs = input.returnedAtMs - input.leftAtMs;
    const count = letterCountFor(windowMs);
    if (count === 0) return [];

    const castSet = new Set(input.cast);
    const usable = input.pairs
        .filter((p) => p.a !== p.b && castSet.has(p.a) && castSet.has(p.b) && LIFE_LETTER_AWAY_KINDS[p.relation] !== undefined)
        .slice()
        .sort((x, y) => pairKey(x.a, x.b).localeCompare(pairKey(y.a, y.b)) || x.relation.localeCompare(y.relation));
    if (usable.length === 0) return [];

    const rng = makeRng(`${input.seed}#away`);
    const out: LifeHappening[] = [];
    for (let i = 0; i < count; i++) {
        const pair = usable[Math.floor(rng() * usable.length)];
        const flip = rng() < 0.5;
        const actorId = flip ? pair.b : pair.a;
        const targetId = flip ? pair.a : pair.b;
        const pool = LIFE_LETTER_AWAY_KINDS[pair.relation];
        const kind = pool[Math.floor(rng() * pool.length)];
        const outcome = OUTCOMES[Math.floor(rng() * OUTCOMES.length)];
        const weight: LifeHappeningWeight = LIFE_LETTER_AWAY_BIG_KINDS.has(kind) ? 'big' : 'small';
        // 離開時間平均切成 count+1 段，事件落在各段中間；atSec 為負數（進場前）
        const at = input.leftAtMs + (windowMs * (i + 1)) / (count + 1);
        out.push({
            id: `away${i + 1}`,
            kind,
            weight,
            actorId,
            targetId,
            outcome,
            sceneId: 'away',
            season: input.season,
            slotSeq: input.slotSeq,
            atSec: -Math.round((input.returnedAtMs - at) / 1000),
            causeId: null,
            reason: `relation.${pair.relation}`,
            effects: {},
            extra: {},
        });
    }
    return out;
}

/** 選信。每人最多一封；真實事件優先於離線事件；至少一件兩人事件雙方各寫一封（count>=3 且資料許可） */
export function planLetters(input: PlanLettersInput): LifeLetterPlan[] {
    const count = Number.isFinite(input.count) ? Math.floor(input.count) : 0;
    if (count <= 0) return [];

    const rng = makeRng(`${input.seed}#plan`);
    const excluded = new Set(input.excludePairs.map((p) => pairKey(p.a, p.b)));
    const recent = new Set(input.recentTemplateIds);
    const ordered = orderHappenings(input.happenings, rng).filter((h) =>
        h.targetId === null || (h.targetId !== h.actorId && !excluded.has(pairKey(h.actorId, h.targetId))),
    );

    const ctx: PickContext = {
        templates: input.templates,
        personaOf: input.personaOf,
        recent,
        usedTemplates: new Set<string>(),
        rng,
    };
    const usedSenders = new Set<string>();
    const out: LifeLetterPlan[] = [];

    // 第一段：一件兩人事件，雙方各寫一封，連在一起放
    if (count >= 3) {
        for (const h of ordered) {
            if (h.targetId === null) continue;
            const a = pickTemplate(h, 'actor', h.actorId, ctx);
            const b = pickTemplate(h, 'target', h.targetId, ctx);
            if (!a || !b) continue;
            for (const [tpl, sender] of [[a, h.actorId], [b, h.targetId]] as const) {
                out.push(buildLetter(h, sender, tpl));
                usedSenders.add(sender);
                ctx.usedTemplates.add(tpl.id);
            }
            break;
        }
    }

    // 第二段：其餘名額依真實優先、再依離線的順序補滿
    for (const h of ordered) {
        if (out.length >= count) break;
        const sides: Array<['actor' | 'target', string]> = [['actor', h.actorId]];
        if (h.targetId !== null) sides.push(['target', h.targetId]);
        for (const [side, sender] of sides) {
            if (out.length >= count) break;
            if (usedSenders.has(sender)) continue;
            const tpl = pickTemplate(h, side, sender, ctx);
            if (!tpl) continue;
            out.push(buildLetter(h, sender, tpl));
            usedSenders.add(sender);
            ctx.usedTemplates.add(tpl.id);
        }
    }
    return out;
}

// ---------- 內部 ----------

interface PickContext {
    readonly templates: readonly LifeLetterTemplate[];
    readonly personaOf: (generalId: string) => string | undefined;
    readonly recent: ReadonlySet<string>;
    readonly usedTemplates: Set<string>;
    readonly rng: () => number;
}

function pairKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function happeningKey(h: LifeHappening): string {
    return `${h.season}|${h.slotSeq}|${h.actorId}|${h.targetId ?? '-'}|${h.kind}`;
}

function kindsOf(t: LifeLetterTemplate): readonly LifeHappeningKind[] {
    return Array.isArray(t.kind) ? (t.kind as readonly LifeHappeningKind[]) : [t.kind as LifeHappeningKind];
}

/** 條件越多越優先；個人專屬永遠排在性格通用之前 */
function rankOf(t: LifeLetterTemplate): number {
    const personal = t.senderId !== undefined ? 1000 : 0;
    const conditions =
        (t.persona !== undefined ? 1 : 0)
        + (t.outcome !== undefined ? 1 : 0)
        + Object.keys(t.extraMatch ?? {}).length;
    return personal + conditions;
}

function matches(t: LifeLetterTemplate, h: LifeHappening, side: 'actor' | 'target', sender: string, ctx: PickContext): boolean {
    if (t.side !== side) return false;
    if (ctx.recent.has(t.id)) return false;
    if (!kindsOf(t).includes(h.kind)) return false;
    if (t.outcome !== undefined && t.outcome !== h.outcome) return false;
    if (t.extraMatch) {
        for (const key of Object.keys(t.extraMatch)) {
            if (h.extra[key] !== t.extraMatch[key]) return false;
        }
    }
    if (t.senderId !== undefined && t.senderId !== sender) return false;
    if (t.persona !== undefined && ctx.personaOf(sender) !== t.persona) return false;
    return true;
}

/** 挑一個樣板：先看條件排序，再看沒用過的，最後才用 rng 在同分組中抽 */
function pickTemplate(h: LifeHappening, side: 'actor' | 'target', sender: string, ctx: PickContext): LifeLetterTemplate | null {
    const cands = ctx.templates.filter((t) => matches(t, h, side, sender, ctx));
    if (cands.length === 0) return null;
    cands.sort((x, y) =>
        (rankOf(y) - rankOf(x))
        || (Number(ctx.usedTemplates.has(x.id)) - Number(ctx.usedTemplates.has(y.id)))
        || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
    );
    const top = cands[0];
    const topUsed = ctx.usedTemplates.has(top.id);
    const group = cands.filter((t) => rankOf(t) === rankOf(top) && ctx.usedTemplates.has(t.id) === topUsed);
    return group[Math.floor(ctx.rng() * group.length)];
}

function buildLetter(h: LifeHappening, sender: string, tpl: LifeLetterTemplate): LifeLetterPlan {
    const key = happeningKey(h);
    const other = sender === h.actorId ? h.targetId : h.actorId;
    return {
        id: `${key}#${sender}`,
        templateId: tpl.id,
        senderId: sender,
        targetId: other,
        season: h.season,
        happeningKey: key,
        bodyKey: tpl.bodyKey,
        args: {
            actorId: h.actorId,
            targetId: h.targetId ?? '',
            kind: h.kind,
            outcome: h.outcome,
            reason: h.reason,
        },
    };
}

/** 真實事件在前、離線在後；各組內依內容排序後用 rng 洗牌。不讀 id 的內容（只判斷是否為離線） */
function orderHappenings(src: readonly LifeHappening[], rng: () => number): LifeHappening[] {
    const sorted = src.slice().sort((x, y) =>
        (Number(isAway(x)) - Number(isAway(y)))
        || cmpStr(happeningKey(x), happeningKey(y))
        || cmpStr(x.outcome, y.outcome)
        || cmpStr(x.reason, y.reason),
    );
    const real = sorted.filter((h) => !isAway(h));
    const away = sorted.filter((h) => isAway(h));
    return [...shuffle(real, rng), ...shuffle(away, rng)];
}

function isAway(h: LifeHappening): boolean {
    return h.id.startsWith('away');
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function cmpStr(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

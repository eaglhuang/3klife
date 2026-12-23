/**
 * LifeLetters — 武將寫信給主公（純 TS，不依賴 cc、不碰存檔、不改事件簿）。
 *
 * 主公不在時，武將把自己真實發生過的事寫成信來告狀或炫耀。
 * - 只用真實紀錄（LifeHappening），不產生虛構事件；沒有事件就沒有信。
 * - 選信（planLetters）只讀 LifeHappening 的種類、結果、extra，不再依 effects 結算一次。
 * - 樣板只帶翻譯鍵（bodyKey），本模組不放任何顯示文字。
 * - 同樣輸入、同樣種子，結果必定相同；輸入陣列不會被改動。
 */
import type {
    LifeHappening,
    LifeHappeningKind,
    LifeHappeningOutcome,
} from './LifeHappening';
import { makeRng } from './LifeSeedRng';

/**
 * 離開時數門檻（小時）→ 來信封數上限。由大到小排，取第一個符合的。門檻沿用離線互動的 4 小時。
 * 這是上限：實際封數還要看有沒有真實事件可寫。
 */
export const LIFE_LETTER_AWAY_TIERS: ReadonlyArray<{ readonly minHours: number; readonly count: number }> = [
    { minHours: 48, count: 5 },
    { minHours: 24, count: 4 },
    { minHours: 12, count: 3 },
    { minHours: 8, count: 2 },
    { minHours: 4, count: 1 },
];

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
    /** 事件 extra 的條件：每一項都要相等才符合（例 { item: 'flower' }、{ choice: 'stop' }） */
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

export interface PlanLettersInput {
    /** 真實發生過的事件（LifeHappening），不可是虛構的 */
    readonly happenings: readonly LifeHappening[];
    readonly templates: readonly LifeLetterTemplate[];
    /** 封數上限，通常由 letterCountFor 給；沒有事件時實際為 0 */
    readonly count: number;
    readonly personaOf: (generalId: string) => string | undefined;
    /** 晨報已用過的武將對（不分順序）不選 */
    readonly excludePairs: ReadonlyArray<{ readonly a: string; readonly b: string }>;
    /** 最近用過的樣板 id，不再選 */
    readonly recentTemplateIds: readonly string[];
    readonly seed: string;
}

/** 信箱裡的一封武將來信（已寫好、等玩家看）。bodyKey 與文字由 UI 查表，這裡不放文字 */
export interface LifeLetterMail {
    readonly id: string;
    readonly templateId: string;
    readonly senderId: string;
    readonly targetId: string | null;
    readonly season: number;
    readonly args: Readonly<Record<string, string | number>>;
    readonly read: boolean;
}

/** 未讀來信數（給信箱入口的紅點與數字用） */
export function unreadLifeLetters(list: readonly LifeLetterMail[]): number {
    return list.filter((m) => !m.read).length;
}

/** 離開多久，信件封數上限是多少。負數或非有限值為 0 */
export function letterCountFor(awayMs: number): number {
    if (!Number.isFinite(awayMs) || awayMs < 0) return 0;
    const hours = awayMs / 3600000;
    for (const tier of LIFE_LETTER_AWAY_TIERS) {
        if (hours >= tier.minHours) return tier.count;
    }
    return 0;
}

/**
 * 選信。每人最多一封；大事先於小事（同級才洗牌）；至少一件兩人事件雙方各寫一封並相鄰（count>=3 且資料許可）。
 * 第二段先每件事取一封，名額還有剩才補另一方，補的那封插在同一件事旁邊。
 * 沒有事件就回傳空陣列。
 */
export function planLetters(input: PlanLettersInput): LifeLetterPlan[] {
    const count = Number.isFinite(input.count) ? Math.floor(input.count) : 0;
    if (count <= 0 || input.happenings.length === 0) return [];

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
    const commit = (h: LifeHappening, sender: string, tpl: LifeLetterTemplate): void => {
        out.push(buildLetter(h, sender, tpl));
        usedSenders.add(sender);
        ctx.usedTemplates.add(tpl.id);
    };

    // 第一段：一件兩人事件，雙方各寫一封，連在一起放
    if (count >= 3) {
        for (const h of ordered) {
            if (h.targetId === null) continue;
            const a = pickTemplate(h, 'actor', h.actorId, ctx);
            const b = pickTemplate(h, 'target', h.targetId, ctx);
            if (!a || !b) continue;
            commit(h, h.actorId, a);
            commit(h, h.targetId, b);
            break;
        }
    }

    // 第二段（甲）：每件事先只取一封（actor 優先，沒有才取 target）
    for (const h of ordered) {
        if (out.length >= count) break;
        const sides: Array<['actor' | 'target', string]> = [['actor', h.actorId]];
        if (h.targetId !== null) sides.push(['target', h.targetId]);
        for (const [side, sender] of sides) {
            if (usedSenders.has(sender)) continue;
            const tpl = pickTemplate(h, side, sender, ctx);
            if (!tpl) continue;
            commit(h, sender, tpl);
            break;
        }
    }

    // 第二段（乙）：名額還有剩才回頭補另一方，插在同一件事的旁邊
    for (const h of ordered) {
        if (out.length >= count) break;
        if (h.targetId === null) continue;
        const key = happeningKey(h);
        const idx = out.findIndex((l) => l.happeningKey === key);
        if (idx < 0) continue;
        const otherSide: 'actor' | 'target' = out[idx].senderId === h.actorId ? 'target' : 'actor';
        const otherSender = otherSide === 'actor' ? h.actorId : h.targetId;
        if (usedSenders.has(otherSender)) continue;
        const tpl = pickTemplate(h, otherSide, otherSender, ctx);
        if (!tpl) continue;
        out.splice(idx + 1, 0, buildLetter(h, otherSender, tpl));
        usedSenders.add(otherSender);
        ctx.usedTemplates.add(tpl.id);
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

/**
 * 大事先於小事，同級內依內容排序後洗牌。排序只看內容（季、時段、人、種類、結果、原因），不讀 id。
 */
function orderHappenings(src: readonly LifeHappening[], rng: () => number): LifeHappening[] {
    const sorted = src.slice().sort((x, y) =>
        cmpStr(happeningKey(x), happeningKey(y))
        || cmpStr(x.outcome, y.outcome)
        || cmpStr(x.reason, y.reason),
    );
    const big = shuffle(sorted.filter((h) => h.weight === 'big'), rng);
    const small = shuffle(sorted.filter((h) => h.weight !== 'big'), rng);
    return [...big, ...small];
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

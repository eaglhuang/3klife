// @spec-source → docs/academy-instructor-card-spec.md §7 §10（第 4 步：抽卡畫面接線）；PROG-2-12643
/**
 * InstructorGachaScreen — 教官池新抽卡路徑的「畫面邏輯」（純邏輯，不依賴 cc、不碰存檔）。
 *
 * 只在測試旗標開啟時使用（?instructorGachaTest=1）；旗標關閉時線上教官池走原本的 POOL_SUPPORT，行為完全不變。
 * 存檔：星等、碎片、回執的存檔欄位還沒核准，所以這裡只接記憶體版 store；畫面必須標明「測試、不會保存」。
 * 餘額只「讀」玩家現有錢包（教官券、靈玉 gems），讀取集中在 readInstructorWallet 一處；扣款只發生在記憶體副本。
 */
import type { InstructorCardEntry } from './InstructorCardCatalog';
import { pullsUntilPity, type InstructorGachaRules, type InstructorPityState } from './InstructorGachaRules';
import {
    InMemoryInstructorGachaStore, InstructorGachaService,
    type InstructorCostBreakdown, type InstructorPullReceipt, type InstructorPulledCard,
} from './InstructorGachaService';

// ── 旗標 ──────────────────────────────────────────────

export const INSTRUCTOR_GACHA_TEST_FLAG_KEY = '3k.instructorGachaTest';

/** 教官池新抽卡路徑旗標：預設關。網址帶 ?instructorGachaTest=1（測試用）才開 */
export function instructorGachaTestEnabled(search: string | null | undefined, stored?: string | null): boolean {
    const parse = (v: string | null | undefined): boolean | null => {
        if (v === undefined || v === null) return null;
        if (v === '0' || v === 'false' || v === 'off') return false;
        if (v === '1' || v === 'true' || v === 'on') return true;
        return null;
    };
    const m = /(?:^|[?&])instructorGachaTest=([^&]*)/.exec(search ?? '');
    const fromUrl = parse(m ? decodeURIComponent(m[1]) : null);
    if (fromUrl !== null) return fromUrl;
    return parse(stored) ?? false;
}

/** 新路徑結果的 poolId（讓大廳的舊教官卡後續流程認出「這是測試結果」而略過） */
export const INSTRUCTOR_GACHA_RESULT_POOL_ID = 'instructor-gacha-test';

// ── 測試餘額參數（只在旗標開啟時有效；只影響記憶體內的測試存放）──────

export interface InstructorTestParams { tickets?: number; gems?: number; pity?: number; star?: number }

/** 餘額上限：擋過大值 */
export const INSTRUCTOR_TEST_MAX = 100000;

function digitsParam(search: string | null | undefined, name: string): number | undefined {
    const m = new RegExp(`(?:^|[?&])${name}=([^&]*)`).exec(search ?? '');
    if (!m) return undefined;
    let raw: string;
    try { raw = decodeURIComponent(m[1]); } catch { return undefined; }
    // 只收純數字：非數字、負數、小數、空字串一律忽略（回 undefined＝照玩家錢包／預設）
    if (!/^\d{1,9}$/.test(raw)) return undefined;
    return Number(raw);
}

/**
 * 讀網址測試參數：testTickets、testGems（0～INSTRUCTOR_TEST_MAX，過大值夾到上限）、
 * testPity（0～hardPity-1，天井前一抽＝hardPity-1）、testStar（0～maxStar：讓池內每張卡都已持有且為該星等，用來重現升星與滿星碎片）。
 * 旗標沒開時一律回空物件。
 */
export function parseInstructorTestParams(search: string | null | undefined, rules: InstructorGachaRules): InstructorTestParams {
    if (!instructorGachaTestEnabled(search)) return {};
    const out: InstructorTestParams = {};
    const t = digitsParam(search, 'testTickets'); if (t !== undefined) out.tickets = Math.min(t, INSTRUCTOR_TEST_MAX);
    const g = digitsParam(search, 'testGems'); if (g !== undefined) out.gems = Math.min(g, INSTRUCTOR_TEST_MAX);
    const p = digitsParam(search, 'testPity'); if (p !== undefined) out.pity = Math.min(p, Math.max(0, rules.pity.hardPity - 1));
    const s = digitsParam(search, 'testStar'); if (s !== undefined) out.star = Math.min(s, rules.star.maxStar);
    return out;
}

// ── 錢包讀取（集中一處，之後換扣款來源只改這裡）─────────

export interface InstructorWalletSource { mentorTickets?: number; gems?: number }

/** 讀玩家現有錢包：教官券＝mentorTickets，靈玉＝gems（與資源列同一來源）。只讀，不寫 */
export function readInstructorWallet(source: InstructorWalletSource | null | undefined): { tickets: number; jade: number } {
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return { tickets: n(source?.mentorTickets), jade: n(source?.gems) };
}

// ── 組合：旗標關時回傳原物件（線上行為不變）────────────

/** 抽卡埠的最小形狀（GachaFlowCoordinator 只用這兩個成員） */
export interface PullPortLike { handles(poolId: string): boolean; costText?(count: number, poolId: string): string | null }

/** 旗標關（extra 為 null）時回傳 base 本身；開啟時只攔截 extra.handles 的池，其餘仍交給 base */
export function composePullPort<P extends PullPortLike>(base: P | null, extra: P | null): P | null {
    if (!extra) return base;
    return {
        handles: (poolId: string) => extra.handles(poolId) || (base?.handles(poolId) ?? false),
        // 只在被攔截的池是目前的池時才會被問到（見 portCostText）；其他池回 null 照原本算
        costText: (count: number, poolId: string) => (extra.handles(poolId) ? extra.costText?.(count, poolId) ?? null : null),
        pull: (args: { poolId: string }) => (extra.handles(args.poolId) ? (extra as unknown as { pull(a: unknown): unknown }).pull(args) : (base as unknown as { pull(a: unknown): unknown }).pull(args)),
    } as unknown as P;
}

/** 再抽鈕的花費：該池走新路徑才由埠給；否則回 null，照原本算 */
export function portCostText(port: PullPortLike | null, poolId: string, count: number): string | null {
    return port && port.handles(poolId) && port.costText ? port.costText(count, poolId) : null;
}

/** 報價：教官池新路徑（port 認得該池）不經舊報價（費用由服務算）；其餘一律交給 base，行為不變 */
export function routeQuote<R>(poolId: string, drawCount: number, port: PullPortLike | null, zero: R, base: (poolId: string, drawCount: number) => Promise<R>): Promise<R> {
    return port && port.handles(poolId) ? Promise.resolve(zero) : base(poolId, drawCount);
}

// ── 使用者取消 ────────────────────────────────────────

/** 使用者按取消（或餘額不足已提示）：不是錯誤，流程靜默結束 */
export class InstructorPullCancelled extends Error {
    constructor() { super('instructor-pull-cancelled'); this.name = 'InstructorPullCancelled'; }
}
export function isInstructorPullCancelled(e: unknown): boolean {
    return e instanceof InstructorPullCancelled || (e instanceof Error && e.name === 'InstructorPullCancelled');
}

// ── 工作階段 ──────────────────────────────────────────

export interface InstructorConfirmView {
    breakdown: InstructorCostBreakdown;
    /** 內容已變（餘額或價格變了）：要提示並重新確認 */
    changed: boolean;
    ticketsHave: number;
    jadeHave: number;
}

export interface InstructorShortView {
    ticketsHave: number;
    jadeHave: number;
    jadeNeed: number;
    /** 靈玉還差多少 */
    shortBy: number;
}

export interface InstructorGachaUi {
    confirm(view: InstructorConfirmView): Promise<boolean>;
    /** 餘額不足：只提示差多少，不導向付費頁 */
    insufficient(view: InstructorShortView): Promise<void>;
}

export type InstructorRunResult =
    | { status: 'done'; receipt: InstructorPullReceipt }
    | { status: 'cancelled' }
    | { status: 'insufficient'; view: InstructorShortView }
    | { status: 'busy' }
    | { status: 'failed'; reason: string };

export interface InstructorGachaSessionDeps {
    rules: InstructorGachaRules;
    pool: InstructorCardEntry[];
    wallet: InstructorWalletSource | null;
    /** 測試參數（已清洗）：覆蓋錢包起始值、天井、持有星等；只進記憶體 */
    test?: InstructorTestParams;
    rng: () => number;
    newRequestId: () => string;
}

export class InstructorGachaSession {
    readonly store: InMemoryInstructorGachaStore;
    private readonly service: InstructorGachaService;
    private active: { count: number; requestId: string } | null = null;
    private busy = false;
    lastReceipt: InstructorPullReceipt | null = null;

    constructor(private readonly deps: InstructorGachaSessionDeps) {
        const w = readInstructorWallet(deps.wallet);
        const t = deps.test ?? {};
        const owned: Record<string, { star: number }> = {};
        if (t.star !== undefined) for (const c of deps.pool) owned[c.cardId] = { star: t.star };
        this.store = new InMemoryInstructorGachaStore({
            tickets: t.tickets ?? w.tickets, jade: t.gems ?? w.jade, owned, pity: { pullsSinceTop: t.pity ?? 0 },
        });
        this.service = new InstructorGachaService({ store: this.store, rules: deps.rules, pool: deps.pool, rng: deps.rng, enabled: true,
            // 測試用記憶體版：只在記憶體副本扣 gems，不碰玩家真實錢包；正式版 gems 由伺服器扣（IInstructorServerGachaPort）
            allowLocalJadeSpend: true,
        });
    }

    get pity(): InstructorPityState { return this.store.getPity(); }
    /** 再 N 抽必出 SSR */
    pullsRemaining(): number { return pullsUntilPity(this.store.getPity(), this.deps.rules); }
    get hardPity(): number { return this.deps.rules.pity.hardPity; }
    /** 目前進行中（失敗待重試）的 requestId；沒有回 null */
    get pendingRequestId(): string | null { return this.active?.requestId ?? null; }
    balances(): { tickets: number; jade: number } { return { tickets: this.store.getTickets(), jade: this.store.getJade() }; }

    async run(count: number, ui: InstructorGachaUi): Promise<InstructorRunResult> {
        if (this.busy) return { status: 'busy' };
        this.busy = true;
        try {
            // 同一次操作沿用同一個 requestId：寫入失敗後重試同樣抽數會重用，不會重複扣款
            if (!this.active || this.active.count !== count) this.active = { count, requestId: this.deps.newRequestId() };
            const requestId = this.active.requestId;
            let confirm: { ticketsUsed: number; jadeUsed: number } | undefined;
            for (let round = 0; round < 6; round++) {
                const out = this.service.pull({ requestId, count, confirm });
                switch (out.status) {
                    case 'disabled': this.active = null; return { status: 'failed', reason: 'disabled' };
                    case 'serverRequired': this.active = null; return { status: 'failed', reason: 'serverRequired' };
                    case 'invalid': this.active = null; return { status: 'failed', reason: out.reason };
                    case 'failed': return { status: 'failed', reason: out.reason };
                    case 'insufficient': {
                        this.active = null;
                        const jadeNeed = out.plan.jadeNeed;
                        const view: InstructorShortView = {
                            ticketsHave: this.store.getTickets(), jadeHave: this.store.getJade(), jadeNeed, shortBy: out.plan.jadeShortage,
                        };
                        await ui.insufficient(view);
                        return { status: 'insufficient', view };
                    }
                    case 'needConfirm': {
                        const ok = await ui.confirm({
                            breakdown: out.breakdown, changed: out.changed,
                            ticketsHave: this.store.getTickets(), jadeHave: this.store.getJade(),
                        });
                        if (!ok) { this.active = null; return { status: 'cancelled' }; }
                        confirm = { ticketsUsed: out.breakdown.ticketsUsed, jadeUsed: out.breakdown.jadeUsed };
                        break;
                    }
                    case 'done':
                        this.active = null;
                        this.lastReceipt = out.receipt;
                        return { status: 'done', receipt: out.receipt };
                }
            }
            return { status: 'failed', reason: 'confirm-loop' };
        } finally {
            this.busy = false;
        }
    }
}

// ── 結果文字 ──────────────────────────────────────────

export type ScreenTextOf = (key: string, ...args: string[]) => string;

/** 新增文字鍵與 zh-TW 後備字（翻譯在 i18n-requests/PROG-2-12643*.json） */
export const INSTRUCTOR_GACHA_TEXT: Record<string, string> = {
    'instructor.gacha.test.banner': '測試中・不會保存',
    'instructor.gacha.confirm.title': '確認抽卡',
    'instructor.gacha.confirm.changed': '內容已變，請重新確認',
    'instructor.gacha.confirm.ticket': '教官券 ×{0}',
    'instructor.gacha.confirm.jade': '靈玉 ×{0}',
    'instructor.gacha.cost.short': '券{0}',
    'instructor.gacha.confirm.ok': '確定',
    'instructor.gacha.confirm.cancel': '取消',
    'instructor.gacha.pity.progress': '再 {0} 抽必出 SSR',
    'instructor.gacha.short.title': '靈玉不足',
    'instructor.gacha.short.by': '還差 {0} 靈玉',
    'instructor.gacha.short.close': '知道了',
    'instructor.gacha.result.new': '新',
    'instructor.gacha.result.star': '★{0}→★{1}',
    'instructor.gacha.result.shard': '滿星 碎片+{0}',
    'instructor.gacha.result.pity': '天井',
    'instructor.gacha.result.fail': '抽卡失敗，請再按一次（不會重複扣款）',
    'instructor.gacha.result.summary': '碎片 +{0}',
};

function fill(template: string, args: string[]): string {
    return template.replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
}

export function screenText(textOf: ScreenTextOf | undefined, key: string, ...args: string[]): string {
    const got = textOf ? textOf(key, ...args) : key;
    if (got && got !== key) return got;
    return fill(INSTRUCTOR_GACHA_TEXT[key] ?? key, args);
}

/** 單張結果的標記文字：新／升星前→後／滿星碎片／天井（畫面以標記為主） */
export function describePulledCard(c: InstructorPulledCard, textOf?: ScreenTextOf): string {
    const marks: string[] = [];
    if (c.isNew) marks.push(screenText(textOf, 'instructor.gacha.result.new'));
    else if (c.shardsGained > 0) marks.push(screenText(textOf, 'instructor.gacha.result.shard', String(c.shardsGained)));
    else marks.push(screenText(textOf, 'instructor.gacha.result.star', String(c.starBefore ?? 0), String(c.starAfter)));
    if (c.byPity) marks.push(screenText(textOf, 'instructor.gacha.result.pity'));
    return marks.join('・');
}

/** 天井進度（再 N 抽必出 SSR）與進度條比例 0～1 */
export function pityProgressView(state: InstructorPityState, rules: InstructorGachaRules, textOf?: ScreenTextOf): { text: string; ratio: number; remaining: number } {
    const remaining = pullsUntilPity(state, rules);
    const hard = Math.max(1, rules.pity.hardPity);
    return {
        text: screenText(textOf, 'instructor.gacha.pity.progress', String(remaining)),
        ratio: Math.min(1, Math.max(0, state.pullsSinceTop / hard)),
        remaining,
    };
}

/** 結果頁告知列：測試標示＋碎片合計 */
export function resultNoticeText(receipt: InstructorPullReceipt, textOf?: ScreenTextOf): string {
    const parts = [screenText(textOf, 'instructor.gacha.test.banner')];
    if (receipt.shardsGained > 0) parts.push(screenText(textOf, 'instructor.gacha.result.summary', String(receipt.shardsGained)));
    return parts.join('　');
}

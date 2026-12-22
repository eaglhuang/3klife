// @spec-source → docs/academy-instructor-card-spec.md §7 §10（第 3 步：抽卡服務）；PROG-2-12619
/**
 * InstructorGachaService — 教官卡抽卡服務（純邏輯，不依賴 cc；預設關閉、尚未接進正式遊戲）。
 *
 * 一次抽卡是一筆交易：先算費用、確認買得起 → 抽 → 一次 store.commit 寫入（扣券、扣靈玉、卡片星等、碎片、天井、回執）。
 * commit 丟錯＝什麼都沒寫，也不留回執，所以任何失敗都不會扣款。
 * 數值（價格、機率、天井、碎片）全部來自注入的 rules（instructor-gacha-rules.json）；本檔不寫任何數字。
 * 存檔欄位由宿主實作 IInstructorGachaStore 時決定（本檔不碰 PlayerSave、不動 SAVE_VERSION）。
 */
import type { InstructorCardEntry, InstructorRarity } from './InstructorCardCatalog';
import {
    applyPulledCard, planPullCost, pullMany,
    type InstructorGachaRules, type InstructorPityState, type PullCostPlan,
} from './InstructorGachaRules';

/** 旗標預設關閉：宿主明確傳 enabled:true 才會動作 */
export const DEFAULT_INSTRUCTOR_GACHA_ENABLED = false;

// ── 注入介面 ───────────────────────────────────────────

export interface IInstructorWalletPort {
    getTickets(): number;
    /** 玩家原本的靈玉錢包（wallet 的 gems，不另開錢包）；非負整數，缺值視為 0。方法名沿用 getJade */
    getJade(): number;
}

export interface IInstructorCardsPort {
    /** 沒擁有回 null */
    getOwned(cardId: string): { star: number } | null;
    getShards(): number;
}

export interface IInstructorPityPort {
    getPity(): InstructorPityState;
}

/** 一筆交易要寫的全部東西；store 必須「全寫或全不寫」，失敗就丟錯 */
export interface InstructorGachaCommit {
    requestId: string;
    /** 寫入前的餘額（樂觀鎖：store 發現現值不同就必須丟錯，不得寫入） */
    expect: { tickets: number; jade: number; shards: number };
    ticketsDelta: number;
    jadeDelta: number;
    shardsDelta: number;
    /** 變動的卡 → 寫入後星等（新卡 0） */
    cardStars: Record<string, number>;
    pity: InstructorPityState;
    receipt: InstructorGachaReceipt;
}

export interface IInstructorGachaStore extends IInstructorWalletPort, IInstructorCardsPort, IInstructorPityPort {
    getReceipt(requestId: string): InstructorGachaReceipt | null;
    commit(tx: InstructorGachaCommit): void;
}

// ── 結果 ──────────────────────────────────────────────

export interface InstructorPulledCard {
    cardId: string;
    rarity: InstructorRarity;
    isNew: boolean;
    /** 新卡為 null */
    starBefore: number | null;
    starAfter: number;
    shardsGained: number;
    byPity: boolean;
}

export interface InstructorCostBreakdown {
    pulls: number;
    ticketsUsed: number;
    jadeUsed: number;
    jadePerPull: number;
}

export interface InstructorPullReceipt {
    kind: 'pull';
    requestId: string;
    cost: InstructorCostBreakdown;
    cards: InstructorPulledCard[];
    shardsGained: number;
    pityAfter: InstructorPityState;
}

export interface InstructorUpgradeReceipt {
    kind: 'shardUpgrade';
    requestId: string;
    cardId: string;
    starBefore: number;
    starAfter: number;
    shardsSpent: number;
}

export type InstructorGachaReceipt = InstructorPullReceipt | InstructorUpgradeReceipt;

/**
 * 伺服器版一筆完成的介面（缺口，尚未有伺服器實作，本 PR 不做）。
 * 現況：server-cf 的 reward.roll 只處理獎池設定裡收 gems 的池，帶 {poolId,count,grantKey,source}，
 * 不認識教官池、不碰客戶端的連線券 mentorTickets、不管教官卡星等／碎片／回執。
 * 要讓「扣 gems、扣券、給卡、天井、回執」一次完成，伺服器需要一個命令（暫名 instructor.pull），
 * 由伺服器持有 gems、教官券、卡片星等、碎片、天井計數與回執，回傳完整回執；不得做成先扣款後給卡兩段。
 */
export interface IInstructorServerGachaPort {
    pull(req: { requestId: string; count: number; confirm?: { ticketsUsed: number; jadeUsed: number } }):
        Promise<{ ok: true; receipt: InstructorPullReceipt } | { ok: false; reason: 'offline' | 'rejected' | 'needConfirm'; breakdown?: InstructorCostBreakdown; errorCode?: string; message?: string }>;
    upgradeWithShards(req: { requestId: string; cardId: string }):
        Promise<{ ok: true; receipt: InstructorUpgradeReceipt } | { ok: false; reason: 'offline' | 'rejected'; errorCode?: string; message?: string }>;
}

export type InstructorPullOutcome =
    | { status: 'disabled' }
    | { status: 'invalid'; reason: string }
    /** 這次要花靈玉（gems），但宿主沒開放本機扣 gems（有伺服器時 gems 一律由伺服器扣）；請走 IInstructorServerGachaPort */
    | { status: 'serverRequired'; breakdown: InstructorCostBreakdown }
    | { status: 'insufficient'; plan: PullCostPlan }
    /** 會花到靈玉：呼叫端確認後用 confirm 重送；confirm 與目前明細不同（餘額或價格變了）會再回一次 needConfirm */
    | { status: 'needConfirm'; breakdown: InstructorCostBreakdown; changed: boolean }
    | { status: 'done'; receipt: InstructorPullReceipt; replayed: boolean }
    | { status: 'failed'; reason: string };

export type InstructorShardUpgradeOutcome =
    | { status: 'disabled' }
    | { status: 'invalid'; reason: string }
    /** 設定檔沒填「升一星要幾碎片」：功能未開放 */
    | { status: 'unavailable' }
    | { status: 'notOwned' }
    | { status: 'maxStar' }
    | { status: 'insufficientShards'; need: number; have: number }
    | { status: 'done'; receipt: InstructorUpgradeReceipt; replayed: boolean }
    | { status: 'failed'; reason: string };

export interface InstructorPullRequest {
    requestId: string;
    count: number;
    /** 使用者已確認的明細（來自上一次 needConfirm.breakdown）；只有會花靈玉時才需要 */
    confirm?: { ticketsUsed: number; jadeUsed: number };
}

export interface InstructorGachaServiceDeps {
    store: IInstructorGachaStore;
    rules: InstructorGachaRules;
    /** 教官池（cardsInPool('instructor', cards)） */
    pool: InstructorCardEntry[];
    rng: () => number;
    enabled?: boolean;
    /**
     * 允許在本機扣 gems（只給「沒有伺服器的純單機版」）；預設 false。
     * 有伺服器時 gems 由伺服器扣（見 RewardGachaPull 的 serverRoll），客戶端不得自己扣或改寫 gems，
     * 此時花到靈玉的抽卡回 serverRequired；只用券的抽卡不受影響。
     */
    allowLocalJadeSpend?: boolean;
}

/**
 * 碎片升星設定（rules.star.shardsToUpgrade，可空）：
 * null／未設定＝未開放；number[]＝長度 maxStar，第 i 項是「從 i 星升到 i+1 星」要的碎片。
 */
export function getShardUpgradeCosts(rules: InstructorGachaRules): number[] | null {
    const raw = (rules.star as unknown as { shardsToUpgrade?: unknown }).shardsToUpgrade;
    if (!Array.isArray(raw) || raw.length < rules.star.maxStar) return null;
    const list = raw.slice(0, rules.star.maxStar);
    return list.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 1) ? (list as number[]) : null;
}

/** 餘額讀取語意（對齊 PR #5228 的 normalizeSpiritJade）：非有限數、負數一律 0，小數捨去；缺值＝0 */
export function normalizeBalance(raw: unknown): number {
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

export class InstructorGachaService {
    private readonly enabled: boolean;
    constructor(private readonly deps: InstructorGachaServiceDeps) {
        this.enabled = deps.enabled ?? DEFAULT_INSTRUCTOR_GACHA_ENABLED;
    }

    /** 只算明細、不改任何東西（畫面顯示「用 N 券＋M 靈玉」用） */
    quote(count: number): { plan: PullCostPlan; breakdown: InstructorCostBreakdown } {
        const { store, rules } = this.deps;
        const plan = planPullCost(count, normalizeBalance(store.getTickets()), normalizeBalance(store.getJade()), rules);
        return { plan, breakdown: this.breakdownOf(plan) };
    }

    pull(req: InstructorPullRequest): InstructorPullOutcome {
        if (!this.enabled) return { status: 'disabled' };
        const { store, rules, pool, rng } = this.deps;
        if (!req.requestId) return { status: 'invalid', reason: 'requestId 必填' };
        if (!Number.isInteger(req.count) || req.count < 1 || req.count > rules.pullCount.ten) {
            return { status: 'invalid', reason: `抽數必須是 1～${rules.pullCount.ten} 的整數` };
        }
        // 同編號重送：回同一結果（抽數不同視為編號誤用）
        const prior = store.getReceipt(req.requestId);
        if (prior) {
            if (prior.kind !== 'pull' || prior.cost.pulls !== req.count) return { status: 'invalid', reason: 'requestId 已用於不同的請求' };
            return { status: 'done', receipt: prior, replayed: true };
        }

        const tickets = normalizeBalance(store.getTickets());
        const jade = normalizeBalance(store.getJade());
        const shards = normalizeBalance(store.getShards());
        const plan = planPullCost(req.count, tickets, jade, rules);
        if (!plan.affordable) return { status: 'insufficient', plan };
        const breakdown = this.breakdownOf(plan);

        if (breakdown.jadeUsed > 0 && !this.deps.allowLocalJadeSpend) return { status: 'serverRequired', breakdown };
        // 花到靈玉：必須先確認，且確認的明細要跟現在一致，否則重新確認
        if (breakdown.jadeUsed > 0) {
            const c = req.confirm;
            if (!c) return { status: 'needConfirm', breakdown, changed: false };
            if (c.ticketsUsed !== breakdown.ticketsUsed || c.jadeUsed !== breakdown.jadeUsed) {
                return { status: 'needConfirm', breakdown, changed: true };
            }
        }

        // 抽（只算在記憶體；此時沒有寫任何東西）
        let rolled;
        try {
            rolled = pullMany(req.count, store.getPity(), pool, rules, rng);
        } catch (e) {
            return { status: 'failed', reason: e instanceof Error ? e.message : String(e) };
        }
        const stars: Record<string, number> = {};
        const cards: InstructorPulledCard[] = [];
        let shardsGained = 0;
        for (const r of rolled.results) {
            // 同批十連的重複卡要看「這一批前面已經加過」的星等
            const prev = r.cardId in stars ? { star: stars[r.cardId] } : store.getOwned(r.cardId);
            const out = applyPulledCard(prev, r.rarity, rules);
            stars[r.cardId] = out.star;
            shardsGained += out.shardsGained;
            cards.push({
                cardId: r.cardId, rarity: r.rarity, isNew: out.isNew,
                starBefore: prev ? prev.star : null, starAfter: out.star,
                shardsGained: out.shardsGained, byPity: r.byPity,
            });
        }
        const receipt: InstructorPullReceipt = {
            kind: 'pull', requestId: req.requestId, cost: breakdown, cards, shardsGained, pityAfter: rolled.next,
        };
        try {
            store.commit({
                requestId: req.requestId,
                expect: { tickets, jade, shards },
                ticketsDelta: -breakdown.ticketsUsed, jadeDelta: -breakdown.jadeUsed, shardsDelta: shardsGained,
                cardStars: stars, pity: rolled.next, receipt,
            });
        } catch (e) {
            // commit 保證全不寫：沒扣款、沒回執，呼叫端可用同一編號重試
            return { status: 'failed', reason: e instanceof Error ? e.message : String(e) };
        }
        return { status: 'done', receipt, replayed: false };
    }

    /** 碎片補教官升星（不能換 SSR）。升一星要幾碎片未設定時回 unavailable（未開放） */
    upgradeWithShards(req: { requestId: string; cardId: string }): InstructorShardUpgradeOutcome {
        if (!this.enabled) return { status: 'disabled' };
        const { store, rules } = this.deps;
        if (!req.requestId || !req.cardId) return { status: 'invalid', reason: 'requestId 與 cardId 必填' };
        const prior = store.getReceipt(req.requestId);
        if (prior) {
            if (prior.kind !== 'shardUpgrade' || prior.cardId !== req.cardId) return { status: 'invalid', reason: 'requestId 已用於不同的請求' };
            return { status: 'done', receipt: prior, replayed: true };
        }
        const costs = getShardUpgradeCosts(rules);
        if (!costs) return { status: 'unavailable' };
        const owned = store.getOwned(req.cardId);
        if (!owned) return { status: 'notOwned' };
        if (owned.star >= rules.star.maxStar) return { status: 'maxStar' };
        const need = costs[owned.star];
        const have = normalizeBalance(store.getShards());
        if (have < need) return { status: 'insufficientShards', need, have };
        const receipt: InstructorUpgradeReceipt = {
            kind: 'shardUpgrade', requestId: req.requestId, cardId: req.cardId,
            starBefore: owned.star, starAfter: owned.star + 1, shardsSpent: need,
        };
        try {
            store.commit({
                requestId: req.requestId,
                expect: { tickets: normalizeBalance(store.getTickets()), jade: normalizeBalance(store.getJade()), shards: have },
                ticketsDelta: 0, jadeDelta: 0, shardsDelta: -need,
                cardStars: { [req.cardId]: owned.star + 1 }, pity: store.getPity(), receipt,
            });
        } catch (e) {
            return { status: 'failed', reason: e instanceof Error ? e.message : String(e) };
        }
        return { status: 'done', receipt, replayed: false };
    }

    private breakdownOf(plan: PullCostPlan): InstructorCostBreakdown {
        return { pulls: plan.pulls, ticketsUsed: plan.ticketsUsed, jadeUsed: plan.jadeUsed, jadePerPull: this.deps.rules.cost.jadePerPull };
    }
}

// ── 記憶體實作（測試與離線試跑；正式遊戲由宿主用存檔實作 IInstructorGachaStore）──

export interface InMemoryInstructorState {
    tickets: number;
    jade: number;
    shards: number;
    owned: Record<string, { star: number }>;
    pity: InstructorPityState;
}

export class InMemoryInstructorGachaStore implements IInstructorGachaStore {
    private state: InMemoryInstructorState;
    private receipts = new Map<string, InstructorGachaReceipt>();
    /** 測試用：下一次 commit 丟錯（模擬寫入失敗） */
    failNextCommit = false;

    constructor(initial: Partial<InMemoryInstructorState> = {}) {
        this.state = {
            tickets: initial.tickets ?? 0, jade: initial.jade ?? 0, shards: initial.shards ?? 0,
            owned: JSON.parse(JSON.stringify(initial.owned ?? {})), pity: { ...(initial.pity ?? { pullsSinceTop: 0 }) },
        };
    }

    getTickets(): number { return this.state.tickets; }
    getJade(): number { return this.state.jade; }
    getShards(): number { return this.state.shards; }
    getOwned(cardId: string): { star: number } | null { const o = this.state.owned[cardId]; return o ? { star: o.star } : null; }
    getPity(): InstructorPityState { return { ...this.state.pity }; }
    getReceipt(requestId: string): InstructorGachaReceipt | null { return this.receipts.get(requestId) ?? null; }
    snapshot(): InMemoryInstructorState { return JSON.parse(JSON.stringify(this.state)) as InMemoryInstructorState; }
    receiptCount(): number { return this.receipts.size; }
    /** 測試用：模擬確認之後餘額被別處改動 */
    setBalances(b: { tickets?: number; jade?: number; shards?: number }): void {
        if (b.tickets !== undefined) this.state.tickets = b.tickets;
        if (b.jade !== undefined) this.state.jade = b.jade;
        if (b.shards !== undefined) this.state.shards = b.shards;
    }

    commit(tx: InstructorGachaCommit): void {
        if (this.failNextCommit) { this.failNextCommit = false; throw new Error('寫入失敗（模擬）'); }
        const s = this.state;
        // 比對與扣款一律用正規化後的餘額（壞檔的小數、負數與服務讀到的一致，不會永遠卡在「餘額已變動」）
        const base = { tickets: normalizeBalance(s.tickets), jade: normalizeBalance(s.jade), shards: normalizeBalance(s.shards) };
        if (base.tickets !== tx.expect.tickets || base.jade !== tx.expect.jade || base.shards !== tx.expect.shards) throw new Error('餘額已變動');
        const next: InMemoryInstructorState = JSON.parse(JSON.stringify(s)) as InMemoryInstructorState;
        next.tickets = base.tickets + tx.ticketsDelta; next.jade = base.jade + tx.jadeDelta; next.shards = base.shards + tx.shardsDelta;
        if (next.tickets < 0 || next.jade < 0 || next.shards < 0) throw new Error('餘額不足');
        for (const [id, star] of Object.entries(tx.cardStars)) next.owned[id] = { star };
        next.pity = { ...tx.pity };
        // 全部算完才一次換上（失敗不留半套）
        this.state = next;
        this.receipts.set(tx.requestId, tx.receipt);
    }
}

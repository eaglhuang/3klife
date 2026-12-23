// @spec-source → docs/academy-instructor-card-spec.md；PROG-2-12615
/**
 * InstructorGachaRules — 教官卡抽卡規則模型（純函式，不依賴 cc、不碰存檔）。
 *
 * 所有數值來自 instructor-gacha-rules.json（一抽 150 靈玉等已定案；機率與碎片數仍待PM定價）。
 * 靈玉餘額、教官券數以參數傳入；本檔不讀不寫存檔欄位。亂數以注入的 rng() 取得（0 <= x < 1），方便重現。
 */
import type { InstructorCardEntry, InstructorRarity } from './InstructorCardCatalog';
import { INSTRUCTOR_RARITY_ORDER, rarityRank } from './InstructorCardCatalog';

export interface InstructorGachaRules {
    schema: string;
    pool: string;
    pullCount: { single: number; ten: number };
    /** jadePerPull＝單抽靈玉；jadeTen＝十連靈玉（使用者 12/22 定案 1350） */
    cost: { ticketItem: string; ticketPerPull: number; jadePerPull: number; jadeTen: number };
    rates: Record<InstructorRarity, number>;
    pity: { hardPity: number; hardPityRarity: InstructorRarity; tenPullMinRarity: InstructorRarity };
    star: { maxStar: number; starPerDuplicate: number; shardsOnMaxDuplicate: Record<InstructorRarity, number> };
    textKeys: Record<string, string>;
}

// ── 費用 ──────────────────────────────────────────────

export interface PullCostPlan {
    pulls: number;
    ticketsUsed: number;
    ticketPulls: number;
    jadePulls: number;
    /** 靈玉部分的應付金額（報價；買不起也會填，供顯示「要多少」） */
    jadeNeed: number;
    /** 實際扣的靈玉（買不起時為 0） */
    jadeUsed: number;
    /** 靈玉也不夠時缺多少（0＝買得起） */
    jadeShortage: number;
    affordable: boolean;
}

/**
 * 每一抽要付的靈玉（暫定，待總PM 確認）：
 * 十連（pullCount.ten）每一抽＝十連價 jadeTen ÷ 10＝135（jadeTen 須可整除，程式算出不另存）；其餘（單抽）每抽 jadePerPull＝150。
 * 十連混券：用 k 張券收 (10−k)×135，所以 1350、1215、1080…135、0。不照紅顏池（紅顏池用 1 張券時靈玉仍收 1350，券等於白用）。
 */
export function jadePerPullFor(requestPulls: number, rules: InstructorGachaRules): number {
    if (requestPulls === rules.pullCount.ten) return rules.cost.jadeTen / rules.pullCount.ten;
    return rules.cost.jadePerPull;
}

/** 靈玉報價（唯一來源）：n 抽（單獨一次請求）要付的靈玉，n＝10 為十連價。確認視窗、餘額不足、機率說明頁、扣款都經這裡或 planPullCost。 */
export function jadePriceOf(n: number, rules: InstructorGachaRules): number {
    const pulls = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
    return pulls * jadePerPullFor(pulls, rules);
}

/**
 * 算抽 pulls 次的費用：教官券先抵（每張一抽），剩下的抽數用靈玉（jadePerPullFor 報價）；
 * 靈玉不夠則 affordable=false，ticketsUsed、jadeUsed 皆為 0（不扣任何東西，扣款由呼叫端做）。
 */
export function planPullCost(pulls: number, tickets: number, jade: number, rules: InstructorGachaRules): PullCostPlan {
    const perTicket = Math.max(1, rules.cost.ticketPerPull);
    const ticketPulls = Math.min(pulls, Math.floor(Math.max(0, tickets) / perTicket));
    const jadePulls = pulls - ticketPulls;
    const jadeNeed = jadePulls * jadePerPullFor(pulls, rules);
    const jadeShortage = Math.max(0, jadeNeed - Math.max(0, jade));
    const affordable = jadeShortage === 0;
    return {
        pulls, ticketPulls, jadePulls, jadeNeed,
        ticketsUsed: affordable ? ticketPulls * perTicket : 0,
        jadeUsed: affordable ? jadeNeed : 0,
        jadeShortage, affordable,
    };
}

// ── 天井與抽樣 ─────────────────────────────────────────

export interface InstructorPityState { pullsSinceTop: number }

export interface InstructorPullResult {
    cardId: string;
    rarity: InstructorRarity;
    /** 這一抽是否由天井強制 */
    byPity: boolean;
}

function rollRarity(rng: () => number, rates: Record<InstructorRarity, number>): InstructorRarity {
    let x = rng();
    for (const r of INSTRUCTOR_RARITY_ORDER) {
        x -= rates[r];
        if (x < 0) return r;
    }
    return INSTRUCTOR_RARITY_ORDER[INSTRUCTOR_RARITY_ORDER.length - 1];
}

function pickCard(rng: () => number, rarity: InstructorRarity, pool: InstructorCardEntry[]): InstructorCardEntry {
    const list = pool.filter((c) => c.rarity === rarity);
    if (list.length === 0) throw new Error(`教官池沒有 ${rarity} 卡`);
    return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

/** 單抽：第 hardPity 抽（pullsSinceTop 已累計 hardPity-1）必出天井稀有度；出天井稀有度（不論自然或天井）計數歸零 */
export function pullOnce(state: InstructorPityState, pool: InstructorCardEntry[], rules: InstructorGachaRules, rng: () => number, forceMinRarity?: InstructorRarity): { result: InstructorPullResult; next: InstructorPityState } {
    const count = state.pullsSinceTop + 1;
    const top = rules.pity.hardPityRarity;
    let rarity: InstructorRarity;
    let byPity = false;
    if (count >= rules.pity.hardPity) {
        rarity = top; byPity = true;
    } else {
        rarity = rollRarity(rng, rules.rates);
        if (forceMinRarity && rarityRank(rarity) < rarityRank(forceMinRarity)) rarity = forceMinRarity;
    }
    const card = pickCard(rng, rarity, pool);
    return {
        result: { cardId: card.cardId, rarity, byPity },
        next: { pullsSinceTop: rarity === top ? 0 : count },
    };
}

/** 連抽（十連）：前面各抽自然出；若整批沒有 tenPullMinRarity 以上，最後一抽提升到該稀有度 */
export function pullMany(n: number, state: InstructorPityState, pool: InstructorCardEntry[], rules: InstructorGachaRules, rng: () => number): { results: InstructorPullResult[]; next: InstructorPityState } {
    const results: InstructorPullResult[] = [];
    let cur = state;
    const minRank = rarityRank(rules.pity.tenPullMinRarity);
    for (let i = 0; i < n; i++) {
        const isLast = i === n - 1;
        const hasMin = results.some((r) => rarityRank(r.rarity) >= minRank);
        const force = n >= rules.pullCount.ten && isLast && !hasMin ? rules.pity.tenPullMinRarity : undefined;
        const { result, next } = pullOnce(cur, pool, rules, rng, force);
        results.push(result);
        cur = next;
    }
    return { results, next: cur };
}

/** 天井進度顯示用：還差幾抽必出 */
export function pullsUntilPity(state: InstructorPityState, rules: InstructorGachaRules): number {
    return Math.max(0, rules.pity.hardPity - state.pullsSinceTop);
}

// ── 重複卡：升星與碎片 ────────────────────────────────

export interface OwnedInstructorCard { star: number }

export interface DuplicateOutcome {
    /** 本次抽到是否為新卡（尚未擁有） */
    isNew: boolean;
    star: number;
    starGained: number;
    shardsGained: number;
}

/** 處理一次抽到：沒有→新卡 0 星；有且未滿星→升 starPerDuplicate（不超過 maxStar）；已滿星→轉碎片（依稀有度） */
export function applyPulledCard(owned: OwnedInstructorCard | null, rarity: InstructorRarity, rules: InstructorGachaRules): DuplicateOutcome {
    if (!owned) return { isNew: true, star: 0, starGained: 0, shardsGained: 0 };
    const max = rules.star.maxStar;
    if (owned.star >= max) {
        return { isNew: false, star: max, starGained: 0, shardsGained: rules.star.shardsOnMaxDuplicate[rarity] ?? 0 };
    }
    const star = Math.min(max, owned.star + rules.star.starPerDuplicate);
    return { isNew: false, star, starGained: star - owned.star, shardsGained: 0 };
}

// ── 機率公開 ──────────────────────────────────────────

export interface PublicRateView {
    titleKey: string;
    /** 公布的是基礎機率（不含天井）；單張機率＝該稀有度機率 ÷ 池內該稀有度張數（池內均等） */
    basis: 'base-no-pity';
    rows: Array<{ rarity: InstructorRarity; rate: number; percentText: string; rowKey: string; cardCount: number; perCardRate: number; perCardPercentText: string }>;
    totalRate: number;
    pityRule: { key: string; params: [number] };
    tenPullRule: { key: string; params: [InstructorRarity] };
    costRuleKey: string;
    duplicateRuleKey: string;
}

export function formatPercent(rate: number): string {
    return `${Math.round(rate * 100000) / 1000}%`;
}

/** 機率公開所需資料：各稀有度機率（由高到低）＋規則文字鍵與參數；畫面只管套文字，不寫任何數字 */
export function getPublicRateView(rules: InstructorGachaRules, pool: InstructorCardEntry[]): PublicRateView {
    const rows = INSTRUCTOR_RARITY_ORDER.map((rarity) => {
        const cardCount = pool.filter((c) => c.rarity === rarity).length;
        const perCardRate = cardCount > 0 ? rules.rates[rarity] / cardCount : 0;
        return {
            rarity, rate: rules.rates[rarity], percentText: formatPercent(rules.rates[rarity]), rowKey: rules.textKeys.rateRow,
            cardCount, perCardRate, perCardPercentText: formatPercent(perCardRate),
        };
    });
    return {
        basis: 'base-no-pity',
        titleKey: rules.textKeys.ratesTitle,
        rows,
        totalRate: rows.reduce((s, r) => s + r.rate, 0),
        pityRule: { key: rules.textKeys.pityRule, params: [rules.pity.hardPity] },
        tenPullRule: { key: rules.textKeys.tenPullRule, params: [rules.pity.tenPullMinRarity] },
        costRuleKey: rules.textKeys.costRule,
        duplicateRuleKey: rules.textKeys.duplicateRule,
    };
}

/** 規則自檢：機率加總 = 1、天井與星等為正；回傳錯誤列表（空＝通過） */
export function validateInstructorGachaRules(rules: InstructorGachaRules): string[] {
    const errors: string[] = [];
    const sum = INSTRUCTOR_RARITY_ORDER.reduce((s, r) => s + (rules.rates[r] ?? 0), 0);
    if (Math.abs(sum - 1) > 1e-9) errors.push(`機率加總 ${sum} ≠ 1`);
    for (const r of INSTRUCTOR_RARITY_ORDER) if (!(rules.rates[r] >= 0)) errors.push(`機率為負或缺：${r}`);
    if (!(rules.pity.hardPity >= 1)) errors.push('hardPity 必須 ≥ 1');
    if (!(rules.star.maxStar >= 1)) errors.push('maxStar 必須 ≥ 1');
    if (!(rules.cost.jadePerPull >= 0) || !(rules.cost.ticketPerPull >= 1)) errors.push('費用數字不合法');
    if (!Number.isInteger(rules.cost.jadeTen) || rules.cost.jadeTen < 0) errors.push('十連靈玉必須是非負整數');
    else if (rules.cost.jadeTen % rules.pullCount.ten !== 0) errors.push('十連靈玉必須能被十整除（每抽 = 十連價 ÷ 10）');
    if (!Number.isInteger(rules.cost.jadePerPull) || rules.cost.jadePerPull < 0) errors.push('單抽靈玉必須是非負整數');
    return errors;
}

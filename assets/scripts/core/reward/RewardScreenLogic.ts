/**
 * RewardScreenLogic — pure rules of the shared "you received something" screen. No cc dependency.
 *
 * Presentation only: every amount here was already credited by the caller. The screen never grants
 * or saves anything, so closing the game while it is open can neither lose nor repeat a reward.
 */
export const REWARD_RESOURCES = ['gold', 'grain', 'troops', 'silver', 'gems', 'morale', 'blindbox', 'knowledge'] as const;
export type RewardResource = typeof REWARD_RESOURCES[number];
export type RewardSource = 'daily_supply' | 'season_income' | 'mission' | 'outing'
    | 'dispatch' | 'daily_jade' | 'promotion' | 'tournament' | 'domestic' | 'festival' | 'practice' | 'makeup' | 'work' | 'exchange';
/** Where a reward without a general comes from: territory income and supplies use the yamen */
export type RewardPlace = 'yamen' | 'town';
export type RewardAmounts = Partial<Record<RewardResource, number>>;

export interface RewardArt {
    kind: 'general' | 'group' | RewardPlace;
    generalIds: readonly string[];
}

/** Affinity gained or lost with one general; `name` only changes the row's caption */
export interface RewardAffinity { generalId: string; delta: number; name?: string }

/** Small line under a resource row, e.g. where a bonus came from; `arg` fills the {0} of the text */
export interface RewardNote extends RewardText { arg?: string }

/**
 * A non-resource reward shown by name: a skill level-up or some products. Display only.
 * `iconKey` is a mission icon name or a sprite frame path under resources.
 */
export interface RewardGoods {
    kind: 'skill' | 'product';
    iconKey?: string;
    nameKey: string;
    /** 翻譯缺鍵時顯示的中文名（品項才有；沒有則用通用名） */
    nameZh?: string;
    /** 打工的武將名；有填時大字改寫「{0}的工錢」整句（工錢歸他自己，不入資源列） */
    who?: string;
    fromLevel?: number;
    toLevel?: number;
    count?: number;
}

export interface RewardNotice {
    sources: readonly RewardSource[];
    amounts: RewardAmounts;
    art: RewardArt;
    affinity?: readonly RewardAffinity[];
    notes?: Partial<Record<RewardResource, RewardNote>>;
    items?: readonly RewardGoods[];
    /** 選填評級（不傳不顯示）：大成功／還行／搞砸 */
    grade?: RewardGrade;
    /** 選填副標：呼叫端已翻好的一行台詞或小故事，畫面直接顯示、不再翻譯 */
    subtitle?: string;
    /** 選填：單一數值版型（重大共鳴）。沒有資源列，只呈現一個跳動的數值 */
    spotlight?: RewardSpotlight;
    /** 選填：還沒有插圖的藏品，插圖區改寫這行已翻好的名字（不畫場景） */
    artName?: string;
}

export type RewardGrade = 'great' | 'ok' | 'fail';

export interface RewardSpotlight {
    title: RewardText;
    line: RewardText;
    button: RewardText;
    amount: number;
    suffix: string;
}

const REWARD_GRADE: Readonly<Record<RewardGrade, RewardText>> = {
    great: { key: 'ui.reward.grade.great', zhTW: '大成功' },
    ok: { key: 'ui.reward.grade.ok', zhTW: '還行' },
    fail: { key: 'ui.reward.grade.fail', zhTW: '搞砸' },
};

/** 評級要顯示的文字；沒有評級回 null */
export function rewardGradeText(notice: RewardNotice): RewardText | null {
    return notice.grade ? REWARD_GRADE[notice.grade] : null;
}

/** 副標原樣回傳（已翻好）；沒有副標回 null */
export function rewardSubtitle(notice: RewardNotice): string | null {
    return notice.subtitle ? notice.subtitle : null;
}

/** One row of the screen; only resource rows reach the top bar. A goods row's amount is its count. */
export type RewardItem =
    | { res: RewardResource; amount: number }
    | { res: 'affinity'; amount: number; generalId: string; name?: string }
    | { res: 'item'; amount: number; goods: RewardGoods };

export type RewardResourceRow = Extract<RewardItem, { res: RewardResource }>;

export function isResourceRow(item: RewardItem): item is RewardResourceRow {
    return item.res !== 'affinity' && item.res !== 'item';
}

/** i18n key plus the zh-TW text shown until the translator adds the key */
export interface RewardText { key: string; zhTW: string }

export const REWARD_TEXT = {
    amount: { key: 'ui.reward.amount', zhTW: '+{0}' },
    amountLoss: { key: 'ui.reward.amount_loss', zhTW: '-{0}' },
    tapShow: { key: 'ui.reward.tap_show', zhTW: '點畫面任何地方，全部顯示' },
    tapCollect: { key: 'ui.reward.tap_collect', zhTW: '點畫面任何地方收下' },
    /** Merged screen that includes back-paid login rewards */
    sourceMergedMakeup: { key: 'ui.reward.source.merged_makeup', zhTW: '含補發先前漏掉的登入獎勵' },
    titleMerged: { key: 'ui.reward.title.merged', zhTW: '多筆收穫' },
    sourceMerged: { key: 'ui.reward.source.merged', zhTW: '這次的收穫一起送到了' },
    affinityOf: { key: 'ui.reward.affinity_of', zhTW: '{0}的好感' },
    skillLevels: { key: 'ui.reward.item.skill_levels', zhTW: 'Lv{0}→Lv{1}' },
    skillLevel: { key: 'ui.bresult.exp.level', zhTW: 'Lv{0}' },
    productCount: { key: 'ui.reward.item.product_count', zhTW: '×{0}' },
    /** 打工工錢整句；{0} 武將名、{1} 金額 */
    workWage: { key: 'ui.reward.item.work_wage', zhTW: '{0}的工錢 {1}，歸本人' },
    /** Shown while a goods name key has no translation */
    skillName: { key: 'battle.skill_source.tactic', zhTW: '戰法' },
    productName: { key: 'ui.reward.item.product', zhTW: '物品' },
} as const;

export const REWARD_TITLE: Readonly<Record<RewardSource, RewardText>> = {
    daily_supply: { key: 'ui.reward.title.daily_supply', zhTW: '每日補給' },
    season_income: { key: 'ui.reward.title.season_income', zhTW: '本季收入' },
    mission: { key: 'ui.reward.title.mission', zhTW: '任務獎勵' },
    outing: { key: 'ui.reward.title.outing', zhTW: '出巡所得' },
    dispatch: { key: 'ui.reward.title.dispatch', zhTW: '派遣回報' },
    daily_jade: { key: 'ui.reward.title.daily_jade', zhTW: '每日靈玉' },
    promotion: { key: 'ui.reward.title.promotion', zhTW: '官職晉升' },
    tournament: { key: 'ui.reward.title.tournament', zhTW: '賽季獎勵' },
    domestic: { key: 'ui.reward.title.domestic', zhTW: '內政成果' },
    festival: { key: 'ui.reward.title.festival', zhTW: '風華祭獎勵' },
    practice: { key: 'ui.reward.title.practice', zhTW: '練習成果' },
    makeup: { key: 'ui.reward.title.makeup', zhTW: '補發登入獎勵' },
    work: { key: 'ui.reward.title.work', zhTW: '打工所得' },
    exchange: { key: 'ui.reward.title.exchange', zhTW: '兌換完成' },
};
export const REWARD_SOURCE: Readonly<Record<RewardSource, RewardText>> = {
    daily_supply: { key: 'ui.reward.source.daily_supply', zhTW: '太守府今日撥給的補給' },
    season_income: { key: 'ui.reward.source.season_income', zhTW: '領地本季的營收' },
    mission: { key: 'ui.reward.source.mission', zhTW: '武將完成任務帶回' },
    outing: { key: 'ui.reward.source.outing', zhTW: '武將出巡帶回' },
    dispatch: { key: 'ui.reward.source.dispatch', zhTW: '派出的武將完工回來了' },
    daily_jade: { key: 'ui.reward.source.daily_jade', zhTW: '今日的靈玉送到了' },
    promotion: { key: 'ui.reward.source.promotion', zhTW: '朝廷的晉升賞賜' },
    exchange: { key: 'ui.reward.source.exchange', zhTW: '教官兌換到手' },
    tournament: { key: 'ui.reward.source.tournament', zhTW: '名將挑戰賽的賽季賞金' },
    domestic: { key: 'ui.reward.source.domestic', zhTW: '內政任務的收成' },
    festival: { key: 'ui.reward.source.festival', zhTW: '風華祭的收穫' },
    practice: { key: 'ui.reward.source.practice', zhTW: '這次練習的收穫' },
    makeup: { key: 'ui.reward.source.makeup', zhTW: '補發先前漏掉的登入獎勵' },
    work: { key: 'ui.reward.source.work', zhTW: '武將打工賺到的' },
};
export const REWARD_NAME: Readonly<Record<Exclude<RewardItem['res'], 'item'>, RewardText>> = {
    gold: { key: 'ui.reward.res.gold', zhTW: '黃金' },
    grain: { key: 'ui.reward.res.grain', zhTW: '糧草' },
    troops: { key: 'ui.reward.res.troops', zhTW: '城市兵源' },
    silver: { key: 'ui.reward.res.silver', zhTW: '銀兩' },
    gems: { key: 'ui.reward.res.gems', zhTW: '靈玉' },
    morale: { key: 'ui.reward.res.morale', zhTW: '民心' },
    blindbox: { key: 'ui.reward.res.blindbox', zhTW: '盲盒' },
    knowledge: { key: 'ui.reward.res.knowledge', zhTW: '學識點' },
    affinity: { key: 'ui.reward.res.affinity', zhTW: '好感' },
};

/** Among resources only morale can be lost; the others drop negative amounts */
const shownAmount = (res: RewardResource, value: number | undefined): number => {
    if (value === undefined || !Number.isFinite(value)) return 0;
    const whole = Math.trunc(value);
    return res === 'morale' || whole > 0 ? whole : 0;
};

/** One entry per general in first-seen order; changes that cancel out are dropped */
function sumAffinity(list: readonly RewardAffinity[]): RewardAffinity[] {
    const byId = new Map<string, RewardAffinity>();
    for (const { generalId, delta, name } of list) {
        if (!generalId || !Number.isFinite(delta)) continue;
        const held = byId.get(generalId);
        byId.set(generalId, { generalId, delta: (held?.delta ?? 0) + Math.trunc(delta), name: name ?? held?.name });
    }
    return Array.from(byId.values()).filter((entry) => entry.delta !== 0);
}

const wholeLevel = (value: number | undefined): number | undefined =>
    value !== undefined && Number.isFinite(value) ? Math.trunc(value) : undefined;

const pickLevel = (a: number | undefined, b: number | undefined, pick: (x: number, y: number) => number): number | undefined =>
    a === undefined ? b : b === undefined ? a : pick(a, b);

/** One entry per kind and name: product counts add up, a skill keeps its whole climb */
export function mergeRewardGoods(list: readonly RewardGoods[]): RewardGoods[] {
    const byKey = new Map<string, RewardGoods>();
    for (const goods of list) {
        if (!goods.nameKey) continue;
        const count = goods.kind === 'product' ? Math.trunc(goods.count ?? 1) : undefined;
        if (count !== undefined && !(count > 0)) continue;
        // 不同武將的工錢不可併成一列
        const who = goods.who;
        const key = `${goods.kind}:${goods.nameKey}:${who ?? ''}`;
        const held = byKey.get(key);
        const next: RewardGoods = { kind: goods.kind, nameKey: goods.nameKey };
        const nameZh = goods.nameZh ?? held?.nameZh;
        if (nameZh) next.nameZh = nameZh;
        if (who) next.who = who;
        const iconKey = goods.iconKey ?? held?.iconKey;
        if (iconKey) next.iconKey = iconKey;
        if (count !== undefined) next.count = (held?.count ?? 0) + count;
        else {
            const from = pickLevel(held?.fromLevel, wholeLevel(goods.fromLevel), Math.min);
            const to = pickLevel(held?.toLevel, wholeLevel(goods.toLevel), Math.max);
            if (from !== undefined) next.fromLevel = from;
            if (to !== undefined) next.toLevel = to;
        }
        byKey.set(key, next);
    }
    return Array.from(byKey.values());
}

/** Resource rows in a fixed order, then goods, then one affinity row per general; empty amounts are dropped */
export function rewardItems(
    amounts: Readonly<RewardAmounts>, affinity: readonly RewardAffinity[] = [], goods: readonly RewardGoods[] = [],
): RewardItem[] {
    const rows: RewardItem[] = REWARD_RESOURCES.map((res) => ({ res, amount: shownAmount(res, amounts[res]) })).filter((item) => item.amount !== 0);
    for (const entry of mergeRewardGoods(goods)) rows.push({ res: 'item', amount: entry.count ?? 0, goods: entry });
    for (const { generalId, delta, name } of sumAffinity(affinity)) rows.push({ res: 'affinity', amount: delta, generalId, name });
    return rows;
}

/** What a domestic task credited, by its output resource; fame has no reward row */
export function domesticRewardAmounts(resource: string | undefined, granted: number): RewardAmounts {
    if (resource === 'food') return { grain: granted };
    if (resource === 'gold') return { gold: granted };
    return resource === 'cityTroops' ? { troops: granted } : {};
}

/** Generals win over places: one portrait for one general, a group for several */
export function pickRewardArt(generalIds: readonly string[], place: RewardPlace): RewardArt {
    const ids = Array.from(new Set(generalIds.filter((id) => id.length > 0)));
    if (ids.length === 0) return { kind: place, generalIds: [] };
    return { kind: ids.length === 1 ? 'general' : 'group', generalIds: ids };
}

/** A notice with nothing to show is not worth a screen */
export function rewardNotice(
    source: RewardSource, amounts: Readonly<RewardAmounts>, generalIds: readonly string[] = [], place: RewardPlace = 'town',
    affinity: readonly RewardAffinity[] = [], notes?: RewardNotice['notes'], items: readonly RewardGoods[] = [],
): RewardNotice | null {
    if (rewardItems(amounts, affinity, items).length === 0) return null;
    const goods = mergeRewardGoods(items);
    return {
        sources: [source], amounts: { ...amounts }, art: pickRewardArt(generalIds, place), affinity: sumAffinity(affinity),
        ...(notes ? { notes: { ...notes } } : {}),
        ...(goods.length > 0 ? { items: goods } : {}),
    };
}

/**
 * 打工領獎：工錢歸打工的武將本人，所以只列物品列，不動任何資源列（頂欄不加錢）。
 * 金額由呼叫端入帳（這裡只顯示）；金額不是正數回 null。
 */
export function workWageNotice(
    generalId: string, name: string, wage: number, extra: { grade?: RewardGrade; subtitle?: string; familySilver?: boolean } = {},
): RewardNotice | null {
    // 行會雜差付的是家族銀兩，列成銀兩收入，不寫「歸本人」
    const notice = extra.familySilver
        ? rewardNotice('work', { silver: wage }, [generalId], 'town')
        : rewardNotice('work', {}, [generalId], 'town', [], undefined,
            [{ kind: 'product', nameKey: 'ui.reward.item.work_label', nameZh: '打工工錢', who: name, count: wage }]);
    if (!notice) return null;
    return {
        ...notice,
        ...(extra.grade ? { grade: extra.grade } : {}),
        ...(extra.subtitle ? { subtitle: extra.subtitle } : {}),
    };
}

/** Back-paid login rewards as one screen; mentor tickets have no resource row, so they show as goods */
export function loginMakeupNotice(gems: number, tickets: number): RewardNotice | null {
    return rewardNotice('makeup', { gems }, [], 'town', [], undefined,
        [{ kind: 'product', nameKey: 'item.name.mentorTickets', nameZh: '教官券', count: tickets }]);
}

/** Lobby wiring of the back-pay event; returns the unsubscribe function */
export function bindLoginMakeupReward(
    events: { on(name: string, handler: (payload: { gems: number; tickets: number }) => void): () => void },
    eventName: string, show: (notice: RewardNotice | null) => void,
): () => void {
    return events.on(eventName, (payload) => show(loginMakeupNotice(payload.gems, payload.tickets)));
}

export function mergeRewardNotices(a: RewardNotice, b: RewardNotice): RewardNotice {
    const amounts: RewardAmounts = {};
    for (const res of REWARD_RESOURCES) {
        const sum = shownAmount(res, a.amounts[res]) + shownAmount(res, b.amounts[res]);
        if (sum !== 0) amounts[res] = sum;
    }
    const place: RewardPlace = a.art.kind === 'yamen' || b.art.kind === 'yamen' ? 'yamen' : 'town';
    const goods = mergeRewardGoods([...(a.items ?? []), ...(b.items ?? [])]);
    return {
        sources: Array.from(new Set([...a.sources, ...b.sources])),
        amounts,
        art: pickRewardArt([...a.art.generalIds, ...b.art.generalIds], place),
        affinity: sumAffinity([...(a.affinity ?? []), ...(b.affinity ?? [])]),
        ...(a.notes || b.notes ? { notes: { ...b.notes, ...a.notes } } : {}),
        ...(goods.length > 0 ? { items: goods } : {}),
    };
}

export function rewardTitle(notice: RewardNotice): RewardText {
    return notice.sources.length === 1 ? REWARD_TITLE[notice.sources[0]] : REWARD_TEXT.titleMerged;
}

export function rewardSourceText(notice: RewardNotice): RewardText {
    if (notice.sources.length === 1) return REWARD_SOURCE[notice.sources[0]];
    return notice.sources.indexOf('makeup') >= 0 ? REWARD_TEXT.sourceMergedMakeup : REWARD_TEXT.sourceMerged;
}

export type RewardPhase = 'idle' | 'animating' | 'ready' | 'collecting';
export type RewardTap = 'finish' | 'collect' | 'ignore';

/**
 * Queue, merge and two-tap rule. Notices that arrive before the player collects join the open one;
 * those arriving while numbers are still flying wait for the next screen.
 */
export class RewardFlow {
    private _phase: RewardPhase = 'idle';
    private _current: RewardNotice | null = null;
    private _next: RewardNotice | null = null;

    get phase(): RewardPhase { return this._phase; }
    get current(): RewardNotice | null { return this._current; }

    /** true: the screen must (re)draw and replay its animation */
    push(notice: RewardNotice): boolean {
        if (this._phase === 'collecting') {
            this._next = this._next ? mergeRewardNotices(this._next, notice) : notice;
            return false;
        }
        this._current = this._current ? mergeRewardNotices(this._current, notice) : notice;
        this._phase = 'animating';
        return true;
    }

    animationDone(): void {
        if (this._phase === 'animating') this._phase = 'ready';
    }

    tap(): RewardTap {
        if (this._phase === 'animating') {
            this._phase = 'ready';
            return 'finish';
        }
        if (this._phase !== 'ready') return 'ignore';
        this._phase = 'collecting';
        return 'collect';
    }

    /** Numbers have landed; true when another notice is waiting to be drawn */
    collected(): boolean {
        if (this._phase !== 'collecting') return false;
        this._current = this._next;
        this._next = null;
        this._phase = this._current ? 'animating' : 'idle';
        return this._current !== null;
    }

    reset(): void {
        this._phase = 'idle';
        this._current = null;
        this._next = null;
    }
}

/**
 * Display-only offset for the top resource bar: shows the value from before the reward until its
 * numbers land. The real balance is never touched.
 */
export class RewardHold {
    private readonly _held = new Map<RewardResource, number>();

    hold(amounts: Readonly<RewardAmounts>): void {
        for (const item of rewardItems(amounts)) {
            if (isResourceRow(item)) this._held.set(item.res, (this._held.get(item.res) ?? 0) + item.amount);
        }
    }

    release(res: RewardResource, amount: number): void {
        const held = this._held.get(res) ?? 0;
        const left = held - amount;
        // A held loss is negative; either way the hold ends once it reaches or passes zero
        if (held > 0 ? left > 0 : left < 0) this._held.set(res, left);
        else this._held.delete(res);
    }

    shown(res: RewardResource, actual: number): number {
        return Math.max(0, actual - Math.round(this._held.get(res) ?? 0));
    }

    clear(): void { this._held.clear(); }
}

/** Someone who wants to put a reward screen up; a dead owner loses its turn */
export interface RewardStageOwner { alive(): boolean }

/**
 * Lets only one reward screen be visible at a time, whoever owns it. Later owners wait their turn
 * in arrival order and are opened when the holder leaves.
 */
export class RewardStage {
    private _holder: RewardStageOwner | null = null;
    private _waiting: Array<{ owner: RewardStageOwner; open: () => void }> = [];

    /** Opens now when the stage is free or already the owner's, otherwise later */
    take(owner: RewardStageOwner, open: () => void): void {
        if (this._holder === owner) {
            open();
            return;
        }
        if (!this._waiting.some((turn) => turn.owner === owner)) this._waiting.push({ owner, open });
        this._advance();
    }

    /** Gives up the stage or the place in line */
    leave(owner: RewardStageOwner): void {
        this._waiting = this._waiting.filter((turn) => turn.owner !== owner);
        if (this._holder === owner) this._holder = null;
        this._advance();
    }

    private _advance(): void {
        if (this._holder?.alive()) return;
        this._holder = null;
        const next = this._waiting.shift();
        if (!next) return;
        if (!next.owner.alive()) {
            this._advance();
            return;
        }
        this._holder = next.owner;
        next.open();
    }
}

export const rewardStage = new RewardStage();

/** Part of `total` that has landed at progress p (0..1), eased out; integer and exact at both ends */
export function rolledAmount(total: number, p: number): number {
    const t = Math.min(1, Math.max(0, p));
    return Math.round(total * (1 - (1 - t) * (1 - t)));
}

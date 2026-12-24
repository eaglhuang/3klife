/**
 * RewardScreenLogic — pure rules of the shared "you received something" screen. No cc dependency.
 *
 * Presentation only: every amount here was already credited by the caller. The screen never grants
 * or saves anything, so closing the game while it is open can neither lose nor repeat a reward.
 */
export const REWARD_RESOURCES = ['gold', 'grain', 'troops', 'silver', 'gems', 'morale', 'blindbox'] as const;
export type RewardResource = typeof REWARD_RESOURCES[number];
export type RewardSource = 'daily_supply' | 'season_income' | 'mission' | 'outing'
    | 'dispatch' | 'daily_jade' | 'promotion' | 'tournament' | 'domestic';
/** Where a reward without a general comes from: territory income and supplies use the yamen */
export type RewardPlace = 'yamen' | 'town';
export type RewardAmounts = Partial<Record<RewardResource, number>>;

export interface RewardArt {
    kind: 'general' | 'group' | RewardPlace;
    generalIds: readonly string[];
}

export interface RewardNotice {
    sources: readonly RewardSource[];
    amounts: RewardAmounts;
    art: RewardArt;
}

export interface RewardItem { res: RewardResource; amount: number }

/** i18n key plus the zh-TW text shown until the translator adds the key */
export interface RewardText { key: string; zhTW: string }

export const REWARD_TEXT = {
    amount: { key: 'ui.reward.amount', zhTW: '+{0}' },
    amountLoss: { key: 'ui.reward.amount_loss', zhTW: '-{0}' },
    tapShow: { key: 'ui.reward.tap_show', zhTW: '點畫面任何地方，全部顯示' },
    tapCollect: { key: 'ui.reward.tap_collect', zhTW: '點畫面任何地方收下' },
    titleMerged: { key: 'ui.reward.title.merged', zhTW: '多筆收穫' },
    sourceMerged: { key: 'ui.reward.source.merged', zhTW: '這次的收穫一起送到了' },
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
};
export const REWARD_SOURCE: Readonly<Record<RewardSource, RewardText>> = {
    daily_supply: { key: 'ui.reward.source.daily_supply', zhTW: '太守府今日撥給的補給' },
    season_income: { key: 'ui.reward.source.season_income', zhTW: '領地本季的營收' },
    mission: { key: 'ui.reward.source.mission', zhTW: '武將完成任務帶回' },
    outing: { key: 'ui.reward.source.outing', zhTW: '武將出巡帶回' },
    dispatch: { key: 'ui.reward.source.dispatch', zhTW: '派出的武將完工回來了' },
    daily_jade: { key: 'ui.reward.source.daily_jade', zhTW: '今日的靈玉送到了' },
    promotion: { key: 'ui.reward.source.promotion', zhTW: '朝廷的晉升賞賜' },
    tournament: { key: 'ui.reward.source.tournament', zhTW: '名將挑戰賽的賽季賞金' },
    domestic: { key: 'ui.reward.source.domestic', zhTW: '內政任務的收成' },
};
export const REWARD_NAME: Readonly<Record<RewardResource, RewardText>> = {
    gold: { key: 'ui.reward.res.gold', zhTW: '黃金' },
    grain: { key: 'ui.reward.res.grain', zhTW: '糧草' },
    troops: { key: 'ui.reward.res.troops', zhTW: '城市兵源' },
    silver: { key: 'ui.reward.res.silver', zhTW: '銀兩' },
    gems: { key: 'ui.reward.res.gems', zhTW: '靈玉' },
    morale: { key: 'ui.reward.res.morale', zhTW: '民心' },
    blindbox: { key: 'ui.reward.res.blindbox', zhTW: '盲盒' },
};

/** Only morale can be lost; every other resource drops negative amounts */
const shownAmount = (res: RewardResource, value: number | undefined): number => {
    if (value === undefined || !Number.isFinite(value)) return 0;
    const whole = Math.trunc(value);
    return res === 'morale' || whole > 0 ? whole : 0;
};

/** Rows in a fixed order; empty amounts are dropped */
export function rewardItems(amounts: Readonly<RewardAmounts>): RewardItem[] {
    return REWARD_RESOURCES.map((res) => ({ res, amount: shownAmount(res, amounts[res]) })).filter((item) => item.amount !== 0);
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
export function rewardNotice(source: RewardSource, amounts: Readonly<RewardAmounts>, generalIds: readonly string[] = [], place: RewardPlace = 'town'): RewardNotice | null {
    if (rewardItems(amounts).length === 0) return null;
    return { sources: [source], amounts: { ...amounts }, art: pickRewardArt(generalIds, place) };
}

export function mergeRewardNotices(a: RewardNotice, b: RewardNotice): RewardNotice {
    const amounts: RewardAmounts = {};
    for (const res of REWARD_RESOURCES) {
        const sum = shownAmount(res, a.amounts[res]) + shownAmount(res, b.amounts[res]);
        if (sum !== 0) amounts[res] = sum;
    }
    const place: RewardPlace = a.art.kind === 'yamen' || b.art.kind === 'yamen' ? 'yamen' : 'town';
    return {
        sources: Array.from(new Set([...a.sources, ...b.sources])),
        amounts,
        art: pickRewardArt([...a.art.generalIds, ...b.art.generalIds], place),
    };
}

export function rewardTitle(notice: RewardNotice): RewardText {
    return notice.sources.length === 1 ? REWARD_TITLE[notice.sources[0]] : REWARD_TEXT.titleMerged;
}

export function rewardSourceText(notice: RewardNotice): RewardText {
    return notice.sources.length === 1 ? REWARD_SOURCE[notice.sources[0]] : REWARD_TEXT.sourceMerged;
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
        for (const item of rewardItems(amounts)) this._held.set(item.res, (this._held.get(item.res) ?? 0) + item.amount);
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

/** Part of `total` that has landed at progress p (0..1), eased out; integer and exact at both ends */
export function rolledAmount(total: number, p: number): number {
    const t = Math.min(1, Math.max(0, p));
    return Math.round(total * (1 - (1 - t) * (1 - t)));
}

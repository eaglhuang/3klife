// @spec-source → 外交盟軍援兵規格 §5.9 送禮換答應率（12/09 裁決；數值暫定）
/**
 * AllyGiftBoost — 請援時附禮對盟友答應率的加成（純邏輯，不依賴 cc）。
 *
 * - 附禮對象是君主（國家層），不是武將；不依賴送禮系統 #3679。
 * - 加成依禮物喜好：like +0.10、neutral +0.05、dislike −0.02（JSON 可調）。
 * - 個性小幅修正（§5.9，12/10 PM 裁決）：貪財 greed ≥ 70 時正向加成 ×1.3；重信 honor ≥ 80 時正向加成 ×0.7（不收禮也會幫）。只作用於正向加成。
 * - 上限：單一盟友一季內的總加成夾在 [termFloor, termCap]。
 * - 有效期：只在附禮當季生效（durationSeasons = 1）；過季自動失效。
 * - 待定：附禮先掛在 pending，AllyAidDecision 擲完骰後呼叫 settleAllyGift：
 *   答應 → 禮物消耗；拒絕 → 禮物退還。
 *
 * 數值在 assets/resources/data/world-stage/ally-gift-boost-tuning.json。
 * AllyAidDecision 尚未合併，這裡定義 AllyGiftTermReader 小介面，合併後改為讀它。
 */
import tuningJson from '../../../../resources/data/world-stage/ally-gift-boost-tuning.json';

export type AllyGiftTone = 'like' | 'neutral' | 'dislike';

export interface AllyGiftTuning {
    readonly schemaVersion: number;
    readonly toneTerm: Readonly<Record<AllyGiftTone, number>>;
    readonly termCap: number;
    readonly termFloor: number;
    readonly durationSeasons: number;
    readonly greedThreshold: number;
    /** 百分比整數，130 = ×1.3 */
    readonly greedMultPct: number;
    readonly honorThreshold: number;
    /** 百分比整數，70 = ×0.7 */
    readonly honorMultPct: number;
}

/** 一件掛在請援上、尚未結算的禮物。 */
export interface AllyGiftPending {
    readonly nationId: string;
    readonly season: number;
    readonly tone: AllyGiftTone;
    /** 附禮當下已算好的加成（含個性修正，未夾上限） */
    readonly term: number;
}

export interface AllyGiftState {
    readonly pending: readonly AllyGiftPending[];
}

export interface AllyGiftPersonality {
    readonly greed: number;
    readonly honor: number;
}

/** AllyAidDecision 讀取答應率加成用的小介面（AllyAidDecision 合併後改接它）。 */
export interface AllyGiftTermReader {
    /** 回傳該盟友在 season 當季的 giftTerm（已夾上限與下限）。 */
    giftTermFor(nationId: string, season: number): number;
}

export const EMPTY_ALLY_GIFT_STATE: AllyGiftState = { pending: [] };

export function allyGiftTuning(): AllyGiftTuning {
    return tuningJson as AllyGiftTuning;
}

function round4(value: number): number {
    return Math.round(value * 10000) / 10000;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/**
 * 單件禮物的加成（未夾總上限）。
 * 個性修正只放大正向加成；dislike 的負值不受個性影響。
 */
export function computeAllyGiftTerm(tone: AllyGiftTone, personality: AllyGiftPersonality): number {
    const tuning = allyGiftTuning();
    let term = tuning.toneTerm[tone];
    if (term > 0) {
        if (personality.greed >= tuning.greedThreshold) term = term * tuning.greedMultPct / 100;
        if (personality.honor >= tuning.honorThreshold) term = term * tuning.honorMultPct / 100;
    }
    return round4(term);
}

/** 附一件禮物到請援上（回傳新狀態；不修改傳入的 state）。 */
export function attachAllyGift(
    state: AllyGiftState,
    input: { nationId: string; season: number; tone: AllyGiftTone; personality: AllyGiftPersonality },
): AllyGiftState {
    const pending: AllyGiftPending = {
        nationId: input.nationId,
        season: input.season,
        tone: input.tone,
        term: computeAllyGiftTerm(input.tone, input.personality),
    };
    return { pending: [...state.pending, pending] };
}

/** 該盟友在 season 當季的加成總和，夾在 [termFloor, termCap]。過季禮物不計。 */
export function allyGiftTermFor(state: AllyGiftState, nationId: string, season: number): number {
    const tuning = allyGiftTuning();
    let sum = 0;
    for (const gift of state.pending) {
        if (gift.nationId !== nationId) continue;
        if (!isActiveInSeason(gift, season, tuning)) continue;
        sum += gift.term;
    }
    return clamp(round4(sum), tuning.termFloor, tuning.termCap);
}

/** 以 state 實作 AllyGiftTermReader。 */
export function createAllyGiftTermReader(getState: () => AllyGiftState): AllyGiftTermReader {
    return {
        giftTermFor: (nationId, season) => allyGiftTermFor(getState(), nationId, season),
    };
}

/**
 * 擲骰結算後呼叫：移除該盟友當季的待定禮物。
 * accepted = true → 禮物消耗；false → 禮物退還（回傳在 refunded）。
 */
export function settleAllyGift(
    state: AllyGiftState,
    nationId: string,
    season: number,
    accepted: boolean,
): { state: AllyGiftState; refunded: readonly AllyGiftPending[] } {
    const settled = state.pending.filter(g => g.nationId === nationId && g.season === season);
    const rest = state.pending.filter(g => !(g.nationId === nationId && g.season === season));
    return {
        state: { pending: rest },
        refunded: accepted ? [] : settled,
    };
}

/** 移除已過季的禮物（季序推進時呼叫）。 */
export function pruneExpiredAllyGifts(state: AllyGiftState, currentSeason: number): AllyGiftState {
    const tuning = allyGiftTuning();
    return { pending: state.pending.filter(g => isActiveInSeason(g, currentSeason, tuning)) };
}

function isActiveInSeason(gift: AllyGiftPending, season: number, tuning: AllyGiftTuning): boolean {
    return season >= gift.season && season < gift.season + tuning.durationSeasons;
}

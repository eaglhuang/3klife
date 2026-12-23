// @spec-source → 生活圈美術方案-1220；PROG-2-12761
/**
 * LifeVenueFill — 進店補位挑人（純函式，不依賴 cc）
 *
 * 規則：
 *  - 進店那一刻才補：店內已有 n 位全身小人（n < 3）就補 3-n 位；已有 3 位以上不補。湊不到就少補。
 *  - 候選：有本人全身圖、不在大街、不在店裡、不被玩家指派到別家店、同時段沒被別家店先補走。
 *  - 排序：喜歡這家店（scoreScenes 分數）高者優先，再比好感，再用穩定雜湊（季＋時段＋店 id＋武將 id）決定。不用亂數。
 *  - 打烊的店（時段不在 openSlots）不補。
 *  - 同一時段、同一店再進：用記憶體快取（key＝季度序號＋時段序號），結果相同；時段改變就清空；不存檔。
 *  - 本檔只挑人、不動大街的人，所以大街人數不會因補位而減少。
 *
 * 候選來源：ui/life/StreetEntry.ts 的 buildStreetRoster（家臣＋城裡訪客）。
 */
import { scoreScenes } from '../../core/life/LifeSceneChooser';
import { seasonOfQuarter, slotOfSeq } from '../../core/life/LifeClock';
import type { LifeData, LifeFaction } from '../../core/life/types';

/** 店內至少要有幾位全身小人 */
export const VENUE_FILL_MIN = 3;

export interface VenueFillCandidate {
    /** 生活層武將 id（底線） */
    readonly id: string;
    readonly faction: LifeFaction;
    readonly intimacy: number;
    /** 有本人全身圖（pickVenueFigurePath 不為 null，不用替身圖） */
    readonly hasFigure: boolean;
}

export interface VenueFillInput {
    readonly data: LifeData;
    /** 季度序號（遊戲季度，1 起算） */
    readonly quarter: number;
    /** 時段序號（本季內從 0 起） */
    readonly slotSeq: number;
    readonly shopId: string;
    readonly candidates: readonly VenueFillCandidate[];
    /** 店裡已有的全身小人（真人，不含補位者） */
    readonly inShopFigureIds: readonly string[];
    /** 不可選的人：大街上的人、店裡其他人、玩家指派到別家店的人 */
    readonly busyIds: readonly string[];
}

/** 店在這個時段有沒有開門（openSlots 含該時段） */
export function isShopOpenAt(data: LifeData, shopId: string, slot: number): boolean {
    const scene = data.scenes.scenes.find((s) => s.id === shopId);
    return !!scene && scene.openSlots.indexOf(slot) >= 0;
}

/** FNV-1a 32 位雜湊（與 LifeClock 的 seed 同一算法，穩定可重現） */
export function venueFillHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/**
 * 挑出這次要補的人（不含快取）。回傳 id 陣列，長度 ≤ 2-n；店沒開或不需要補時回空陣列。
 * exclude 額外排除的人（例如同時段已被別家店補走的人）。
 */
export function pickVenueFill(input: VenueFillInput, exclude: readonly string[] = []): string[] {
    const slot = slotOfSeq(input.slotSeq);
    if (!isShopOpenAt(input.data, input.shopId, slot)) return [];
    const need = VENUE_FILL_MIN - input.inShopFigureIds.length;
    if (need <= 0) return [];

    const blocked = new Set<string>();
    input.busyIds.forEach((id) => blocked.add(id));
    input.inShopFigureIds.forEach((id) => blocked.add(id));
    exclude.forEach((id) => blocked.add(id));

    const season = String(seasonOfQuarter(input.quarter));
    const pool = input.candidates.filter((c) => c.hasFigure && !blocked.has(c.id));
    const ranked = pool.map((c) => {
        const scores = scoreScenes({ data: input.data, state: { generalId: c.id, faction: c.faction }, quarter: input.quarter, slotSeq: input.slotSeq });
        let score = 0;
        scores.forEach((s) => { if (s.sceneId === input.shopId) score = s.score; });
        return { id: c.id, score, intimacy: c.intimacy, hash: venueFillHash(`${season}|${slot}|${input.shopId}|${c.id}`) };
    });
    ranked.sort((a, b) => (b.score - a.score) || (b.intimacy - a.intimacy) || (a.hash - b.hash) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return ranked.slice(0, need).map((r) => r.id);
}

/** 補位快取：同一季＋時段內，每家店的補位名單 */
export interface VenueFillCache {
    slotKey: string;
    byShop: Record<string, string[]>;
}

export function createVenueFillCache(): VenueFillCache {
    return { slotKey: '', byShop: {} };
}

/** 清空快取（換時段或要重來時用） */
export function resetVenueFillCache(cache: VenueFillCache): void {
    cache.slotKey = '';
    cache.byShop = {};
}

/**
 * 進店時取補位名單（有快取就沿用，同時段重進結果相同）。
 * streetIds＝目前大街上的人，絕對不會被選。同時段其他店已補走的人也不選。
 */
export function venueFillOnEnter(
    cache: VenueFillCache,
    input: VenueFillInput,
    streetIds: readonly string[] = [],
    stillOk: (id: string, shopId: string) => boolean = () => true,
): string[] {
    const slot = slotOfSeq(input.slotSeq);
    const key = `${input.quarter}|${input.slotSeq}`; // 用累計序號，隔天同一時段不會沿用舊名單
    if (cache.slotKey !== key) {
        cache.slotKey = key;
        cache.byShop = {};
    }
    const need = VENUE_FILL_MIN - input.inShopFigureIds.length;
    if (need <= 0 || !isShopOpenAt(input.data, input.shopId, slot)) return [];
    // 快取只沿用「還屬於這家店」（沒被後備調走、沒被玩家指派）且不在店裡的人
    const cached = (cache.byShop[input.shopId] ?? []).filter((id) => input.inShopFigureIds.indexOf(id) < 0 && stillOk(id, input.shopId));
    if (cached.length >= need) return cached.slice(0, need);

    const claimed: string[] = [];
    Object.keys(cache.byShop).forEach((sid) => {
        if (sid !== input.shopId) cache.byShop[sid].forEach((id) => { if (stillOk(id, sid)) claimed.push(id); });
    });
    const ids = pickVenueFill(input, streetIds.concat(claimed));
    cache.byShop[input.shopId] = ids;
    return ids;
}

/** 後備來源：一家店與它目前屬於補位的人（依進店先後排序） */
export interface VenueBackfillSource {
    readonly shopId: string;
    readonly ids: readonly string[];
}

/**
 * 後備：候選用完時，依來源先後順序調人（先調最早那家），最多 need 位。
 * 回傳 { id, from }；from 是被調走的店。來源內的人由呼叫端確認仍屬於該店（玩家拖來的不放進來源）。
 */
export function pickBackfill(sources: readonly VenueBackfillSource[], need: number): { id: string; from: string }[] {
    const out: { id: string; from: string }[] = [];
    for (let i = 0; i < sources.length && out.length < need; i++) {
        const src = sources[i];
        for (let j = 0; j < src.ids.length && out.length < need; j++) out.push({ id: src.ids[j], from: src.shopId });
    }
    return out;
}

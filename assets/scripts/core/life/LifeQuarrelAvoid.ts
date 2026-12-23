/**
 * LifeQuarrelAvoid.ts — 吵架未和好的兩人在大街靠近時，要不要背身走開（純函式，不依賴 cc）。
 *
 * 判斷：這一對最近一件是 quarrel（之後沒有和好）就要避開；最近一件是 reconcile 或沒有紀錄就不避開。
 * 不決定動畫與位置，呼叫端自己處理背身與走開。
 */
import { lastPairEvents, type LifeStoryState } from './LifeStorySave';

/** 兩人吵架後還沒和好：最近一件是 quarrel */
export function quarrelUnresolvedBetween(story: LifeStoryState | null | undefined, a: string, b: string): boolean {
    if (!story || !a || !b || a === b) return false;
    const newest = lastPairEvents(story, a, b)[0];
    return !!newest && newest.kind === 'quarrel';
}

/** 兩人在大街靠近時是否各自背身走開（吵架未和好才是） */
export function shouldAvoidEachOther(story: LifeStoryState | null | undefined, a: string, b: string): boolean {
    return quarrelUnresolvedBetween(story, a, b);
}

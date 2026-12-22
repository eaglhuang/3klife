/**
 * ParadeAboutYou — 季末演出「和你有關」的判定與其餘事件摘要（純邏輯，不依賴 cc）。
 * 玩家的城、盟友、宿敵的事件逐一演；其他收成一行。沒給 AboutYouContext 時演出行為不變。
 */
import type { GradedEvent } from './SeasonShowTypes';

export interface AboutYouContext {
    /** 玩家勢力 id（GameSession 的 PLAYER_OWNER_ID，'player'） */
    readonly playerLordId: string;
    /** 玩家的城；沒給就由呼叫端用 cityOwner 推 */
    readonly playerCityIds?: readonly string[];
    /** 盟友勢力 id（rivals.nations 裡 relationTier === 'ally'） */
    readonly allyIds: readonly string[];
    /** 宿敵勢力 id（rivals.nations 裡 relationTier === 'nemesis'） */
    readonly rivalIds: readonly string[];
}

export type AboutYou = 'you' | 'ally' | 'rival';

/** 排序用：越大越前面 */
export const ABOUT_RANK: Readonly<Record<AboutYou, number>> = { you: 2, ally: 1, rival: 1 };
/** 一件都和你無關時，仍逐一演的筆數 */
export const KEEP_WHEN_NONE = 3;

let current: AboutYouContext | null = null;
/** 季末換季前由接線處設定；演出層開始時讀取。傳 null 清除。 */
export function setParadeAboutYou(ctx: AboutYouContext | null): void { current = ctx; }
export function getParadeAboutYou(): AboutYouContext | null { return current; }

/** 這則事件和玩家的關係；無關回 null。ownerOf 用來看事件城現在屬於誰。 */
export function aboutYouOf(
    e: GradedEvent['event'], ctx: AboutYouContext, ownerOf?: (cityId: string) => string | undefined,
): AboutYou | null {
    const actors = e.actorIds ?? [];
    const owner = e.cityId ? ownerOf?.(e.cityId) : undefined;
    if (e.involvesPlayer || actors.includes(ctx.playerLordId) || owner === ctx.playerLordId
        || (!!e.cityId && !!ctx.playerCityIds && ctx.playerCityIds.includes(e.cityId))) return 'you';
    const hit = (ids: readonly string[]): boolean => actors.some((a) => ids.includes(a)) || (!!owner && ids.includes(owner));
    if (hit(ctx.allyIds)) return 'ally';
    if (hit(ctx.rivalIds)) return 'rival';
    return null;
}

/** 摘要分類（顯示順序固定）：kind → 類別 */
export const SUMMARY_ORDER: readonly string[] = ['war', 'alliance', 'truce', 'trade', 'gift', 'diplomacy', 'disaster', 'good', 'other'];

export function summaryClassOf(kind: string): string {
    switch (kind) {
        case 'war': case 'city_attacked': case 'city_captured': case 'defection': case 'raid': case 'general_captured': return 'war';
        case 'alliance': case 'marriage': return 'alliance';
        case 'truce': case 'peace': return 'truce';
        case 'trade': return 'trade';
        case 'gift': return 'gift';
        case 'diplomacy': case 'summit': return 'diplomacy';
        case 'disaster': case 'unrest': case 'general_died': return 'disaster';
        case 'harvest': case 'festival': return 'good';
        default: return 'other';
    }
}

/** 「其餘諸侯：交戰 3、結盟 1、送禮 2」；沒有事件回 ''。 */
export function summarizeKinds(kinds: readonly string[], text: (key: string) => string): string {
    if (kinds.length === 0) return '';
    const count = new Map<string, number>();
    for (const k of kinds) count.set(summaryClassOf(k), (count.get(summaryClassOf(k)) ?? 0) + 1);
    const parts = SUMMARY_ORDER.filter((c) => count.has(c)).map((c) => `${text(`season_show.parade.sum.${c}`)} ${count.get(c)}`);
    return text('season_show.parade.summary').replace('{list}', parts.join('、'));
}

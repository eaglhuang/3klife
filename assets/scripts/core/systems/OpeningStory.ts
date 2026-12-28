/**
 * OpeningStory — 開場故事（?openingStory=1，預設關；純邏輯）。
 * 不加存檔欄位：女主角由存檔已有的 npcPlayerId 推算，進度看通關紀錄與 storyMeta.seen。
 * 這裡只決定「現在該演哪一步」與要用哪些翻譯鍵；台詞不寫在程式裡。六人約 15 歲，只有友情。
 */
import data from '../../../resources/data/opening-story.json';
import { previewSearch } from './PreviewUrl';

export const OPENING_STORY_STAGE_ID = 'yellow-turban-outskirts';

export type OpeningStep = 'rescued' | 'escaped' | 'invite' | 'upgrade' | 'letter';

export interface OpeningFacts {
    readonly clearedStageIds: readonly string[];
    /** 本季在黃巾關打輸過 */
    readonly lostOpeningBattle: boolean;
    /** 看過的步驟（storyMeta.seen） */
    seen(id: string): boolean;
    /** 女主角的邀約活動做完了 */
    readonly activityDone: boolean;
    /** 小鎮已升小城（C 線接上前由呼叫端給假資料） */
    readonly townUpgraded: boolean;
    /** 升級那天之後已經過了至少一個行動日 */
    readonly nextActionDayReached: boolean;
    /** 在名冊且在世的 id */
    readonly presentIds: readonly string[];
}

export interface OpeningEvent {
    readonly step: OpeningStep;
    /** storyMeta.seen 用的鍵 */
    readonly seenId: string;
    readonly heroineId: string;
    /** 這一步要播的翻譯鍵，依序 */
    readonly lineKeys: readonly string[];
    /** 在場的隊友 */
    readonly companionIds: readonly string[];
}

export function openingStoryFlagged(search: string = previewSearch()): boolean {
    return /[?&]openingStory=1(&|$)/.test(search);
}

/** 同一份存檔永遠是同一位 */
export function openingHeroineOf(playerId: string): string {
    let h = 2166136261;
    for (const c of Array.from(playerId)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return data.heroines[h % data.heroines.length].id;
}

export function openingActivitiesOf(heroineId: string): readonly string[] {
    return data.heroines.find((x) => x.id === heroineId)?.activities ?? [];
}

export const openingSeenId = (step: OpeningStep | 'rescue' | 'activity' | 'nextday'): string => `OPENING_${step}`;

const keys = (heroineId: string, part: string, count: number): string[] =>
    Array.from({ length: count }, (_, i) => `story.opening.${heroineId}.${part}.${i + 1}`);

/** 現在該演的一步；沒有就回 null。只回一步，演完由呼叫端記 seenId */
export function nextOpeningEvent(playerId: string, facts: OpeningFacts): OpeningEvent | null {
    const heroineId = openingHeroineOf(playerId);
    const companionIds = data.companions.filter((id) => facts.presentIds.includes(id));
    const event = (step: OpeningStep, seenId: string, lineKeys: string[]): OpeningEvent => ({ step, seenId, heroineId, lineKeys, companionIds });
    const won = facts.clearedStageIds.includes(OPENING_STORY_STAGE_ID);
    // 獲救與自己脫身共用一個 seen 鍵：只會發生其中一個
    if (!facts.seen(openingSeenId('rescue'))) {
        if (won) return event('rescued', openingSeenId('rescue'), keys(heroineId, 'rescued', 3));
        if (facts.lostOpeningBattle) return event('escaped', openingSeenId('rescue'), keys(heroineId, 'escaped', 3));
        return null;
    }
    if (!facts.seen(openingSeenId('invite'))) return event('invite', openingSeenId('invite'), keys(heroineId, 'invite', 2));
    if (!facts.activityDone || !facts.townUpgraded) return null;
    if (!facts.seen(openingSeenId('upgrade'))) {
        return event('upgrade', openingSeenId('upgrade'), companionIds.map((id) => `story.opening.upgrade.${id}`));
    }
    if (!facts.nextActionDayReached || facts.seen(openingSeenId('letter'))) return null;
    // 信只提真的發生過的事：打贏或脫身擇一，再加做過的活動與升城
    return event('letter', openingSeenId('letter'), [
        `story.opening.${heroineId}.letter.hello`,
        `story.opening.${heroineId}.letter.${won ? 'rescued' : 'escaped'}`,
        `story.opening.${heroineId}.letter.activity`,
        `story.opening.${heroineId}.letter.town`,
    ]);
}

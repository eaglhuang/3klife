/**
 * OpeningStory — 開場故事（?openingStory=1，預設關；純邏輯）。
 * 不加存檔欄位：女主角由存檔已有的 npcPlayerId 推算，進度看通關紀錄與 storyMeta.seen。
 * 這裡只決定「現在該演哪一步」與要用哪些翻譯鍵；台詞不寫在程式裡。六人約 15 歲，只有友情。
 */
import data from '../../../resources/data/opening-story.json';
import script from '../../../resources/data/opening-story-lines.json';
import { previewSearch } from './PreviewUrl';

export const OPENING_STORY_STAGE_ID = 'yellow-turban-outskirts';

export type OpeningStep = 'rescued' | 'escaped' | 'invite' | 'together' | 'ready' | 'upgrade' | 'letter';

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
    /** 城市經驗夠了、還沒按升級 */
    readonly townReady?: boolean;
    /** 升級那天之後已經過了至少一個行動日 */
    readonly nextActionDayReached: boolean;
    /** 在名冊且在世的 id */
    readonly presentIds: readonly string[];
    /** 主角（帶隊者）是女性：邀約、一起做事、來信用姊妹淘版 */
    readonly female?: boolean;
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

let abductedSource: () => string | null = () => null;

/** GameSession 建立時掛上；街上、對話挑人處用 isAbducted 排除被擄走的那位（名冊不動） */
export function setAbductedSource(source: () => string | null): void {
    abductedSource = source;
}

export const isAbducted = (id: string): boolean => abductedSource() === id;

export function openingStoryFlagged(search: string = previewSearch()): boolean {
    return /[?&]openingStory=1(&|$)/.test(search);
}

/** 同一份存檔永遠是同一位 */
export function openingHeroineOf(playerId: string): string {
    let h = 2166136261;
    for (const c of Array.from(playerId)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return data.heroines[h % data.heroines.length].id;
}

const LINES = script.lines as Readonly<Record<string, string>>;

/** 介面字（不是台詞） */
const UI_TEXT: Readonly<Record<string, string>> = { 'ui.opening.town_ready': '城市經驗滿了，可以升成小城', 'ui.opening.town_ready_gain': '升級後官職格變多；人口、金糧不會馬上變多' };

/** 台詞原文；還沒給的顯示佔位字 */
export const openingLineZh = (key: string): string => LINES[key] ?? UI_TEXT[key] ?? `【待台詞 ${key.replace('story.opening.', '')}】`;

/** 台詞裡的變數；稱呼還沒有來源，先用「主公」 */
export function openingLineVars(activitySkillId: string): Record<string, string> {
    const activity = `story.opening.lifeActivity.${activitySkillId}`;
    return {
        主角稱呼: '主公',
        rescueAction: openingLineZh('story.opening.rescueAction'),
        lifeActivity: openingLineZh(activity),
        cityUpgradeLook: openingLineZh('story.opening.cityUpgradeLook'),
    };
}

/** 完成邀約活動時把根據地經驗補到可升小城（總PM 裁定的開場獎勵；一局一次） */
export const openingFillsTownExp = (): boolean => data.activityBonus.enabled && data.activityBonus.fillToSmallTown;

export function openingActivitiesOf(heroineId: string): readonly string[] {
    return data.heroines.find((x) => x.id === heroineId)?.activities ?? [];
}

export const openingSeenId = (step: OpeningStep | 'rescue' | 'activity' | 'nextday' | 'ready' | 'bonus'): string => `OPENING_${step}`;

const keys = (heroineId: string, part: string, count: number): string[] =>
    Array.from({ length: count }, (_, i) => `story.opening.${heroineId}.${part}.${i + 1}`);

/** 現在該演的一步；沒有就回 null。只回一步，演完由呼叫端記 seenId */
export function nextOpeningEvent(playerId: string, facts: OpeningFacts): OpeningEvent | null {
    const heroineId = openingHeroineOf(playerId);
    const companionIds = data.companions.filter((id) => facts.presentIds.includes(id));
    const event = (step: OpeningStep, seenId: string, lineKeys: string[]): OpeningEvent => ({ step, seenId, heroineId, lineKeys, companionIds });
    const won = facts.clearedStageIds.includes(OPENING_STORY_STAGE_ID);
    const p = `story.opening.${heroineId}`;
    const g = facts.female ? 'f' : 'm';
    // 獲救與自己脫身共用一個 seen 鍵：只會發生其中一個
    if (!facts.seen(openingSeenId('rescue'))) {
        if (won) return event('rescued', openingSeenId('rescue'), keys(heroineId, 'rescued', 2));
        // 脫身版文案還沒給：先一句佔位
        if (facts.lostOpeningBattle) return event('escaped', openingSeenId('rescue'), keys(heroineId, 'escaped', 1));
        return null;
    }
    if (!facts.seen(openingSeenId('invite'))) return event('invite', openingSeenId('invite'), [`${p}.invite.1`, `${p}.invite.2.${g}`]);
    if (!facts.activityDone) return null;
    if (!facts.seen(openingSeenId('together'))) {
        return event('together', openingSeenId('together'), [`${p}.together.1`, `${p}.together.2`, `${p}.together.3.${g}`]);
    }
    // 經驗夠了才提醒按升級；不記看過，沒按下次進大廳再出
    if (!facts.townUpgraded) return facts.townReady ? event('ready', openingSeenId('ready'), ['ui.opening.town_ready', 'ui.opening.town_ready_gain']) : null;
    if (!facts.seen(openingSeenId('upgrade'))) {
        const cheers = companionIds.map((id) => `story.opening.upgrade.${id}.cheer`);
        const teases = companionIds.map((id) => `story.opening.upgrade.${id}.tease`);
        return event('upgrade', openingSeenId('upgrade'), [`${p}.upgrade.1`, ...cheers, ...teases]);
    }
    if (!facts.nextActionDayReached || facts.seen(openingSeenId('letter'))) return null;
    // 原文寫的是「你在村口解圍」，打輸脫身不能用：另一封還沒給，先佔位
    return event('letter', openingSeenId('letter'), [won ? `${p}.letter.body.${g}` : `${p}.letter.escaped`]);
}

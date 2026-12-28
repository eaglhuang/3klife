/**
 * OpeningStory — 開場故事（?openingStory=1，預設關；純邏輯）。
 * 不加存檔欄位：女主角由存檔已有的 npcPlayerId 推算，進度看通關紀錄與 storyMeta.seen。
 * 這裡只決定「現在該演哪一步」與要用哪些翻譯鍵；台詞不寫在程式裡。六人約 15 歲，只有友情。
 */
import data from '../../../resources/data/opening-story.json';
import script from '../../../resources/data/opening-story-lines.json';
import { previewSearch } from './PreviewUrl';
import type { StorySeenRecord } from '../../shared/story/StoryRules';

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
const UI_TEXT: Readonly<Record<string, string>> = { 'ui.opening.town_ready': '城市經驗滿了，可以升成小城' };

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

export const openingSeenId = (step: OpeningStep | 'rescue' | 'activity' | 'nextday' | 'ready' | 'bonus' | 'inviteDone'): string => `OPENING_${step}`;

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
    if (!facts.townUpgraded) return facts.townReady ? event('ready', openingSeenId('ready'), ['ui.opening.town_ready']) : null;
    if (!facts.seen(openingSeenId('upgrade'))) {
        const cheers = companionIds.map((id) => `story.opening.upgrade.${id}.cheer`);
        const teases = companionIds.map((id) => `story.opening.upgrade.${id}.tease`);
        return event('upgrade', openingSeenId('upgrade'), [`${p}.upgrade.1`, ...cheers, ...teases]);
    }
    if (!facts.nextActionDayReached || facts.seen(openingSeenId('letter'))) return null;
    // 原文寫的是「你在村口解圍」，打輸脫身不能用：另一封還沒給，先佔位
    return event('letter', openingSeenId('letter'), [won ? `${p}.letter.body.${g}` : `${p}.letter.escaped`]);
}

// ── 開場邀約小卡（PROG-2-12792）：純邏輯，不 import cc；不加存檔欄位 ──

export type InviteOutcome = 'rescued' | 'escaped';
export type InviteCardState = 'hidden' | 'shown' | 'gone';

/** 「前往」的場所 id（單一來源）：能玩豆腐的雜貨舖（life-city-map.xuchang.json，skills 含 tofu）。三位女主角都去這裡。 */
export const INVITE_VENUE_ID = 'mkt_grocery';

export interface InviteInput {
    /** openingStory 旗標（呼叫端傳 openingStoryFlagged()） */
    readonly flagOn: boolean;
    readonly playerId: string;
    /** null = 黃巾關還沒分勝負，邀約步還沒到 */
    readonly outcome: InviteOutcome | null;
    /** 邀約活動做完了（呼叫端用既有 facts.activityDone 推得） */
    readonly completed: boolean;
    /** 本次遊戲中按了關閉（不存檔；重開後會再出現） */
    readonly dismissed: boolean;
    /** 現在開著、且能玩豆腐的場所 id（呼叫端由 life-city-map 篩 status=open 且 skills 含 tofu）。空 = 沒有可去的店 */
    readonly openTofuVenueIds?: readonly string[];
    /** 玩家跳過邀約（店沒開、小遊戲也載不進）；預設 false */
    readonly skipped?: boolean;
    /** 已過城市升級步（呼叫端由 storyMeta.seen 的 openingSeenId('upgrade') 推得）；預設 false */
    readonly pastCityUpgrade?: boolean;
}

export interface InviteModel {
    readonly heroineId: string;
    readonly outcome: InviteOutcome | null;
    /** 獲救：既有 invite.1 / invite.2.m；脫身：單一句 escaped.1。一律中性版，不用 .f */
    readonly lineKeys: readonly string[];
    /** 女主角都是未成年：UI 顯示名字文字，不用立繪 */
    readonly avatarMode: 'name';
    /** 要去的場所；沒有開著的豆腐店時為 null（不顯示前往） */
    readonly venueId: string | null;
    readonly state: InviteCardState;
    readonly completed: boolean;
}

/** 勝負來源沿用 OpeningFacts；還沒分勝負回 null */
export function inviteOutcomeOf(facts: Pick<OpeningFacts, 'clearedStageIds' | 'lostOpeningBattle'>): InviteOutcome | null {
    if (facts.clearedStageIds.includes(OPENING_STORY_STAGE_ID)) return 'rescued';
    return facts.lostOpeningBattle ? 'escaped' : null;
}

function inviteLineKeys(heroineId: string, outcome: InviteOutcome): string[] {
    const p = `story.opening.${heroineId}`;
    return outcome === 'rescued' ? [`${p}.invite.1`, `${p}.invite.2.m`] : [`${p}.escaped.1`];
}

/** 場所：固定的雜貨舖優先，開著的話；否則退到任一家開著的豆腐店；都沒有回 null */
export function inviteVenueOf(openTofuVenueIds: readonly string[]): string | null {
    if (openTofuVenueIds.includes(INVITE_VENUE_ID)) return INVITE_VENUE_ID;
    return openTofuVenueIds[0] ?? null;
}

/**
 * 跳過過的邀約能不能再出現（PROG-2-12792）：還沒過城市升級步才允許再出現；過了就永不再出現。
 * 只用於 skipped === true 的情況；沒跳過的呼叫端不走這條規則。
 */
export function inviteRetryAllowed(input: { readonly skipped: boolean; readonly pastCityUpgrade: boolean }): boolean {
    return !input.pastCityUpgrade;
}

/**
 * 邀約小卡的完整狀態。只吃呼叫端已有的輸入，重開與中途回來得到同一結果。
 * 旗標關或還沒到邀約步 → hidden；沒有可去的店 → gone（不擋步驟，也不給前往）；
 * 已完成或已關閉 → gone；跳過且不允許再出現 → gone；其餘 → shown。
 */
export function inviteModelOf(input: InviteInput): InviteModel {
    const heroineId = openingHeroineOf(input.playerId);
    const outcome = input.outcome;
    const venueId = inviteVenueOf(input.openTofuVenueIds ?? []);
    const retryBlocked = input.skipped === true
        && !inviteRetryAllowed({ skipped: true, pastCityUpgrade: input.pastCityUpgrade === true });
    const state: InviteCardState = !input.flagOn || outcome === null
        ? 'hidden'
        : input.completed || input.dismissed || venueId === null || retryBlocked ? 'gone' : 'shown';
    return {
        heroineId,
        outcome,
        lineKeys: outcome === null ? [] : inviteLineKeys(heroineId, outcome),
        avatarMode: 'name',
        venueId,
        state,
        completed: input.completed,
    };
}

/** 大廳用：呼叫端已知女主角 id（來自 nextOpeningStoryEvent）時直接組模型；台詞一律中性版，不經存檔 id 雜湊 */
export function inviteModelOfHeroine(heroineId: string, outcome: InviteOutcome, venueId: string | null): InviteModel {
    const state: InviteCardState = venueId === null ? 'gone' : 'shown';
    return { heroineId, outcome, lineKeys: inviteLineKeys(heroineId, outcome), avatarMode: 'name', venueId, state, completed: false };
}

/** 正事清單的「前往」：邀約已出現（非 hidden）、還沒完成、且有場所就能按；關掉卡片不影響 */
export function canGoFromTaskList(model: Pick<InviteModel, 'state' | 'completed' | 'venueId'>): boolean {
    return model.state !== 'hidden' && !model.completed && model.venueId !== null;
}

/** 邀約完成的 seen 鍵（PROG-2-12792）：沿用 storyMeta.seen，不加存檔欄位 */
export const INVITE_DONE_SEEN_ID = openingSeenId('inviteDone');

/** seen 裡有這把鍵就是邀約已完成（讀檔後不再出現） */
export function inviteDoneFromSeen(seen: Record<string, unknown> | undefined): boolean {
    return seen?.[INVITE_DONE_SEEN_ID] !== undefined;
}

/**
 * 大廳能不能掛邀約小卡（呼叫端唯一入口）：吃 storyMeta.seen 與本次是否跳過。
 * 完成過 → 不掛；已過城市升級（seen 有 openingSeenId('upgrade')）→ 不掛，不論跳過與否；其餘 → 掛。
 * 跳過旗標不影響結果（保留參數，呼叫端不變）；「本次已收過」由呼叫端看 InviteVisitMemory.settled。
 */
export function inviteVisibleFromStory(seen: Record<string, unknown> | undefined, _skipped: boolean): boolean {
    if (inviteDoneFromSeen(seen)) return false;
    return seen?.[openingSeenId('upgrade')] === undefined;
}

/** 換季推進成功才清本次邀約記憶（跳過旗標）；推進丟錯就不清，這次大廳不再掛 */
export function shouldClearInviteVisitAfterAdvance(result: { ok: boolean }): boolean {
    return result.ok === true;
}

/** 本次大廳訪問的邀約記憶（不存檔）：跳過過、卡已收掉。回大廳（戰後、季推進、重開）時回到 freshInviteVisit() */
export interface InviteVisitMemory {
    readonly skipped: boolean;
    readonly settled: boolean;
}

export function freshInviteVisit(): InviteVisitMemory {
    return { skipped: false, settled: false };
}

/** 卡收掉（跳過或關閉）：卡狀態變 gone（不算完成、不寫存檔）；記憶記下已結束，跳過才記 skipped */
export function dismissInvite(model: InviteModel, memory: InviteVisitMemory, skipped: boolean): { readonly model: InviteModel; readonly memory: InviteVisitMemory } {
    return { model: { ...model, state: 'gone' }, memory: { skipped: memory.skipped || skipped, settled: true } };
}

/** 邀約完成時寫入 seen 的紀錄（與 GameSession._setStorySeen 同形） */
export function inviteDoneSeenRecord(nowMs: number): StorySeenRecord {
    return { at: nowMs, count: 1, choice: 'go' };
}

/** 按「前往」：回傳完成狀態與要開的場所；不能前往時 venueId 為 null */
export function goInvite(model: InviteModel): { readonly model: InviteModel; readonly venueId: string | null } {
    if (!canGoFromTaskList(model)) return { model, venueId: null };
    return { model: { ...model, state: 'gone', completed: true }, venueId: model.venueId };
}

/**
 * 邀約小卡是否佔用大廳視窗格。LobbyScene 之後的 _openWindowIds 用這個判斷。
 * lobbyPopupBudget 不在這裡計算，之後另議，本函式不碰它。
 */
export function invitePopupOpen(state: InviteCardState, nodeValid: boolean, activeInHierarchy: boolean): boolean {
    return state === 'shown' && nodeValid && activeInHierarchy;
}

// ── 開場流程（PROG-2-12792）：進店／開大街叫小遊戲／跳過；純邏輯，旗標由呼叫端把關 ──

export type InviteEntry =
    | { readonly kind: 'shop'; readonly venueId: string }
    | { readonly kind: 'street_tofu' }
    | { readonly kind: 'skip' };

export interface InviteEntryInput {
    /** 呼叫端傳 isShopOpenAt 的結果（時段開著才算；preparing 不是開） */
    readonly shopOpen: boolean;
    /** 豆腐小遊戲載得進來 */
    readonly tofuLoadable: boolean;
}

/** 按「前往」之後走哪條路：店開 → 進店；店沒開且小遊戲能載 → 開大街直接叫小遊戲；都不行 → 跳過 */
export function planInviteEntry(input: InviteEntryInput): InviteEntry {
    if (input.shopOpen) return { kind: 'shop', venueId: INVITE_VENUE_ID };
    if (input.tofuLoadable) return { kind: 'street_tofu' };
    return { kind: 'skip' };
}

const INVITE_PATHS: readonly string[] = ['shop', 'street_tofu', 'skip'];

/**
 * 邀約之後的下一步。命名為 nextInviteEvent 是因為 nextOpeningEvent 已被既有流程占用。
 * 三條路徑都接城市升級；未知路徑回 'invalid'。
 */
export function nextInviteEvent(path: string): 'city_upgrade' | 'invalid' {
    return INVITE_PATHS.includes(path) ? 'city_upgrade' : 'invalid';
}

// ── 第一封信（PROG-2-12794）：旗標 openingLetter 關時整段不走；只用 storyMeta.seen，不加存檔欄位 ──

/** 第一封信旗標（?openingLetter=1，預設關）；關的時候行為與舊版位元組相同 */
export function openingLetterFlagged(search: string = previewSearch()): boolean {
    return /[?&]openingLetter=1(&|$)/.test(search);
}

/** 讀完「有你的信」的 seen 鍵：有這把鍵就不再出現小卡 */
export const letterReadSeenId = 'OPENING_letterRead';

/**
 * 占位城市升級（寫 OPENING_upgrade）——路徑 2a：邀約在大廳被跳過，卡收掉時直接寫。
 * 占位：真正的城市升級全屏之後由天下大地圖接；這裡只給 seen 鍵。
 * 前往（進街）不走這裡：只有 skipped 為真才回 placeholder_upgrade。
 */
export function nextAfterInviteClosed(seen: Record<string, unknown> | undefined, flagOn: boolean, skipped: boolean = false): 'placeholder_upgrade' | 'none' {
    if (!flagOn || !skipped) return 'none';
    return seen?.[openingSeenId('upgrade')] !== undefined ? 'none' : 'placeholder_upgrade';
}

/**
 * 占位城市升級——路徑 2b：大廳同步時，邀約已完成（seen 有 inviteDone）且還沒升級 → 寫 OPENING_upgrade。
 * 只在大廳判斷（呼叫端需確認街道層沒開），不在進街時寫。
 */
export function nextAfterLobbySync(seen: Record<string, unknown> | undefined, flagOn: boolean): 'placeholder_upgrade' | 'none' {
    if (!flagOn) return 'none';
    if (seen?.[openingSeenId('upgrade')] !== undefined) return 'none';
    return inviteDoneFromSeen(seen) ? 'placeholder_upgrade' : 'none';
}

/**
 * 「有你的信」小卡要不要掛：旗標開、已過升級（OPENING_upgrade 有）、還沒讀過（無 OPENING_letterRead），
 * 且沒有其他大廳視窗擋著、玩家能操作。非模態，只決定顯示與否，不擋推進一季與前往。
 */
export function letterHintVisible(seen: Record<string, unknown> | undefined, flagOn: boolean, otherWindowsOpen: boolean, canOperate: boolean): boolean {
    return flagOn
        && seen?.[openingSeenId('upgrade')] !== undefined
        && seen?.[letterReadSeenId] === undefined
        && !otherWindowsOpen
        && canOperate;
}

/** 占位信文（每位女主角一封，只放文字；定稿由模擬市民給）。未列出的 id 用通用占位。 */
const LETTER_PLACEHOLDER: Readonly<Record<string, string>> = Object.freeze({
    'huang-yue-ying': '占位：黃月英的第一封信正文。',
    'cai-yan': '占位：蔡琰的第一封信正文。',
    'sun-shang-xiang': '占位：孫尚香的第一封信正文。',
});

/** 信文（占位）：依女主角 id 取一封；只給文字，不給立繪（女主角未成年） */
export function letterLineFor(heroineId: string): string {
    return LETTER_PLACEHOLDER[heroineId] ?? '占位：來信正文。';
}

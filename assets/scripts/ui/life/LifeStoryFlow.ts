/**
 * LifeStoryFlow — 武將自己過日子：演出流程與可單測的純邏輯（不 import cc、不放中文字串）。
 *
 * - 組 StoryActor、判斷能不能演、觀看計時。
 * - StoryPerformance：一件事的演出步驟（圖示 → 走過去 → 台詞 → 對象回話 → 結算）。
 *   取消（cancel）後不會再出任何結算動作，也不會留下 commit。
 * - commitStory：結算只做一次：emit 事件、套好感（有動作代號才套）、套心情。
 * 畫面（節點、圖示、泡泡）在 cocos/LifeStoryHost.ts；中文後備在 cocos/LifeStoryLinesZh.ts。
 */
import type { LifeHappening, LifeHappeningInput, LifeHappeningWeight } from '../../core/life/LifeHappening';
import type { LifeWhyIcon } from '../../core/life/LifeWhy';
import type { CarriedPairMemory, StoryActor, StoryContext, StoryPlan } from '../../core/life/LifeStoryPlanner';
import type { LifeStoryPairEvent } from '../../core/life/LifeStorySave';
import type { CityEmote } from './LifeCityQHeadModel';

export type StoryPersonality = StoryActor['personality'];

const PERSONALITIES: readonly StoryPersonality[] = ['Loyal', 'Brave', 'Wise', 'Playful'];

/** 讀武將真實個性；讀不到或不認得就用 Loyal（維持原本寫死的行為） */
export function personalityFrom(raw: unknown): StoryPersonality {
    return typeof raw === 'string' && (PERSONALITIES as readonly string[]).indexOf(raw) >= 0 ? raw as StoryPersonality : 'Loyal';
}

// ─── 能不能演 ───────────────────────────────────────────────────────────────

/** 疊層與忙碌條件（由場景從 slotSkipAllowed 的結果與場景狀態帶入） */
export interface StoryWatchFlags {
    /** 玩家正看著大街或店內（已進場景、有場景 id） */
    inScene: boolean;
    /** 沒有疊層、劇情、小遊戲、練習、彈窗、抓人、奇遇、首訪、跳過確認（＝slotSkipAllowed） */
    clear: boolean;
}

export function isStoryWatching(f: StoryWatchFlags): boolean {
    return f.inScene && f.clear;
}

/** 觀看累計秒數：只有看著時才累計，單次最多 1 秒（與排程器一致） */
export class StoryClock {
    private sec = 0;
    public advance(dt: number, watching: boolean): void {
        if (!watching) return;
        if (typeof dt === 'number' && dt > 0) this.sec += Math.min(dt, 1);
    }
    public get atSec(): number { return this.sec; }
    public reset(): void { this.sec = 0; }
}

// ─── 組 StoryActor／StoryContext ────────────────────────────────────────────

export interface StoryActorSource {
    /** 武將正式 id */
    realId: string;
    rawPersonality?: unknown;
    mood: number;
    needs: { hunger: number; sleep: number; fun: number; social: number };
    sceneId: string;
    /** 看不到（沒全身圖、列在頭像欄）、沒走到位、被抓、帶路中、演出中：都算忙 */
    busy: boolean;
    /** 手頭緊（見 isShortOfMoney） */
    short?: boolean;
}

/** 私房錢低於這個數算手頭緊 */
export const STORY_LOW_PURSE = 30;
const SPEND_KINDS: readonly string[] = ['drink', 'treat', 'splurge', 'scammed'];

/** 手頭緊：荷包快空（null＝還沒有帳，不算），或最近的事是花錢／亂買虧了。只讀，不動任何錢 */
export function isShortOfMoney(purse: number | null, recent: readonly Pick<LifeHappening, 'kind' | 'outcome'>[]): boolean {
    if (purse !== null && purse < STORY_LOW_PURSE) return true;
    return recent.some((e) => SPEND_KINDS.indexOf(e.kind) >= 0 || (e.kind === 'shop' && e.outcome === 'fail'));
}

export function buildStoryActors(list: readonly StoryActorSource[]): StoryActor[] {
    const out: StoryActor[] = [];
    for (let i = 0; i < list.length; i++) {
        const s = list[i];
        out.push({
            id: s.realId,
            personality: personalityFrom(s.rawPersonality),
            mood: Math.max(-50, Math.min(50, Number.isFinite(s.mood) ? s.mood : 0)),
            needs: { ...s.needs },
            sceneId: s.sceneId,
            busy: s.busy,
            short: s.short === true,
        });
    }
    return out;
}

export interface StoryContextInput {
    actors: readonly StoryActor[];
    affinityOf(a: string, b: string): number;
    openScenes: readonly string[];
    season: number;
    slotSeq: number;
    atSec: number;
    pairBlocked(a: string, b: string, atSec: number): boolean;
    actorBlocked(id: string, atSec: number): boolean;
    quarrelResting?(a: string, b: string): boolean;
}

export function buildStoryContext(i: StoryContextInput): StoryContext {
    return {
        actors: i.actors,
        affinityOf: i.affinityOf,
        openScenes: i.openScenes,
        season: i.season,
        slotSeq: i.slotSeq,
        atSec: i.atSec,
        pairBlocked: (a, b) => i.pairBlocked(a, b, i.atSec),
        actorBlocked: (id) => i.actorBlocked(id, i.atSec),
        quarrelResting: i.quarrelResting,
    };
}

// ─── 圖示對照（沿用城市地圖的表情畫法） ─────────────────────────────────────

const EMOTE_OF: Readonly<Record<LifeWhyIcon, CityEmote>> = {
    food: 'hungry', sleep: 'sleep', fun: 'music', fame: 'starry', drink: 'dizzy', anger: 'anger',
    heart: 'heart', sword: 'exclaim', gift: 'starry', sorry: 'sweat', coin: 'coin', chat: 'question',
};

export function emoteOfWhyIcon(icon: LifeWhyIcon): CityEmote {
    return EMOTE_OF[icon];
}

// ─── 怒氣符號的位置（root 座標，原點＝腳底） ─────────────────────────────────

/** 頭頂（頭髮／頭盔）離腳底＝身高 × 這個比例；與 life-chibi-body-scale.json 的 refBody 一致 */
export const HEAD_TOP_RATIO = 0.92;

export interface AngerAnchorInput {
    /** 畫面身高 */
    bodyH: number;
    /** 全身圖實際圖高與錨點；沒有全身圖（走路格圖、頭像）就不給 */
    imgH?: number;
    anchorY?: number;
    /** 全身圖父節點的位移與縮放（scaleX 負值＝翻面朝左） */
    headY?: number;
    scaleX?: number;
    scaleY?: number;
    /** 符號半徑 */
    r: number;
}

/**
 * 圖裁到最外緣（翎毛、兵器、寬披風都算），圖頂與圖寬都不是頭：
 * 頭頂取「圖內可用高度」與「身高 × 0.92」較小者；左右只依身高，朝哪邊就放哪邊。
 */
export function angerAnchor(i: AngerAnchorInput): { x: number; y: number } {
    let top = i.bodyH * HEAD_TOP_RATIO;
    if (i.imgH !== undefined && i.imgH > 0) top = Math.min(top, (1 - (i.anchorY ?? 0)) * i.imgH);
    const sy = i.scaleY === undefined ? 1 : Math.abs(i.scaleY);
    const sx = i.scaleX ?? 1;
    const dir = sx < 0 ? -1 : 1;
    return { x: dir * i.bodyH * 0.2 * Math.abs(sx), y: (i.headY ?? 0) + top * sy - i.r * 0.4 };
}

// ─── 小劇場（鏡頭帶近、變暗、可跳過） ──────────────────────────────────────

export type StoryTheater = 'quarrel' | 'reconcile' | 'borrow' | 'drunk';

/** 這件事要不要用小劇場演：兩人的吵架、和好、借錢不還、一起喝醉 */
export function theaterOf(input: Pick<LifeHappeningInput, 'kind' | 'targetId'>): StoryTheater | null {
    if (input.targetId === null) return null;
    const k = input.kind;
    return k === 'quarrel' || k === 'reconcile' || k === 'borrow' || k === 'drunk' ? k : null;
}

// ─── 進大街保底（雙人互動、一齣劇情） ───────────────────────────────────────

/** 進大街後幾秒還沒有雙人互動就強制配一組（要求 60 秒內看得到） */
export const OPENING_DUO_SEC = 20;
/** 幾秒還沒演過劇情就保底演一齣（要求 180 秒內） */
export const OPENING_DRAMA_SEC = 100;
/** 保底排不出來（人還沒走到、被擋住）多久後再試 */
export const OPENING_RETRY_SEC = 3;

/** 本次進大街的保底計時：時間照走（首訪帶路／尋找、疊層都不凍結），只記在記憶體 */
export class LifeStoryOpening {
    private sec = 0;
    private wait = 0;
    public duoDone = false;
    public dramaDone = false;

    public tick(dt: number): void {
        const step = typeof dt === 'number' && dt > 0 ? Math.min(dt, 1) : 0;
        this.sec += step;
        this.wait -= step;
    }

    /** 現在該補哪一種；不用補回 null */
    public due(): 'duo' | 'drama' | null {
        if (this.wait > 0) return null;
        if (!this.duoDone && this.sec >= OPENING_DUO_SEC) return 'duo';
        if (!this.dramaDone && this.sec >= OPENING_DRAMA_SEC) return 'drama';
        return null;
    }

    public tried(): void { this.wait = OPENING_RETRY_SEC; }
    public noteDuo(): void { this.duoDone = true; }
    public noteDrama(): void { this.duoDone = true; this.dramaDone = true; }
}

/** 泡泡文字可不可以顯示：非空白、不是文字 key */
export function localizedLine(row: Readonly<Record<string, string>>, locale: string): string {
    return row[locale]?.trim() ? row[locale] : row['zh-TW'] ?? '';
}

export function isShowableLine(text: string, key: string): boolean {
    const t = typeof text === 'string' ? text.trim() : '';
    return t !== '' && t !== key && !/^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/.test(t);
}

// ─── 一件事的演出步驟 ───────────────────────────────────────────────────────

export type StoryPhase = 'icon' | 'walk' | 'say' | 'reply' | 'tail' | 'done' | 'cancelled';
/** start＝顯示圖示；walk＝開始走；say／reply＝演員／對象台詞；commit＝結算；end＝收掉圖示與泡泡 */
export type StoryCue = 'start' | 'walk' | 'say' | 'reply' | 'commit' | 'end';

export interface StoryTiming {
    iconSec: number;
    walkMaxSec: number;
    sayHoldSec: number;
    replyHoldSec: number;
    tailSec: number;
}

export const STORY_TIMING: Readonly<StoryTiming> = Object.freeze({
    iconSec: 1.5, walkMaxSec: 12, sayHoldSec: 2.8, replyHoldSec: 2.8, tailSec: 0.4,
});

export class StoryPerformance {
    public phase: StoryPhase = 'icon';
    private left: number;
    private started = false;
    private commits = 0;

    public constructor(
        public readonly weight: LifeHappeningWeight,
        public readonly plan: StoryPlan,
        public readonly slotSeq: number,
        private readonly timing: Readonly<StoryTiming> = STORY_TIMING,
    ) {
        this.left = timing.iconSec;
    }

    public get needsWalk(): boolean {
        return this.plan.moveTo !== null || this.plan.targetMoveTo !== null;
    }

    public get live(): boolean {
        return this.phase !== 'done' && this.phase !== 'cancelled';
    }

    public get commitCount(): number { return this.commits; }

    /** 這個人是否在這件事裡 */
    public involves(realId: string): boolean {
        return this.plan.input.actorId === realId || this.plan.input.targetId === realId;
    }

    /** 取消：之後不會再有 commit。回傳是否真的取消了一件還在演的事 */
    public cancel(): boolean {
        if (!this.live) return false;
        this.phase = 'cancelled';
        return true;
    }

    /** 跳過：事情照樣結算（還沒結算才補一次），直接收場 */
    public skip(): StoryCue[] {
        if (!this.live) return [];
        const cues: StoryCue[] = this.commits === 0 ? ['commit', 'end'] : ['end'];
        this.commits = 1;
        this.phase = 'done';
        return cues;
    }

    /** 每幀呼叫（只在看著時）；arrived＝需要走的人都到了。回傳這一幀要做的動作 */
    public tick(dt: number, arrived: boolean): StoryCue[] {
        const cues: StoryCue[] = [];
        if (!this.live) return cues;
        if (!this.started) { this.started = true; cues.push('start'); }
        const step = typeof dt === 'number' && dt > 0 ? dt : 0;
        this.left -= step;
        if (this.phase === 'icon' && this.left <= 0) {
            if (this.needsWalk) { this.phase = 'walk'; this.left = this.timing.walkMaxSec; cues.push('walk'); }
            else this.enterSay(cues);
        } else if (this.phase === 'walk' && (arrived || this.left <= 0)) {
            this.enterSay(cues);
        } else if (this.phase === 'say' && this.left <= 0) {
            if (this.plan.lineKeys.target !== null) { this.phase = 'reply'; this.left = this.timing.replyHoldSec; cues.push('reply'); }
            else this.enterCommit(cues);
        } else if (this.phase === 'reply' && this.left <= 0) {
            this.enterCommit(cues);
        } else if (this.phase === 'tail' && this.left <= 0) {
            this.phase = 'done';
            cues.push('end');
        }
        return cues;
    }

    private enterSay(cues: StoryCue[]): void {
        this.phase = 'say';
        this.left = this.timing.sayHoldSec;
        cues.push('say');
    }

    private enterCommit(cues: StoryCue[]): void {
        if (this.commits === 0) { this.commits = 1; cues.push('commit'); }
        this.phase = 'tail';
        this.left = this.timing.tailSec;
    }
}

// ─── 結算 ───────────────────────────────────────────────────────────────────

export interface StoryCommitDeps {
    emit(input: LifeHappeningInput): LifeHappening;
    /** 套好感：只在 affinityActionId 不為 null 時呼叫；用正式武將 id */
    applyFriendship(actionId: string, actorId: string, targetId: string): void;
    addMood(realId: string, delta: number): void;
}

export interface StoryCommitResult {
    event: LifeHappening | null;
    friendshipApplied: boolean;
}

/** 照順序：emit 事件 → 套好感 → 套心情。每步各自隔開，一步出錯不擋後面 */
export function commitStory(plan: StoryPlan, deps: StoryCommitDeps): StoryCommitResult {
    let event: LifeHappening | null = null;
    try { event = deps.emit(plan.input); } catch { event = null; }
    let friendshipApplied = false;
    const targetId = plan.input.targetId;
    if (plan.affinityActionId !== null && targetId !== null) {
        try { deps.applyFriendship(plan.affinityActionId, plan.input.actorId, targetId); friendshipApplied = true; } catch { friendshipApplied = false; }
    }
    try {
        if (plan.moodDelta.actor !== 0) deps.addMood(plan.input.actorId, plan.moodDelta.actor);
        if (targetId !== null && plan.moodDelta.target !== 0) deps.addMood(targetId, plan.moodDelta.target);
    } catch { /* 心情寫入失敗不影響事件 */ }
    return { event, friendshipApplied };
}

// ─── 點小人顯示「為什麼」 ───────────────────────────────────────────────────

/** 2 句輪替的尾碼（用事件 id 數字或計數） */
export function whyVariant(seed: number): 0 | 1 {
    return Math.abs(Math.floor(Number.isFinite(seed) ? seed : 0)) % 2 === 0 ? 0 : 1;
}

// ─── 存檔接續：life id ↔ 正式 id 對照（寫入與讀取都走同一份） ─────────────────

const hasOwnKey = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** 生活層 id → 正式 id；對照沒有的就原樣回傳（已經是正式 id） */
export function storyRealId(lifeToReal: Readonly<Record<string, string>>, id: string): string {
    return hasOwnKey(lifeToReal, id) ? lifeToReal[id] : id;
}

/**
 * 從存檔讀出「每一對武將最近一件事」，組成規則引擎要的 CarriedPairMemory。
 * readPair(a, b) 回傳新的在前（即 lastPairEvents）；realIds 為正式 id，去重後兩兩配對。
 */
export function carriedMemoriesOf(
    readPair: (a: string, b: string) => readonly LifeStoryPairEvent[],
    realIds: readonly string[],
): CarriedPairMemory[] {
    const ids: string[] = [];
    for (let i = 0; i < realIds.length; i++) {
        const id = realIds[i];
        if (typeof id === 'string' && id.length > 0 && ids.indexOf(id) < 0) ids.push(id);
    }
    const out: CarriedPairMemory[] = [];
    for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
            const lo = ids[i] < ids[j] ? ids[i] : ids[j];
            const hi = ids[i] < ids[j] ? ids[j] : ids[i];
            const last = readPair(lo, hi)[0];
            if (!last) continue;
            out.push({
                actorId: last.actorIsFirst ? lo : hi,
                targetId: last.actorIsFirst ? hi : lo,
                kind: last.kind,
                outcome: last.outcome,
                season: last.season,
            });
        }
    }
    return out;
}

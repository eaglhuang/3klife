/**
 * LifeStoryHost — 武將自己過日子：把排程器、規則引擎、事件簿接到大街畫面（LifeProtoScene 只做少量接線）。
 *
 * 流程：每幀 tickStory → 看著才計時 → 排程器給 weight → planLifeStory 選事 → 演出：
 *   頭上想做什麼的圖示 → （需要就）走過去 → 台詞泡泡（有對象則對象回一句）→ emit 事件、套好感、套心情。
 * 事件只存記憶體；中途換時段、被抓、進劇情、離場都取消（不 emit、不扣好感、不留圖示與泡泡）。
 * 純邏輯在 ../LifeStoryFlow.ts；中文後備在 LifeStoryLinesZh.ts、LifeWhyFallbackZh.ts。
 */
import { EventTouch, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { SPOT_DIM_ALPHA, SPOT_TEX_SIZE, spotlightPixels, spotlightSquare, spotlightSurround } from '../LifeSpotlight';
import { LIFE_HAPPENING_LOG_MAX, LifeHappeningLog } from '../../../core/life/LifeHappening';
import type { ActualSpot } from '../../../core/life/LifeWhereabouts';
import type { LifeHappening, LifeHappeningInput, LifeHappeningWeight } from '../../../core/life/LifeHappening';
import { LifeStoryDirector } from '../../../core/life/LifeStoryDirector';
import { normalizeLifeStoryRules, planLifeStoryWithCarried } from '../../../core/life/LifeStoryPlanner';
import { emptyLifeStory, lastPairEvents } from '../../../core/life/LifeStorySave';
import type { LifeStoryPairEvent, LifeStoryState } from '../../../core/life/LifeStorySave';
import { whyOf } from '../../../core/life/LifeWhy';
import { isAdultId, isLineBlockedFor } from '../../../core/systems/AdultGate';
import rulesJson from '../../../../resources/data/life-story-rules.json';
import theaterJson from '../../../../resources/data/life-theater-30.json';
import theaterLinesJson from '../../../../resources/data/life-theater-lines.json';
import { services } from '../../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../../core/systems/ResourceScope';
import { dayOfSeq } from '../../../core/life/LifeClock';
import { lifePairKey } from '../../../core/life/LifeStorySave';
import {
    affinityActionForTier, markTheaterPlayed, normalizeLifeTheaterData, pickTheater, theaterRelationFromAffinity, TheaterPerformance, playableTheaters,
} from '../../../core/life/LifeTheater';
import type { TheaterCue, TheaterEnding, TheaterEntry, TheaterRelation } from '../../../core/life/LifeTheater';
import {
    buildStoryActors, buildStoryContext, carriedMemoriesOf, commitStory, emoteOfWhyIcon, StoryClock, StoryPerformance, storyRealId, theaterOf, isShortOfMoney, whyVariant,
    isShowableLine, localizedLine, LifeStoryOpening, angerAnchor,
} from '../LifeStoryFlow';
import { ACTOR_CHAT_LINE_COUNT } from '../LifeActorHead';
import { pickPortraitPath } from '../LifeActorHead';
import { fitText, layoutAffinityFloat, layoutBubble } from '../LifeTextLayout';
import type { StoryCue, StoryTiming } from '../LifeStoryFlow';
import { LIFE_STORY_LINES_ZH } from './LifeStoryLinesZh';
import { LIFE_WHY_FALLBACK_ZH } from './LifeWhyFallbackZh';
import { paintCityEmote } from './LifeCityEmoteArt';
import { fitLabel, hexToColor, makeLabel, newUiNode, placeBox, cropFace } from './LifeUiKit';
import { bubbleMaxWidth, paintBubble } from './LifeHeadBubble';
import { applyLordChoice, LORD_CHOICE_SEC, LORD_CHOICES, layoutLordChoice, lordAskKey, lordEventOutcome, shouldAskLord } from '../LifeLordStepIn';
import type { LordChoice, LordChoiceLayout } from '../LifeLordStepIn';
import { layoutFindButton } from '../LifeFindButtonLayout';
import { storySkipRect } from '../LifeSlotSkip';
import { INTERACTION_MAX_SEC } from '../LifeStreetMotion';
import type { Rect } from '../LifeFindButtonLayout';
import { LIFE_LORD_LINES_ZH } from './LifeLordLinesZh';
import type { StoryPlan } from '../../../core/life/LifeStoryPlanner';
import type { CityEmote } from '../LifeCityQHeadModel';
import { loadReduceMotionPref } from '../../../core/systems/BattleSettingsView';

/** 短劇台詞原文（依目前語系；該語系空白就顯示繁中） */
function theaterLine(key: string): string {
    const row = (theaterLinesJson as unknown as { lines: Record<string, Record<string, string>> }).lines[key];
    if (!row) return '';
    let locale = 'zh-TW';
    try { locale = services().i18n.currentLocale; } catch { /* 測試環境沒有服務：用繁中 */ }
    return localizedLine(row, locale);
}

const ICON_NODE = 'LifeStoryIcon';
const BUBBLE_NODE = 'LifeStoryBubble';
const RECENT_MAX = 10;
const RECALL_CHANCE = 0.4;
const BUBBLE_FILL = hexToColor('FFF8E7');
const BUBBLE_EDGE = hexToColor('C8B48A');
const BUBBLE_TEXT = hexToColor('3A2E1F');
const FONT_SIZE = 18;
const PAD_X = 12;
const BOX_H = 34;
const MIN_W = 80;
const MAX_W = 280;

/** 泡泡上的動作圖示：照這件事的原因挑 */
function emoteOfPlan(plan: StoryPlan): CityEmote {
    const info = whyOf(plan.input.reason);
    return info ? emoteOfWhyIcon(info.icon) : 'exclaim';
}

/** 點泡泡插手的三選一：只換台詞與表情，不給獎勵、不改好感、不記大事 */
const PEEK_CHOICES = ['greet', 'cheer', 'ignore'] as const;
export type PeekChoice = typeof PEEK_CHOICES[number];
const PEEK_EMOTE: Readonly<Record<PeekChoice, CityEmote>> = { greet: 'heart', cheer: 'exclaim', ignore: 'sweat' };
/** 插手後的反應泡泡停留秒數 */
const PEEK_REACT_SEC = 6;

/** 場景提供的一位武將（生活 id 與正式 id 分開） */
export interface StoryHostActor {
    lifeId: string;
    realId: string;
    sceneId: string;
    root: Node | null;
    /** 場景端的忙碌：沒全身圖、沒走到位、被抓、帶路中 */
    busy: boolean;
    arrived: boolean;
    /** 選填：現在畫面上看得到（保底只配看得到的人）；沒給當作看得到 */
    onStage?: boolean;
    rawPersonality: unknown;
    mood: number;
    needs: { hunger: number; sleep: number; fun: number; social: number };
}

export interface LifeStoryHostOpts {
    tr(key: string, fallback: string): string;
    actors(): StoryHostActor[];
    /** 目前開著的場景（大街上的店；街道自己永遠開） */
    openScenes(): string[];
    /** 玩家正看著大街或店內且沒有疊層等（＝能跳過時段的條件） */
    watching(): boolean;
    /**
     * 選填：進大街保底用。clear＝在大街且沒有疊層（首訪帶路／尋找也算 clear）；escorting＝帶路中。
     * 沒給就沒有保底。
     */
    openingState?(): { clear: boolean; escorting: boolean };
    /** 選填：讓角色走進大街，最多 count 位 */
    bringOnStage?(count: number): void;
    /** 劇情、對話開著，或演出中的人被抓走：要取消 */
    interrupted(involvedLifeIds: readonly string[]): boolean;
    season(): number;
    slotSeq(): number;
    affinityOf(realA: string, realB: string): number;
    applyFriendship(actionId: string, realActor: string, realTarget: string): void;
    addMood(lifeId: string, delta: number): void;
    /** 選填：武將私房錢（還沒有帳回 null）；只用來判斷手頭緊，不扣款 */
    purseOf?(realId: string): number | null;
    /** 走去某場景的站位；沒有這個場景回 false */
    walkTo(lifeId: string, sceneId: string): boolean;
    bodyH(lifeId: string): number;
    headH(): number;
    /** 選填：街頭寒暄先說本人台詞（turn 0 開頭、1 回話）；回 null 用通用句 */
    voiceLine?(lifeId: string, partnerLifeId: string, turn: number): string | null;
    rnd?: () => number;
    /** 選填：小劇場資料（預設讀 life-theater-30.json） */
    theaters?: unknown;
    /** 選填：兩人的身分關係（正式 id）；沒給就只看好感分 peer／friend／rival */
    relationOf?(realA: string, realB: string): TheaterRelation | null;
    /** 選填：是否殺親之仇；沒給就把好感 -60 以下當作可能是 */
    killKinOf?(realA: string, realB: string): boolean;
    /** 選填：讀存檔的事件紀錄（session.lifeStory 複本）；進場與每個時段開始時讀一次，不每幀呼叫 */
    readStory?(): LifeStoryState;
    /** 選填：每件事結算後呼叫一次（接 session.recordLifeStory）；收到的 id 已換成正式 id */
    recordStory?(h: LifeHappening): void;
    /** 選填：吵架時主公可插手的版面（大街才給；回 null 就不問）。avoid 含找人鈕等，不可蓋住 */
    lordLayer?(): { node: Node; w: number; h: number; avoid: Rect[] } | null;
    /** 選填：三選一上顯示的名字 */
    nameOf?(lifeId: string): string;
    /** 選填：小劇場時讓兩人走到一起面對面；begin 回兩人站定後的範圍（版面座標），不能演回 null */
    stage?: {
        /** zoom＝false：只走到一起，不帶近鏡頭 */
        begin(a: string, b: string, zoom?: boolean): Rect | null;
        react(lifeId: string, kind: 'shake' | 'hop'): void;
        /** partWays＝吵完架：兩人各自背身走開，不回原位 */
        end(partWays?: boolean): void;
    };
}

/** 兩人走到一起所需秒數（三選一在這之後才跳出來） */
const GATHER_SEC = 1.4;
/** 小劇場：全程約 10 秒，結尾留久讓結果看得到 */
const STAGED_TIMING: Readonly<StoryTiming> = { iconSec: GATHER_SEC, walkMaxSec: 12, sayHoldSec: 2.8, replyHoldSec: 2.8, tailSec: 3 };
/** 泡泡顯示 6 秒：有回話時兩句各自看得到 6 秒，沒回話時 say＋tail 也是 6 秒 */
const BUBBLE_TIMING: Readonly<StoryTiming> = { iconSec: 1.5, walkMaxSec: 12, sayHoldSec: 3, replyHoldSec: 3, tailSec: 3 };
/** 主公選完：已經站好，馬上回話 */
// 集合 1.4＋三選一 8＋這段 5.4＝14.8 秒，壓在互動上限內
const PICKED_TIMING: Readonly<StoryTiming> = { ...STAGED_TIMING, iconSec: 0.2, sayHoldSec: 2, replyHoldSec: 2, tailSec: 1.2 };
const ANGER_NODE = 'LifeStoryAnger';
/** 排一件事時改演短劇的機率（只在有翻譯好的劇目時才擲） */
const THEATER_CHANCE = 0.5;

/** 演出中的一齣短劇；ids＝在場人的生活層 id，前兩位走到一起 */
interface TheaterRun {
    weight: LifeHappeningWeight;
    perf: TheaterPerformance;
    ids: string[];
    realIds: string[];
    sceneId: string;
    slotSeq: number;
    node: Node | null;
}
const FLOAT_NODE = 'LifeStoryFloat';
const LORD_ART: Readonly<Record<LordChoice, string>> = { stop: 'brawl_mediate', watch: 'brawl_watch', fan: 'brawl_instigate' };

/** 等主公選擇中的一件吵架（演出還沒開始；排程器仍視為演出中） */
interface LordPending {
    weight: LifeHappeningWeight;
    plan: StoryPlan;
    slotSeq: number;
    life: { actor: string; target: string | null };
    left: number;
    /** 三選一畫面；兩人還在走過去時是 null */
    node: Node | null;
    gather: number;
}

export interface StoryDebugView {
    phase: string;
    recent: Array<{ id: string; kind: string; weight: string; actorId: string; targetId: string | null; outcome: string; sceneId: string; reason: string; causeId: string | null; atSec: number }>;
}

/** 怒氣符號貼著頭：讀全身圖（Head/FullBody）實際圖高、錨點與翻面；走路格圖時 Head 關著，只用身高 */
function angerPosOf(root: Node, bodyH: number, r: number): { x: number; y: number } {
    const head = root.getChildByName('Head');
    const fb = head && head.active !== false ? head.getChildByName('FullBody') : null;
    const ui = fb && fb.active !== false ? fb.getComponent(UITransform) : null;
    if (!head || !ui) return angerAnchor({ bodyH, r });
    return angerAnchor({ bodyH, r, imgH: ui.height, anchorY: ui.anchorY, headY: head.position?.y, scaleX: head.scale?.x, scaleY: head.scale?.y });
}

export class LifeStoryHost {
    private readonly rules = normalizeLifeStoryRules(rulesJson);
    private readonly rnd: () => number;
    private readonly log = new LifeHappeningLog();
    private readonly director: LifeStoryDirector;
    private readonly clock = new StoryClock();
    private recent: LifeHappening[] = [];
    private unsub: (() => void) | null = null;
    private perf: StoryPerformance | null = null;
    private perfLife: { actor: string; target: string | null } | null = null;
    private perfReported = false;
    /** 目前這件事（含等主公）已經過的秒數 */
    private perfAge = 0;
    private realToLife: Record<string, string> = {};
    private whyCount = 0;
    private disposed = false;
    /** 存檔事件紀錄的快照（複本）；換時段時才重讀，record 之後標記為過期 */
    private saved: LifeStoryState = emptyLifeStory();
    private savedSlot = -1;
    /** 同一對、同一季是否已問過主公（記憶體內，不進存檔） */
    private lordAsked: Record<string, boolean> = {};
    private lordPending: LordPending | null = null;
    /** 玩家點泡泡進來看：ask＝等三選一，react＝看反應；期間原本的演出停住 */
    private peek: { phase: 'ask' | 'react'; left: number; node: Node | null } | null = null;
    /** 這件事已經插手過 */
    private peeked: StoryPerformance | TheaterRun | null = null;
    /** 這一件吵架主公選了什麼（只有問過才有值；commit 時記 lord_step_in） */
    private perfChoice: LordChoice | null = null;
    /** 目前這件事兩人有走到一起演 */
    private staged = false;
    private readonly opening = new LifeStoryOpening();
    /** 目前這件是保底排的（首訪帶路／尋找中也照演） */
    private forced = false;
    private floats: { node: Node; maxY: number }[] = [];
    /** 小劇場的壓暗與跳過鈕 */
    private stageNodes: Node[] = [];
    private theater: TheaterRun | null = null;
    private readonly theaters: TheaterEntry[];
    /** 今天演過短劇的對（只在記憶體） */
    private theaterDay = -1;
    private theaterPlayed: string[] = [];
    /** 今天演過的劇目 id（同一天不重演同一齣；只在記憶體） */
    private theaterSeen: string[] = [];

    public constructor(private readonly o: LifeStoryHostOpts) {
        this.rnd = o.rnd ?? Math.random;
        this.director = new LifeStoryDirector(null, this.rnd);
        this.theaters = normalizeLifeTheaterData(o.theaters ?? theaterJson);
        this.unsub = this.log.subscribe((e) => {
            this.recent.push(e);
            if (this.recent.length > RECENT_MAX) this.recent.splice(0, this.recent.length - RECENT_MAX);
        });
    }

    // ───────────────────────────── 每幀 ─────────────────────────────

    public tickStory(dt: number): void {
        if (this.disposed) return;
        this.opening.tick(dt);
        const watching = this.viewing();
        this.clock.advance(dt, watching);
        this.floats = this.floats.filter((f) => f.node.isValid);
        this.floats.forEach(({ node: n, maxY }) => n.setPosition(n.position?.x ?? 0, Math.min(maxY, (n.position?.y ?? 0) + dt * this.o.headH() * 0.25), 0));
        this.tickOpening();
        this.followAnger();
        if (this.expire(dt, watching)) return;
        const run = this.theater;
        if (run && !this.peek) { this.tickTheater(run, dt, watching); return; }
        const pend = this.lordPending;
        if (pend) { this.tickLord(pend, dt, watching); return; }
        if (this.peek) { this.tickPeek(this.peek, dt, watching); return; }
        const perf = this.perf;
        if (perf) {
            if (perf.slotSeq !== this.o.slotSeq() || (this.perfLife && this.o.interrupted([this.perfLife.actor, this.perfLife.target ?? '']))) {
                this.cancelStory();
                return;
            }
            if (!watching) return; // 疊層開著：暫停，不取消
            this.runCues(perf, perf.tick(dt, this.moversArrived(perf)));
            return;
        }
        const weight = this.director.tick(dt, watching);
        if (weight) this.begin(weight);
    }

    /** 安全網：一件事最長 INTERACTION_MAX_SEC 秒（不管有沒有在看）；看著就照跳過結算，沒看著就取消 */
    private expire(dt: number, watching: boolean): boolean {
        if (this.peek || (!this.perf && !this.lordPending && !this.theater)) return false; // 插手中：停住，不算超時
        this.perfAge += typeof dt === 'number' && dt > 0 ? Math.min(dt, 1) : 0;
        if (this.perfAge < INTERACTION_MAX_SEC) return false;
        if (watching) this.skipStory(); else this.cancelStory();
        return true;
    }

    /** 現在算不算看著：保底演出用較寬的條件（首訪不凍結） */
    private viewing(): boolean {
        return this.forced && this.o.openingState ? this.o.openingState().clear : this.o.watching();
    }

    /** 到時間還沒看到雙人互動／劇情就自己排一件 */
    private tickOpening(): void {
        const due = this.opening.due();
        if (!due || this.lordPending || this.theater || !this.o.openingState) return;
        const st = this.o.openingState();
        // 帶路中不帶近鏡頭演劇情
        if (!st.clear || (due === 'drama' && st.escorting)) return;
        if (this.perf) {
            // 一般事件被首訪凍住就收掉；正在看的讓它演完
            if (this.forced || this.o.watching()) return;
            this.cancelStory();
        }
        if (!this.beginOpening(due)) this.opening.tried();
    }

    private beginOpening(due: 'duo' | 'drama'): boolean {
        this.realToLife = {};
        const list = this.o.actors().filter((a) => a.onStage !== false && !!a.root && a.root.isValid);
        // 走到位的優先
        const ordered = list.filter((a) => !a.busy).concat(list.filter((a) => a.busy));
        const picked: StoryHostActor[] = [];
        for (let i = 0; i < ordered.length; i++) {
            if (!picked.some((p) => p.realId === ordered[i].realId)) picked.push(ordered[i]);
        }
        if (picked.length < 2) { this.o.bringOnStage?.(2 - picked.length); return false; }
        const pool = picked.filter((a) => !a.busy).length >= 2 ? picked.filter((a) => !a.busy) : picked.slice(0, 2);
        let a: StoryHostActor;
        let b: StoryHostActor;
        if (due === 'drama') {
            // 保底吵架：同一對吵完後一個時段內不再吵，改挑另一對；都不行就晚點再試
            const pr = this.restFreePair(pool);
            if (!pr) return false;
            [a, b] = pr;
        } else {
            const i = this.pick(pool.length);
            a = pool[i];
            b = pool[(i + 1 + this.pick(pool.length - 1)) % pool.length];
        }
        const plan = due === 'drama' ? this.pairPlan('quarrel', a, b) : this.duoPlan(a, b);
        if (!plan || !this.hasLines(plan)) return false;
        this.realToLife = { [a.realId]: a.lifeId, [b.realId]: b.lifeId };
        this.forced = true;
        this.adoptPlan('small', plan, { actor: a.lifeId, target: b.lifeId });
        // 走不到一起（版面不能演）就不算，晚點再試
        if (!this.staged) { this.cancelStory(); return false; }
        return true;
    }

    /** 保底吵架挑一對：略過吵完還在休息的那一對 */
    private restFreePair(pool: StoryHostActor[]): [StoryHostActor, StoryHostActor] | null {
        const slot = this.o.slotSeq();
        const pairs: Array<[StoryHostActor, StoryHostActor]> = [];
        for (let x = 0; x < pool.length; x++) {
            for (let y = x + 1; y < pool.length; y++) {
                if (!this.director.quarrelResting(pool[x].realId, pool[y].realId, slot)) pairs.push([pool[x], pool[y]]);
            }
        }
        if (pairs.length === 0) return null;
        return pairs[this.pick(pairs.length)];
    }

    private pick(n: number): number {
        return Math.min(n - 1, Math.max(0, Math.floor(this.rnd() * n)));
    }

    /** 街頭寒暄：用四語都有的大街閒聊句；缺字就退回茶館寒暄句 */
    private duoPlan(a: StoryHostActor, b: StoryHostActor): StoryPlan {
        const n = this.pick(ACTOR_CHAT_LINE_COUNT);
        const m = (n + 1 + this.pick(ACTOR_CHAT_LINE_COUNT - 1)) % ACTOR_CHAT_LINE_COUNT;
        const street = { actor: `life.street.chat.${n}`, target: `life.street.chat.${m}` };
        const ok = isShowableLine(this.lineText(street.actor), street.actor) && isShowableLine(this.lineText(street.target), street.target);
        return {
            ruleId: 'greet_street',
            input: {
                kind: 'befriend', weight: 'small', actorId: a.realId, targetId: b.realId, outcome: 'success', sceneId: a.sceneId,
                season: this.o.season(), slotSeq: this.o.slotSeq(), atSec: this.clock.atSec, causeId: null, reason: 'relation.friend', extra: { rule: 'greet_street' },
            },
            moveTo: null, targetMoveTo: null, affinityActionId: 'life_auto_greet', moodDelta: { actor: 1, target: 1 },
            lineKeys: ok ? street : { actor: 'life.story.chat_teahouse.actor.0', target: 'life.story.chat_teahouse.target.0' },
        };
    }

    /** 指定兩人的吵架／和好（真的規則 id，來信頁才找得到台詞） */
    private pairPlan(kind: 'quarrel' | 'reconcile', a: StoryHostActor, b: StoryHostActor): StoryPlan {
        const quarrel = kind === 'quarrel';
        const ruleId = quarrel ? 'quarrel_after_jealous' : 'reconcile_after_quarrel';
        return {
            ruleId,
            input: {
                kind, weight: 'small', actorId: a.realId, targetId: b.realId,
                outcome: quarrel ? 'fail' : 'success', sceneId: a.sceneId, season: this.o.season(), slotSeq: this.o.slotSeq(),
                atSec: this.clock.atSec, causeId: null, reason: quarrel ? 'relation.rival' : 'story.apology', extra: { rule: ruleId },
            },
            moveTo: null, targetMoveTo: null,
            affinityActionId: quarrel ? 'life_auto_quarrel' : 'life_auto_reconcile',
            moodDelta: quarrel ? { actor: -3, target: -3 } : { actor: 2, target: 2 },
            lineKeys: { actor: `life.story.${ruleId}.actor.0`, target: `life.story.${ruleId}.target.0` },
        };
    }

    private hasLines(plan: StoryPlan): boolean {
        const { actor, target } = plan.lineKeys;
        return isShowableLine(this.lineText(actor), actor) && (target === null || isShowableLine(this.lineText(target), target));
    }

    /** 保底紀錄：兩人都看得到時才算 */
    private noteSeen(cue: 'reply' | 'commit', perf: StoryPerformance): void {
        const life = this.perfLife;
        if (!life || !life.target) return;
        const list = this.o.actors();
        const seen = [life.actor, life.target].every((id) => list.some((a) => a.lifeId === id && a.onStage !== false));
        if (!seen) return;
        if (cue === 'commit' && theaterOf(perf.plan.input) !== null) this.opening.noteDrama();
        if (cue === 'commit' && perf.plan.input.kind === 'quarrel' && perf.plan.input.targetId) this.director.noteQuarrel(perf.plan.input.actorId, perf.plan.input.targetId, this.o.slotSeq());
        else if (this.staged) this.opening.noteDuo();
    }

    /** 換時段（recompute 呼叫）：還在演的事一律取消 */
    public onSlotChanged(): void {
        if (this.lordPending) this.cancelLord();
        if (this.perf || this.theater) this.cancelStory();
    }

    /** 開發測試用：立即排一件事；沒有合適的事回 false */
    public fireNow(weight: LifeHappeningWeight): boolean {
        if (this.disposed) return false;
        if (this.lordPending) this.cancelLord();
        if (this.perf || this.theater) this.cancelStory();
        return this.begin(weight);
    }

    /**
     * 開發測試用：不靠隨機，直接排一對指定的吵架（quarrel）或和好（reconcile）。
     * 兩人取大街上第一對不忙的人；沒有就回 false。
     */
    public fireDebugPair(kind: 'quarrel' | 'reconcile'): boolean {
        if (this.disposed) return false;
        if (this.lordPending) this.cancelLord();
        if (this.perf || this.theater) this.cancelStory();
        const list = this.o.actors().filter((a) => !a.busy && !!a.root && a.root.isValid);
        let a: StoryHostActor | null = null;
        let b: StoryHostActor | null = null;
        for (let i = 0; i < list.length && !b; i++) {
            for (let j = i + 1; j < list.length; j++) {
                if (list[i].realId !== list[j].realId && list[i].sceneId === list[j].sceneId) { a = list[i]; b = list[j]; break; }
            }
        }
        if (!a || !b) return false;
        const plan = this.pairPlan(kind, a, b);
        this.realToLife = { [a.realId]: a.lifeId, [b.realId]: b.lifeId };
        return this.adoptPlan('small', plan, { actor: a.lifeId, target: b.lifeId });
    }

    private begin(weight: LifeHappeningWeight): boolean {
        const atSec = this.clock.atSec;
        const list = this.o.actors();
        this.realToLife = {};
        if (this.beginTheater(weight, list)) return true;
        const sources = list.map((a) => {
            const dup = Object.prototype.hasOwnProperty.call(this.realToLife, a.realId);
            if (!dup) this.realToLife[a.realId] = a.lifeId;
            return { realId: a.realId, rawPersonality: a.rawPersonality, mood: a.mood, needs: a.needs, sceneId: a.sceneId, busy: a.busy || dup || !a.root || !a.root.isValid,
                short: isShortOfMoney(this.o.purseOf ? this.o.purseOf(a.realId) : null, this.log.recentOf(a.realId, 3).filter((e) => e.actorId === a.realId)) };
        });
        const ctx = buildStoryContext({
            // 酒樓裡的喝酒／醉酒劇情只挑成年人
            actors: buildStoryActors(sources.filter((s) => s.sceneId !== 'mkt_tavern' || isAdultId(s.realId))),
            affinityOf: (a, b) => this.o.affinityOf(a, b),
            openScenes: this.o.openScenes(),
            season: this.o.season(),
            slotSeq: this.o.slotSeq(),
            atSec,
            pairBlocked: (a, b, t) => this.director.pairBlocked(a, b, t),
            actorBlocked: (id, t) => this.director.actorBlocked(id, t),
            quarrelResting: (a, b) => this.director.quarrelResting(a, b, this.o.slotSeq()),
        });
        const plan = planLifeStoryWithCarried(weight, ctx, this.log, this.rules, this.rnd, this.carriedFor(sources.map((s) => s.realId)));
        const actorLife = plan ? this.realToLife[plan.input.actorId] : undefined;
        const targetLife = plan && plan.input.targetId !== null ? this.realToLife[plan.input.targetId] : null;
        if (!plan || !actorLife || targetLife === undefined || !this.hasLines(plan)) {
            this.director.done(weight, null, atSec);
            return false;
        }
        return this.adoptPlan(weight, plan, { actor: actorLife, target: targetLife });
    }

    /** 接手一件已選好的事：吵架且主公可插手就先問（畫三選一），否則直接開演 */
    private adoptPlan(weight: LifeHappeningWeight, plan: StoryPlan, life: { actor: string; target: string | null }): boolean {
        const layer = this.o.lordLayer ? this.o.lordLayer() : null;
        const lay = layer && plan.input.kind === 'quarrel' ? layoutLordChoice(layer.w, layer.h, layer.avoid) : null;
        const drama = theaterOf(plan.input) !== null;
        this.perfAge = 0;
        const spot = (drama || this.forced) && life.target && this.o.stage && this.viewing() ? this.o.stage.begin(life.actor, life.target, drama && !loadReduceMotionPref()) : null;
        this.staged = !!spot;
        // 走到一起演就在原地講，不再各自走去別處
        const played: StoryPlan = spot ? { ...plan, moveTo: null, targetMoveTo: null } : plan;
        if (spot && drama && layer) this.buildStageViews(layer.node, layer.w, layer.h, spot);
        if (spot && plan.input.kind === 'quarrel') this.showAnger(life);
        // 借錢不還：只有被欠的那位冒火
        if (spot && plan.input.kind === 'borrow') this.showAnger({ actor: life.actor, target: null });
        if (layer && lay && this.viewing()
            && shouldAskLord(this.lordAsked, plan.input.actorId, plan.input.targetId, this.o.season(), plan.input.kind, lay.fits)) {
            this.lordAsked[lordAskKey(plan.input.actorId, plan.input.targetId ?? '', this.o.season())] = true;
            this.lordPending = {
                weight, plan: played, slotSeq: this.o.slotSeq(), life, left: LORD_CHOICE_SEC,
                node: null, gather: spot ? GATHER_SEC : 0,
            };
            if (!spot) this.lordPending.node = this.buildLordPanel(layer.node, lay, life);
            return true;
        }
        this.perf = new StoryPerformance(weight, played, this.o.slotSeq(), spot && drama ? STAGED_TIMING : BUBBLE_TIMING);
        this.perfLife = life;
        this.perfReported = false;
        return true;
    }

    private tickLord(p: LordPending, dt: number, watching: boolean): void {
        if (p.slotSeq !== this.o.slotSeq() || this.o.interrupted([p.life.actor, p.life.target ?? ''])) { this.cancelLord(); return; }
        // 開著別的頁或小遊戲：不再等，當看戲照常演（演出本身會暫停）
        if (!watching) { this.resolveLord('watch'); return; }
        if (!p.node) {
            p.gather -= typeof dt === 'number' && dt > 0 ? dt : 0;
            if (p.gather > 0) return;
            const layer = this.o.lordLayer ? this.o.lordLayer() : null;
            const lay = layer ? layoutLordChoice(layer.w, layer.h, layer.avoid) : null;
            if (!layer || !lay || !lay.fits) { this.resolveLord('watch'); return; }
            p.node = this.buildLordPanel(layer.node, lay, p.life);
            this.raiseSkip();
            return;
        }
        p.left -= typeof dt === 'number' && dt > 0 ? Math.min(dt, 1) : 0;
        if (p.left <= 0) this.resolveLord('watch');
    }

    /** 主公選了（或沒選＝看戲）：收掉三選一，照選擇開演 */
    public resolveLord(choice: LordChoice): void {
        const run = this.theater;
        if (run) { this.runTheater(run, run.perf.choose(choice === 'stop' ? 'persuade' : choice)); return; }
        const p = this.lordPending;
        if (!p) return;
        this.lordPending = null;
        this.closeLordViews(p);
        this.perfChoice = choice;
        // TODO lordDeeds 呼叫點：主公插手的紀錄要接功績時，從這裡讀 choice（目前只在事件簿記 lord_step_in，不另存）
        this.perf = new StoryPerformance(p.weight, applyLordChoice(p.plan, choice), this.o.slotSeq(), this.staged ? PICKED_TIMING : BUBBLE_TIMING);
        this.perfLife = p.life;
        this.perfReported = false;
    }

    /** 正在等主公選（三選一畫面開著） */
    public isLordPending(): boolean {
        return this.lordPending !== null || this.theater?.perf.phase === 'ask';
    }

    /** 等主公時被打斷（換時段、被抓、進劇情）：不問、不 emit，排程器當沒演成 */
    private cancelLord(): void {
        const p = this.lordPending;
        if (!p) return;
        this.lordPending = null;
        this.closeLordViews(p);
        this.clearStage(p.life);
        this.forced = false;
        this.director.done(p.weight, null, this.clock.atSec);
    }

    private closeLordViews(p: LordPending): void {
        if (p.node && p.node.isValid) p.node.destroy();
    }

    /** 跳過小劇場：事情照樣結算，直接收場 */
    public skipStory(): void {
        const run = this.theater;
        if (run) { this.closePeek(); this.runTheater(run, run.perf.skip()); return; }
        if (this.lordPending) this.resolveLord('watch');
        this.closePeek();
        const perf = this.perf;
        if (perf) this.runCues(perf, perf.skip());
    }

    /** 跳過鈕永遠在最上層：三選一後開、不可蓋住它 */
    private raiseSkip(): void {
        const skip = this.stageNodes[1];
        if (skip && skip.isValid && skip.parent && typeof skip.setSiblingIndex === 'function') skip.setSiblingIndex(skip.parent.children.length - 1);
    }

    private buildStageViews(parent: Node, w: number, h: number, spot: Rect): void {
        const dim = this.buildDim(parent, w, h, spot);
        const bh = layoutFindButton(w, h).h;
        const r = storySkipRect(w, h, bh);
        const bw = r.w;
        const skip = newUiNode('LifeStorySkip', parent);
        placeBox(skip, r.x, r.y, r.w, r.h);
        this.roundBox(skip, bw, bh, 'FFF6E0');
        this.label(skip, 'Text', this.o.tr('life.theater.skip', '跳過'), { x: 0, y: 0, w: bw, h: bh }, bh * 0.4);
        skip.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        skip.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.skipStory(); });
        this.stageNodes = [dim, skip];
    }

    /** 兩人以外的畫面壓暗（不吃觸控）：一張放射漸層貼圖＋外圍四塊同 alpha 矩形；貼圖做不出來就整片淡暗幕 */
    private buildDim(parent: Node, w: number, h: number, spot: Rect): Node {
        const root = newUiNode('LifeStoryDim', parent);
        const g = root.addComponent(Graphics);
        const frame = spotFrame();
        const sq = spotlightSquare(spot);
        g.fillColor = hexToColor('000000', SPOT_DIM_ALPHA);
        const boxes = frame ? spotlightSurround(sq, w, h) : [{ x: -w, y: -h, w: w * 2, h: h * 2 }];
        boxes.forEach((q) => g.rect(q.x, q.y, q.w, q.h));
        g.fill();
        if (frame) {
            const light = newUiNode('Light', root);
            const sprite = light.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            placeBox(light, sq.x, sq.y, sq.w, sq.h);
        }
        return root;
    }

    /** 三顆配圖大按鈕（圖載不到時保留程式畫的暫代圖示）＋兩位當事人頭像與名字 */
    private buildLordPanel(parent: Node, lay: LordChoiceLayout, life: { actor: string; target: string | null }, heading?: string, peek = false): Node {
        const root = newUiNode('LifeLordChoice', parent);
        const nameOf = (id: string): string => (this.o.nameOf ? this.o.nameOf(id) : '');
        const ids = [life.actor, life.target ?? ''];
        const back = newUiNode('Back', root);
        placeBox(back, lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h);
        this.roundBox(back, lay.panel.w, lay.panel.h, 'FFF6E0');
        const title = heading ?? this.lineLordText('life.lord.title_pair').replace('{a}', nameOf(ids[0])).replace('{b}', nameOf(ids[1]));
        this.label(root, 'Title', title, lay.title, lay.font, 2);
        lay.avatars.forEach((r, i) => {
            const av = newUiNode(`Avatar_${i}`, root);
            placeBox(av, r.x, r.y, r.w, r.h);
            this.roundBox(av, r.w, r.h, 'E8D9BC');
            const realId = this.o.actors().find((a) => a.lifeId === ids[i])?.realId ?? ids[i];
            const path = pickPortraitPath(realId, (p) => resources.getInfoWithPath(p, Texture2D) !== null);
            const face = newUiNode('Face', av);
            this.paintGenericHead(face.addComponent(Graphics), r.w, r.h);
            // pickPortraitPath 回的路徑已含 /texture，loadPicture 會再接一次
            if (path) this.loadPicture(av, path.replace(/\/texture$/, ''), r.w / 2, r.h / 2, r.w * 0.92, face);
            this.label(root, `Name_${i}`, nameOf(ids[i]), lay.names[i], lay.names[i].h * 0.85);
        });
        const fills = ['F3D6C9', 'E6EEF5', 'F7E7B5'];
        const choices: ReadonlyArray<LordChoice | PeekChoice> = peek ? PEEK_CHOICES : LORD_CHOICES;
        for (let i = 0; i < choices.length && i < lay.buttons.length; i++) {
            const choice = choices[i];
            const r = lay.buttons[i];
            const btn = newUiNode(`${peek ? 'LifePeekBtn' : 'LifeLordBtn'}_${choice}`, root);
            placeBox(btn, r.x, r.y, r.w, r.h);
            this.roundBox(btn, r.w, r.h, fills[i]);
            const textH = lay.font * 1.25;
            const size = r.h - textH - 4;
            const icon = newUiNode('Icon', btn);
            if (peek) {
                icon.setPosition(r.w / 2, textH + size / 2, 0);
                paintCityEmote(icon.addComponent(Graphics), PEEK_EMOTE[choice as PeekChoice], size * 0.4);
            } else {
                const lord = choice as LordChoice;
                paintLordIcon(icon.addComponent(Graphics), lord, r.w / 2, textH + size / 2, size * 0.4);
                this.loadPicture(btn, `life/street/${LORD_ART[lord]}`, r.w / 2, textH + size / 2, size, icon);
            }
            const textKey = choice === 'greet' ? 'life.street.popup.greet' : peek ? `life.peek.${choice}` : `life.lord.choice.${choice}`;
            this.label(btn, 'Text', this.lineLordText(textKey), { x: 0, y: 0, w: r.w, h: textH }, lay.font);
            const stop = (e: EventTouch): void => { e.propagationStopped = true; };
            btn.on(Node.EventType.TOUCH_START, (e: EventTouch) => stop(e));
            btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                stop(e);
                if (peek) this.resolvePeek(choice as PeekChoice); else this.resolveLord(choice as LordChoice);
            });
        }
        return root;
    }

    private roundBox(n: Node, w: number, h: number, hex: string): void {
        const g = n.addComponent(Graphics);
        g.fillColor = hexToColor(hex);
        g.strokeColor = BUBBLE_EDGE;
        g.lineWidth = 2;
        g.roundRect(0, 0, w, h, 12);
        g.fill();
        g.stroke();
    }

    private label(parent: Node, name: string, text: string, r: Rect, font: number, maxLines = 1): void {
        const fit = fitText(text, r.w - 4, r.h, font, maxLines);
        const lb = makeLabel(parent, name, fit.font, BUBBLE_TEXT);
        lb.string = fit.lines.join('\n');
        lb.lineHeight = Math.round(fit.font * 1.25);
        fitLabel(lb, r.w, r.h);
        lb.enableWrapText = maxLines > 1;
        lb.node.setPosition(r.x, r.y, 0); // 節點錨點在左下角
    }

    /** 沒有頭像圖時的通用 Q 頭 */
    private paintGenericHead(g: Graphics, w: number, h: number): void {
        g.fillColor = hexToColor('3A2E1F');
        g.circle(w / 2, h * 0.56, w * 0.34);
        g.fill();
        g.fillColor = hexToColor('F2C9A0');
        g.circle(w / 2, h * 0.46, w * 0.29);
        g.fill();
        g.fillColor = hexToColor('3A2E1F');
        g.circle(w * 0.4, h * 0.46, w * 0.035);
        g.circle(w * 0.6, h * 0.46, w * 0.035);
        g.fill();
    }

    /** 圖載到才蓋上（並收掉暫代圖示）；載不到什麼都不做 */
    private loadPicture(parent: Node, path: string, cx: number, cy: number, size: number, placeholder?: Node): void {
        const artHold = this.artScope ??= services().resource.scope('LifeStory');
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex) return;
            artHold.hold(tex);
            if (!parent.isValid) return;
            const holder = newUiNode('Picture', parent);
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sp = holder.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            const art = cropFace(frame, path, tex);
            sp.spriteFrame = frame;
            const k = size / Math.max(art.width, art.height);
            placeBox(holder, cx - art.width * k / 2, cy - art.height * k / 2, art.width * k, art.height * k);
            if (placeholder && placeholder.isValid) placeholder.active = false;
        });
    }

    private lineLordText(key: string): string {
        return this.o.tr(key, LIFE_LORD_LINES_ZH[key] ?? '');
    }

    /** 台詞與浮字：跟大街按鈕、招牌同級的字 */
    private bigFont(): number {
        const layer = this.o.lordLayer ? this.o.lordLayer() : null;
        return layer ? Math.max(FONT_SIZE, Math.round(layoutFindButton(layer.w, layer.h).h * 0.36)) : FONT_SIZE;
    }

    /** 兩人頭上的怒氣符號（程式畫） */
    private showAnger(life: { actor: string; target: string | null }): void {
        [life.actor, life.target ?? ''].forEach((id) => {
            const root = this.rootOf(id);
            if (!root) return;
            const r = this.angerR();
            const n = newUiNode(ANGER_NODE, root);
            const p = angerPosOf(root, this.o.bodyH(id), r);
            n.setPosition(p.x, p.y, 0);
            const g = n.addComponent(Graphics);
            g.strokeColor = hexToColor('D62828');
            g.lineWidth = Math.max(3, r * 0.3);
            [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy]) => {
                g.moveTo(sx * r, sy * r * 0.3);
                g.lineTo(sx * r * 0.3, sy * r * 0.3);
                g.lineTo(sx * r * 0.3, sy * r);
            });
            g.stroke();
        });
    }

    private angerR(): number {
        return Math.max(12, this.o.headH() * 0.4);
    }

    /** 兩人走到定位時身高、朝向會變：怒氣每幀跟著頭 */
    private followAnger(): void {
        const life = this.perfLife ?? this.lordPending?.life;
        if (!life) return;
        [life.actor, life.target ?? ''].forEach((id) => {
            const root = this.rootOf(id);
            const n = root ? root.getChildByName(ANGER_NODE) : null;
            if (!root || !n || !n.isValid) return;
            const p = angerPosOf(root, this.o.bodyH(id), this.angerR());
            n.setPosition(p.x, p.y, 0);
        });
    }

    /** 好感加減浮字 */
    private floatAffinity(n: number): void {
        const life = this.perfLife;
        if (!life) return;
        const key = n > 0 ? 'up' : n < 0 ? 'down' : 'same';
        const text = this.lineLordText(`life.lord.affinity.${key}`).replace('{n}', String(Math.abs(n)));
        const font = this.bigFont();
        const root = this.rootOf(life.actor);
        if (root) {
            const other = life.target ? this.rootOf(life.target) : null;
            const pos = layoutAffinityFloat(
                { x: root.position?.x ?? 0, y: root.position?.y ?? 0, bodyH: this.o.bodyH(life.actor) },
                other && life.target ? { x: other.position?.x ?? 0, y: other.position?.y ?? 0, bodyH: this.o.bodyH(life.target) } : null,
                font * 1.4,
            );
            const node = newUiNode(FLOAT_NODE, root);
            node.setPosition(pos.x, pos.y, 0);
            const lb = makeLabel(node, 'Text', font, hexToColor(n > 0 ? '1E7B34' : n < 0 ? 'C0392B' : '6B5B45'));
            lb.string = text;
            lb.enableOutline = true;
            lb.outlineColor = BUBBLE_FILL;
            lb.outlineWidth = Math.max(2, Math.round(font * 0.12));
            fitLabel(lb, font * 8, font * 1.4);
            lb.node.setPosition(-font * 4, -font * 0.7, 0);
            this.floats.push({ node, maxY: pos.maxY });
        }
    }

    /** 收掉走到一起的演出（怒氣、浮字），兩人回原位 */
    private clearStage(life: { actor: string; target: string | null }): void {
        [life.actor, life.target ?? ''].forEach((id) => {
            this.removeChild(id, ANGER_NODE);
            this.removeChild(id, FLOAT_NODE);
        });
        this.floats = [];
        this.stageNodes.forEach((n) => { if (n.isValid) n.destroy(); });
        this.stageNodes = [];
        if (this.staged) this.o.stage?.end(this.perfReported && this.perf?.plan.input.kind === 'quarrel');
        this.staged = false;
    }

    /** 有事件正在演或在等主公選（大街閒聊要讓路） */
    public isPerforming(): boolean {
        return !!this.perf || !!this.lordPending || !!this.theater;
    }

    /** 點這個人要不要擋圓形選單：三選一、小劇場開著全擋；一般演出只擋參與者 */
    public blocksMenu(lifeId: string): boolean {
        if (this.lordPending || this.theater) return true;
        const life = this.perf ? this.perfLife : null;
        return !!life && (life.actor === lifeId || life.target === lifeId);
    }

    /** 正在演小劇場（教學條要先收起來） */
    public isDrama(): boolean {
        if (this.theater) return true;
        const plan = this.lordPending ? this.lordPending.plan : this.perf?.plan;
        return !!plan && theaterOf(plan.input) !== null;
    }

    private moversArrived(perf: StoryPerformance): boolean {
        const life = this.perfLife;
        if (!life) return true;
        const want: string[] = [];
        if (perf.plan.moveTo !== null) want.push(life.actor);
        if (perf.plan.targetMoveTo !== null && life.target) want.push(life.target);
        const list = this.o.actors();
        for (let i = 0; i < want.length; i++) {
            const a = list.find((x) => x.lifeId === want[i]);
            if (!a || !a.arrived) return false;
        }
        return true;
    }

    private runCues(perf: StoryPerformance, cues: StoryCue[]): void {
        const life = this.perfLife;
        if (!life) return;
        for (let i = 0; i < cues.length; i++) {
            const cue = cues[i];
            if (cue === 'start') { this.clearIcon(); this.showIcon(life.actor, perf.plan); if (life.target) this.showIcon(life.target, perf.plan, perf.plan.input.kind === 'borrow' ? 'sorry' : undefined); }
            else if (cue === 'walk') { if (!this.startWalk(perf, life)) { this.cancelStory(); return; } }
            else if (cue === 'say') { this.clearIcon(); this.say(life.actor, perf.plan.lineKeys.actor, emoteOfPlan(perf.plan)); this.react(life.actor, perf.plan); }
            else if (cue === 'reply') { if (life.target && perf.plan.lineKeys.target) { this.say(life.target, perf.plan.lineKeys.target, emoteOfPlan(perf.plan)); this.react(life.target, perf.plan); this.noteSeen('reply', perf); } }
            else if (cue === 'commit') this.commit(perf);
            else if (cue === 'end') { this.clearVisuals(); this.perf = null; this.perfLife = null; this.perfChoice = null; this.forced = false; }
        }
    }

    private react(lifeId: string, plan: StoryPlan): void {
        if (!this.staged || loadReduceMotionPref()) return;
        this.o.stage?.react(lifeId, (plan.input.kind === 'quarrel' || plan.input.kind === 'borrow') && plan.input.outcome === 'fail' ? 'shake' : 'hop');
    }

    private startWalk(perf: StoryPerformance, life: { actor: string; target: string | null }): boolean {
        const open = this.o.openScenes();
        const plan = perf.plan;
        const dest = plan.moveTo ?? plan.targetMoveTo;
        if (dest !== null && open.indexOf(dest) < 0) return false; // 目的店這時打烊了：不去
        if (plan.moveTo !== null && !this.o.walkTo(life.actor, plan.moveTo)) return false;
        if (plan.targetMoveTo !== null && life.target && !this.o.walkTo(life.target, plan.targetMoveTo)) return false;
        return true;
    }

    private commit(perf: StoryPerformance): void {
        this.noteSeen('commit', perf);
        const plan = perf.plan;
        const t = plan.input.targetId;
        const before = t === null ? 0 : this.o.affinityOf(plan.input.actorId, t);
        const res = commitStory(plan, {
            emit: (input) => this.log.emit({ ...input, extra: { ...(input.extra ?? {}), rule: plan.ruleId, ...(plan.recordRule ? { ruleId: plan.recordRule } : {}) } }),
            applyFriendship: (id, a, b) => this.o.applyFriendship(id, a, b),
            addMood: (real, d) => { const life = this.realToLife[real]; if (life) this.o.addMood(life, d); },
        });
        this.perfReported = true;
        if (this.staged && t !== null) this.floatAffinity(Math.round(this.o.affinityOf(plan.input.actorId, t) - before));
        this.director.done(perf.weight, res.event ?? { actorId: plan.input.actorId, targetId: plan.input.targetId }, this.clock.atSec);
        // 結算後只記一次；好感、心情已在 commitStory 套完，record 本身不再動它們
        if (res.event) this.record(res.event);
        // 主公插手：記 lord_step_in 進事件簿（前因＝這次吵架）；不進存檔，免得蓋掉吵架的接續
        const choice = this.perfChoice;
        this.perfChoice = null;
        if (choice !== null) {
            this.log.emit({
                ...plan.input, kind: 'lord_step_in', outcome: lordEventOutcome(choice), causeId: res.event ? res.event.id : null,
                effects: {}, extra: { choice },
            });
        }
    }

    // ───────────────────────────── 短劇 ─────────────────────────────

    private readyTheaters(): TheaterEntry[] {
        return playableTheaters(this.theaters, (key) => isShowableLine(this.lineText(key), key));
    }

    /** 今天這幾對演過的不算（換天清掉） */
    private rollTheaterDay(): void {
        const day = dayOfSeq(this.o.slotSeq());
        if (day !== this.theaterDay) { this.theaterDay = day; this.theaterPlayed = []; this.theaterSeen = []; }
    }

    /** onStageOnly＝false：別的場景裡沒顯示的人也算（手動看戲會先帶玩家過去） */
    private theaterFree(list: readonly StoryHostActor[], onStageOnly: boolean): StoryHostActor[] {
        const atSec = this.clock.atSec;
        return list.filter((a) => isAdultId(a.realId) && !a.busy && (!onStageOnly || a.onStage !== false) && !!a.root && a.root.isValid && !this.director.actorBlocked(a.realId, atSec));
    }

    private theaterAt(ready: readonly TheaterEntry[], sceneId: string, here: readonly StoryHostActor[], rng: () => number) {
        return pickTheater(ready.filter((t) => this.theaterSeen.indexOf(t.id) < 0), {
            sceneId, presentIds: here.map((a) => a.realId), lordPresent: true,
            relationOf: (a, b) => (this.o.relationOf ? this.o.relationOf(a, b) : theaterRelationFromAffinity(this.o.affinityOf(a, b))),
            killKinOf: (a, b) => (this.o.killKinOf ? this.o.killKinOf(a, b) : this.o.affinityOf(a, b) <= -60),
            playedPairKeysToday: this.theaterPlayed, rng,
        });
    }

    /** 手動看戲用的固定亂數：同一時段泡泡指的和實際演的是同一齣 */
    private readonly slotRng = (): number => (this.o.slotSeq() * 0.618) % 1;

    /** 現在有戲可演的場景與領頭的人（不排戲、不擲機率）；onStageOnly＝只看畫面上的人 */
    public theaterSpots(onStageOnly: boolean): { sceneId: string; leadLifeId: string }[] {
        if (this.disposed || this.theater || this.lordPending) return [];
        const ready = this.readyTheaters();
        if (ready.length === 0) return [];
        this.rollTheaterDay();
        const free = this.theaterFree(this.o.actors(), onStageOnly);
        const out: { sceneId: string; leadLifeId: string }[] = [];
        const seen: string[] = [];
        free.forEach((actor) => {
            const sceneId = actor.sceneId;
            if (seen.indexOf(sceneId) >= 0) return;
            seen.push(sceneId);
            const here = free.filter((a) => a.sceneId === sceneId);
            const play = this.theaterAt(ready, sceneId, here, this.slotRng);
            if (play) out.push({ sceneId, leadLifeId: here.filter((a) => a.realId === play.ids[0])[0].lifeId });
        });
        return out;
    }

    /** 玩家點了看戲：演這個場景的戲（不擲機率；好感照舊走每對每季上限）。沒得演或沒在看回 false */
    public playTheater(sceneId: string): boolean {
        if (this.theater) return true;
        if (this.disposed || !this.o.watching() || !this.theaterSpots(true).some((s) => s.sceneId === sceneId)) return false;
        if (this.lordPending) this.cancelLord();
        if (this.perf) this.cancelStory();
        this.forced = false;
        this.realToLife = {};
        return this.beginTheater('small', this.o.actors(), sceneId);
    }

    /** 有翻譯、人數關係場景相符、今天這幾對沒演過，才開一齣；否則回 false 走平常的事。only＝玩家指定場景（不擲機率） */
    private beginTheater(weight: LifeHappeningWeight, list: readonly StoryHostActor[], only?: string): boolean {
        const ready = this.readyTheaters();
        if (ready.length === 0 || (only === undefined && this.rnd() >= THEATER_CHANCE)) return false;
        this.rollTheaterDay();
        const free = this.theaterFree(list, true);
        const scenes: string[] = [];
        free.forEach((a) => { if (scenes.indexOf(a.sceneId) < 0 && (only === undefined || a.sceneId === only)) scenes.push(a.sceneId); });
        for (let s = 0; s < scenes.length; s++) {
            const here = free.filter((a) => a.sceneId === scenes[s]);
            const play = this.theaterAt(ready, scenes[s], here, only === undefined ? this.rnd : this.slotRng);
            if (!play) continue;
            const ids = play.ids.map((real) => here.filter((a) => a.realId === real)[0].lifeId);
            play.ids.forEach((real, i) => { this.realToLife[real] = ids[i]; });
            const run: TheaterRun = {
                weight, perf: new TheaterPerformance(play.theater), ids, realIds: play.ids.slice(), sceneId: scenes[s], slotSeq: this.o.slotSeq(), node: null,
            };
            this.theater = run;
            this.perfAge = 0;
            this.perfLife = { actor: ids[0], target: ids[1] };
            const spot = this.o.stage && this.viewing() ? this.o.stage.begin(ids[0], ids[1], !loadReduceMotionPref()) : null;
            this.staged = !!spot;
            const layer = this.o.lordLayer ? this.o.lordLayer() : null;
            if (spot && layer) this.buildStageViews(layer.node, layer.w, layer.h, spot);
            return true;
        }
        return false;
    }

    private tickTheater(run: TheaterRun, dt: number, watching: boolean): void {
        if (run.slotSeq !== this.o.slotSeq() || this.o.interrupted(run.ids)) { this.cancelStory(); return; }
        if (!watching) {
            // 開著別的頁：問主公中就當看戲，其餘暫停（超過上限由 expire 收掉）
            if (run.perf.phase === 'ask') this.runTheater(run, run.perf.choose('watch'));
            return;
        }
        this.runTheater(run, run.perf.tick(dt));
    }

    private runTheater(run: TheaterRun, cues: TheaterCue[]): void {
        for (let i = 0; i < cues.length && this.theater === run; i++) {
            const cue = cues[i];
            if (cue.type === 'beat') this.theaterBeat(run, cue.index);
            else if (cue.type === 'ask') this.theaterAsk(run);
            else if (cue.type === 'ending') this.theaterEnd(run, cue.ending);
            else if (cue.type === 'commit') this.theaterCommit(run, cue.ending);
            else {
                this.director.done(run.weight, { actorId: run.realIds[0], targetId: run.realIds[1] }, this.clock.atSec);
                this.closeTheater(run);
            }
        }
    }

    /** 三拍輪流講；講的人動一下，聽的人頭上出表情 */
    private theaterBeat(run: TheaterRun, index: number): void {
        const speaker = run.ids[index % run.ids.length];
        const listener = run.ids[(index + 1) % run.ids.length];
        run.ids.forEach((id) => { this.removeChild(id, BUBBLE_NODE); this.removeChild(id, ICON_NODE); });
        this.say(speaker, run.perf.theater.beatKeys[index]);
        this.emote(listener, index === 0 ? 'question' : index === 1 ? 'exclaim' : 'sweat');
        if (this.staged && !loadReduceMotionPref()) this.o.stage?.react(speaker, index === 2 ? 'shake' : 'hop');
    }

    /** 問主公；畫面放不下或沒在看就當看戲 */
    private theaterAsk(run: TheaterRun): void {
        const layer = this.o.lordLayer && this.viewing() ? this.o.lordLayer() : null;
        const lay = layer ? layoutLordChoice(layer.w, layer.h, layer.avoid) : null;
        if (!layer || !lay || !lay.fits) { this.runTheater(run, run.perf.choose('watch')); return; }
        run.ids.forEach((id) => this.removeChild(id, ICON_NODE));
        run.node = this.buildLordPanel(layer.node, lay, { actor: run.ids[0], target: run.ids[1] }, this.o.tr(run.perf.theater.titleKey, '') || undefined);
        this.raiseSkip();
    }

    private theaterEnd(run: TheaterRun, ending: TheaterEnding): void {
        if (run.node && run.node.isValid) run.node.destroy();
        run.node = null;
        run.ids.forEach((id) => { this.removeChild(id, BUBBLE_NODE); this.removeChild(id, ICON_NODE); });
        this.say(run.ids[0], ending.textKey);
        const up = ending.affinityTier.indexOf('升') >= 0;
        if (ending.affinityTier === '大降') this.showAnger({ actor: run.ids[0], target: run.ids[1] });
        else run.ids.forEach((id, i) => { if (i > 0) this.emote(id, up ? 'heart' : 'anger'); });
        if (this.staged && !loadReduceMotionPref()) run.ids.forEach((id) => this.o.stage?.react(id, up ? 'hop' : 'shake'));
    }

    /** 結算：每一對套一次好感動作；大升／大降另記進兩人的人生檔案 */
    private theaterCommit(run: TheaterRun, ending: TheaterEnding): void {
        const tier = ending.affinityTier;
        const action = affinityActionForTier(tier);
        const ids = run.realIds;
        const before = this.o.affinityOf(ids[0], ids[1]);
        this.opening.noteDrama();
        this.theaterSeen.push(run.perf.theater.id);
        this.theaterPlayed = markTheaterPlayed(this.theaterPlayed, {
            theater: run.perf.theater, ids, pairKeys: ids.reduce<string[]>((out, a, i) => out.concat(ids.slice(i + 1).map((b) => lifePairKey(a, b))), []),
        });
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                if (action !== null) this.o.applyFriendship(action, ids[i], ids[j]);
                if (tier !== '大升' && tier !== '大降') continue;
                const up = tier === '大升';
                this.record(this.log.emit({
                    kind: up ? 'befriend' : 'quarrel', weight: 'big', actorId: ids[i], targetId: ids[j], outcome: up ? 'success' : 'fail', sceneId: run.sceneId,
                    season: this.o.season(), slotSeq: this.o.slotSeq(), atSec: this.clock.atSec, causeId: null,
                    reason: up ? 'relation.friend' : 'relation.rival', effects: {}, extra: { ruleId: `theater_${run.perf.theater.id}` },
                }));
            }
        }
        if (this.staged && action !== null) this.floatAffinity(Math.round(this.o.affinityOf(ids[0], ids[1]) - before));
    }

    /** 收場（演完或取消）：三選一、泡泡、表情、壓暗、站位全收 */
    private closeTheater(run: TheaterRun): void {
        this.theater = null;
        if (run.node && run.node.isValid) run.node.destroy();
        run.ids.forEach((id) => { [ICON_NODE, BUBBLE_NODE, ANGER_NODE, FLOAT_NODE].forEach((name) => this.removeChild(id, name)); });
        this.clearStage({ actor: run.ids[0], target: run.ids[1] });
        this.perfLife = null;
    }

    private emote(lifeId: string, kind: Parameters<typeof paintCityEmote>[1]): void {
        const root = this.rootOf(lifeId);
        if (!root) return;
        const r = Math.max(10, this.o.headH() * 0.35);
        const n = newUiNode(ICON_NODE, root);
        n.setPosition(0, this.o.bodyH(lifeId) + r * 1.2, 0);
        paintCityEmote(n.addComponent(Graphics), kind, r);
    }

    // ───────────────────────────── 存檔接續 ─────────────────────────────

    /** 生活層 id → 正式 id 對照（與畫面 actors() 同步；寫入與讀取都用這一份） */
    private idMap(): Record<string, string> {
        const m: Record<string, string> = {};
        const list = this.o.actors();
        for (let i = 0; i < list.length; i++) {
            if (!Object.prototype.hasOwnProperty.call(m, list[i].lifeId)) m[list[i].lifeId] = list[i].realId;
        }
        return m;
    }

    /** 每個時段開始時讀一次存檔快照；同一時段內不重讀 */
    private ensureSaved(): void {
        const slot = this.o.slotSeq();
        if (this.savedSlot === slot) return;
        this.saved = this.o.readStory ? this.o.readStory() : emptyLifeStory();
        this.savedSlot = slot;
    }

    /** 本次遊玩事件簿裡某些人的個人事件（讀信畫面用；id 換成正式 id） */
    public soloEvents(): LifeHappening[] {
        const map = this.idMap();
        const ids = Object.keys(map).map((k) => map[k]);
        const out: LifeHappening[] = [];
        ids.forEach((realId) => {
            this.o.actors().filter((a) => a.realId === realId).forEach((a) => {
                const found = this.log.recentOf(a.lifeId, 20).concat(a.lifeId === realId ? [] : this.log.recentOf(realId, 20));
                found.forEach((e) => { if (e.targetId === null && !out.some((o) => o.id === e.id)) out.push({ ...e, actorId: realId }); });
            });
        });
        return out.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    }

    /**
     * 某人（生活層 id 與正式 id 都給）有時段的實際事件地點：存檔大事（舊的在前）＋本次事件簿（舊的在前）。
     * 作息時間軸用它蓋過公式算的走過格子（actualPastScenes 再依季與今天篩）。
     */
    public actualSpotsOf(lifeId: string, realId: string): ActualSpot[] {
        this.ensureSaved();
        const out: ActualSpot[] = [];
        this.saved.big.forEach((ev) => {
            if (ev.actorId === realId || ev.targetId === realId) out.push({ season: ev.season, slotSeq: ev.slotSeq, sceneId: ev.sceneId });
        });
        const live = this.log.recentOf(lifeId, LIFE_HAPPENING_LOG_MAX).concat(lifeId === realId ? [] : this.log.recentOf(realId, LIFE_HAPPENING_LOG_MAX));
        live.reverse().forEach((e) => out.push({ season: e.season, slotSeq: e.slotSeq, sceneId: e.sceneId }));
        return out;
    }

    /** 已在別處結算好的事（例：打工工錢已入帳）：只記進事件簿與存檔，不再動好感、心情，也不再發錢 */
    public emitSettled(input: LifeHappeningInput): LifeHappening {
        const ev = this.log.emit(input);
        this.record(ev);
        return ev;
    }

    /** 記一件已結算的事（接 session.recordLifeStory；沒接就不做）。id 先換成正式 id；之後快照標為過期 */
    public record(h: LifeHappening): void {
        if (this.disposed || !this.o.recordStory) return;
        const map = this.idMap();
        this.o.recordStory({
            ...h,
            actorId: storyRealId(map, h.actorId),
            targetId: h.targetId === null ? null : storyRealId(map, h.targetId),
        });
        this.savedSlot = -1;
    }

    /** 兩人在存檔裡最近的事（新的在前，最多 3 件）；輸入可以是生活層或正式 id */
    public savedPair(a: string, b: string): LifeStoryPairEvent[] {
        this.ensureSaved();
        const map = this.idMap();
        return lastPairEvents(this.saved, storyRealId(map, a), storyRealId(map, b));
    }

    /** 規則引擎用：目前在場的人兩兩之間，存檔裡各對最近一件事 */
    private carriedFor(realIds: readonly string[]): ReturnType<typeof carriedMemoriesOf> {
        this.ensureSaved();
        return carriedMemoriesOf((a, b) => lastPairEvents(this.saved, a, b), realIds);
    }

    /** 取消：不 emit、不扣好感；圖示與泡泡清掉；通知排程器沒演成 */
    public cancelStory(): void {
        this.closePeek();
        if (this.lordPending) this.cancelLord();
        const run = this.theater;
        if (run) {
            this.closeTheater(run);
            this.director.done(run.weight, null, this.clock.atSec);
            return;
        }
        this.closePeek();
        const perf = this.perf;
        if (!perf) return;
        perf.cancel();
        this.clearVisuals();
        this.perf = null;
        this.perfLife = null;
        this.perfChoice = null;
        this.forced = false;
        if (!this.perfReported) {
            this.perfReported = true;
            this.director.done(perf.weight, null, this.clock.atSec);
        }
    }

    // ───────────────────────────── 畫面：圖示與泡泡 ─────────────────────────────

    private rootOf(lifeId: string): Node | null {
        const a = this.o.actors().find((x) => x.lifeId === lifeId);
        return a && a.root && a.root.isValid ? a.root : null;
    }

    private showIcon(lifeId: string, plan: StoryPlan, override?: 'sorry'): void {
        const root = this.rootOf(lifeId);
        const info = whyOf(plan.input.reason);
        if (!root || !info) return;
        const h = this.o.headH();
        const r = Math.max(10, h * 0.35);
        const n = newUiNode(ICON_NODE, root);
        n.setPosition(0, this.o.bodyH(lifeId) + r * 1.2, 0);
        n.addComponent(Graphics);
        paintCityEmote(n.getComponent(Graphics)!, emoteOfWhyIcon(override ?? info.icon), r);
    }

    private clearIcon(): void {
        const life = this.perfLife;
        if (!life) return;
        this.removeChild(life.actor, ICON_NODE);
        if (life.target) this.removeChild(life.target, ICON_NODE);
    }

    private removeChild(lifeId: string, name: string): void {
        const root = this.rootOf(lifeId);
        const n = root ? root.getChildByName(name) : null;
        if (n && n.isValid) n.destroy();
    }

    private lineText(key: string): string {
        return this.o.tr(key, LIFE_STORY_LINES_ZH[key] ?? LIFE_LORD_LINES_ZH[key] ?? theaterLine(key));
    }

    private say(lifeId: string, key: string, emote: CityEmote = 'exclaim'): void {
        let text = this.streetVoice(lifeId, key) ?? this.lineText(key);
        const realId = this.o.actors().find((a) => a.lifeId === lifeId)?.realId ?? lifeId;
        // 未成年不講喝酒句：換同一組的另一句
        if (isLineBlockedFor(realId, text)) text = this.lineText(key.replace(/\.[01]$/, (n) => (n === '.0' ? '.1' : '.0')));
        if (isLineBlockedFor(realId, text)) return;
        if (isShowableLine(text, key)) this.showBubble(lifeId, text, emote);
    }

    /** 大街閒聊鍵換成本人台詞 */
    private streetVoice(lifeId: string, key: string): string | null {
        const pair = key.indexOf('life.street.chat.') === 0 ? this.peekPair() : null;
        if (!pair?.target || !this.o.voiceLine) return null;
        const opening = lifeId === pair.actor;
        return this.o.voiceLine(lifeId, opening ? pair.target : pair.actor, opening ? 0 : 1);
    }

    /** 泡泡＝左邊動作圖示＋一句話 */
    private showBubble(lifeId: string, text: string, emote: CityEmote): void {
        const root = this.rootOf(lifeId);
        if (!root || !text) return;
        this.removeChild(lifeId, BUBBLE_NODE);
        const font = this.bigFont();
        const iconW = Math.round(font * 1.6);
        const lay = layoutBubble(text, font, PAD_X, MIN_W, bubbleMaxWidth(font * 9 + PAD_X * 2) - iconW);
        const w = lay.w + iconW;
        const boxH = lay.h;
        const box = paintBubble(root, BUBBLE_NODE, w, boxH, this.o.bodyH(lifeId) + 4, BUBBLE_FILL, BUBBLE_EDGE, this.canPeek());
        const lb: Label = makeLabel(box, 'Text', font, BUBBLE_TEXT);
        lb.lineHeight = lay.lineH;
        lb.string = lay.lines.join('\n');
        fitLabel(lb, lay.w, boxH, PAD_X);
        lb.node.setPosition(iconW + PAD_X, 0, 0);
        lb.enableWrapText = true;
        const icon = newUiNode('Emote', box);
        icon.setPosition(PAD_X / 2 + iconW / 2, boxH / 2, 0);
        paintCityEmote(icon.addComponent(Graphics), emote, font * 0.6);
        if (this.canPeek()) {
            box.on?.(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
            box.on?.(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.openPeek(); });
        }
    }

    /** 兩人的互動、吵架、短劇都能插手；正在問主公時不行 */
    private canPeek(): boolean {
        const run = this.theater;
        const now = run ?? this.perf;
        if (!now || this.peek || this.lordPending || this.peeked === now) return false;
        return run ? run.perf.phase !== 'ask' : !!this.perfLife?.target;
    }

    /** 點泡泡進去看：兩人走到一起、跳出三選一；沒有版面（店內）就不動作 */
    public openPeek(): void {
        const life = this.peekPair();
        const now = this.theater ?? this.perf;
        if (!life || !life.target || !now || !this.canPeek() || !this.viewing()) return;
        const layer = this.o.lordLayer ? this.o.lordLayer() : null;
        const lay = layer ? layoutLordChoice(layer.w, layer.h, layer.avoid) : null;
        if (!layer || !lay || !lay.fits) return;
        if (!this.theater && !this.staged && this.o.stage) {
            const spot = this.o.stage.begin(life.actor, life.target, !loadReduceMotionPref());
            this.staged = !!spot;
            if (spot) this.buildStageViews(layer.node, layer.w, layer.h, spot);
        }
        this.peeked = now;
        this.peek = { phase: 'ask', left: LORD_CHOICE_SEC, node: this.buildLordPanel(layer.node, lay, life, this.lineLordText('life.peek.title'), true) };
        this.raiseSkip();
    }

    /** 插手時的兩位當事人：短劇取前兩位 */
    private peekPair(): { actor: string; target: string | null } | null {
        const run = this.theater;
        return run ? { actor: run.ids[0], target: run.ids[1] } : this.perfLife;
    }

    /** 插手：只換台詞與表情 */
    public resolvePeek(choice: PeekChoice): void {
        const p = this.peek;
        const life = this.peekPair();
        if (!p || p.phase !== 'ask' || !life || !life.target) return;
        if (p.node && p.node.isValid) p.node.destroy();
        p.node = null;
        p.phase = 'react';
        p.left = PEEK_REACT_SEC;
        const ids = [life.actor, life.target];
        ids.forEach((id) => { this.removeChild(id, BUBBLE_NODE); this.removeChild(id, ICON_NODE); });
        const n = this.pick(ACTOR_CHAT_LINE_COUNT);
        const m = (n + 1 + this.pick(ACTOR_CHAT_LINE_COUNT - 1)) % ACTOR_CHAT_LINE_COUNT;
        const keys = choice === 'greet' ? [`life.street.chat.${n}`, `life.street.chat.${m}`]
            : choice === 'cheer' ? ['life.story.banter_rival.actor.0', 'life.story.banter_rival.target.0'] : null;
        ids.forEach((id, i) => {
            if (keys) this.say(id, keys[i], PEEK_EMOTE[choice]); else this.emote(id, PEEK_EMOTE[choice]);
            if (this.staged && choice !== 'ignore' && !loadReduceMotionPref()) this.o.stage?.react(id, 'hop');
        });
    }

    private tickPeek(p: { phase: 'ask' | 'react'; left: number }, dt: number, watching: boolean): void {
        const perf = this.theater ?? this.perf;
        const life = this.peekPair();
        if (!perf || !life || perf.slotSeq !== this.o.slotSeq() || this.o.interrupted([life.actor, life.target ?? ''])) { this.cancelStory(); return; }
        if (!watching) {
            if (p.phase === 'ask') this.resolvePeek('ignore');
            return;
        }
        p.left -= typeof dt === 'number' && dt > 0 ? Math.min(dt, 1) : 0;
        if (p.left > 0) return;
        if (p.phase === 'ask') { this.resolvePeek('ignore'); return; }
        // 反應看完：照原本結果結算收場
        this.closePeek();
        if (!this.theater && this.perf) this.runCues(this.perf, this.perf.skip()); // 短劇：接著演
    }

    private closePeek(): void {
        const p = this.peek;
        if (!p) return;
        this.peek = null;
        if (p.node && p.node.isValid) p.node.destroy();
    }

    private clearVisuals(): void {
        const life = this.perfLife;
        if (!life) return;
        const ids = [life.actor, life.target];
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            if (!id) continue;
            this.removeChild(id, ICON_NODE);
            this.removeChild(id, BUBBLE_NODE);
        }
        this.clearStage(life);
    }

    // ───────────────────────────── 對外查詢 ─────────────────────────────

    /** 這個人現在正在演（算忙） */
    public isBusy(lifeId: string): boolean {
        const life = this.perfLife;
        if (this.theater) return this.theater.ids.indexOf(lifeId) >= 0;
        return !!this.perf && !!life && (life.actor === lifeId || life.target === lifeId);
    }

    /** 點小人時的「為什麼」一句；沒有 reason 回 null */
    public whyLineFor(lifeId: string, realId: string): string | null {
        let reason: string | null = null;
        let seed = this.whyCount;
        if (this.perf && this.perf.live && this.perf.involves(realId)) reason = this.perf.plan.input.reason;
        else {
            const last = this.log.recentOf(realId, 1)[0];
            if (last) { reason = last.reason; seed = Number(last.id.replace(/\D/g, '')) || seed; }
        }
        const info = reason ? whyOf(reason) : null;
        if (!info) return null;
        this.whyCount++;
        const key = `${info.key}.${whyVariant(seed)}`;
        const text = this.o.tr(key, LIFE_WHY_FALLBACK_ZH[key] ?? '');
        return text && !isLineBlockedFor(realId, text) ? text : null;
    }

    /** 日常聊天提起往事：這個人最近和誰有事，有機會用那件事的台詞；沒有回 null */
    public recallLineFor(realId: string): string | null {
        const events = this.log.recentOf(realId, 3);
        const ev = events.find((e) => e.targetId !== null && typeof e.extra.rule === 'string');
        if (!ev || this.rnd() >= RECALL_CHANCE) return null;
        const side = ev.actorId === realId ? 'actor' : (LIFE_STORY_LINES_ZH[`life.story.${ev.extra.rule}.target.0`] ? 'target' : 'actor');
        const key = `life.story.${ev.extra.rule}.${side}.${this.rnd() < 0.5 ? 0 : 1}`;
        const text = this.lineText(key);
        return text && !isLineBlockedFor(realId, text) ? text : null;
    }

    public debugView(): StoryDebugView {
        return {
            phase: this.perf ? this.perf.phase : 'idle',
            recent: this.recent.map((e) => ({
                id: e.id, kind: e.kind, weight: e.weight, actorId: e.actorId, targetId: e.targetId, outcome: e.outcome,
                sceneId: e.sceneId, reason: e.reason, causeId: e.causeId, atSec: e.atSec,
            })),
        };
    }

    // ───────────────────────────── 收尾 ─────────────────────────────

    /** 劇場頭像與圖示借的圖；dispose() 時歸還 */
    private artScope: ResourceScope | null = null;

    public dispose(): void {
        if (this.disposed) return;
        try { this.cancelLord(); this.cancelStory(); } catch (e) { console.error('[LifeStoryHost.dispose] cancel 失敗', e); }
        this.disposed = true;
        this.artScope?.dispose();
        this.unsub?.();
        this.unsub = null;
        this.log.clear();
        this.recent = [];
    }
}

/** 主公三選一的暫代圖示（程式畫）：勸架＝停止牌、看戲＝眼睛、搧風點火＝火苗 */
/** 聚光圈貼圖只產生一次 */
let spotCache: SpriteFrame | null = null;
function spotFrame(): SpriteFrame | null {
    if (spotCache) return spotCache;
    try {
        const texture = new Texture2D();
        texture.reset({ width: SPOT_TEX_SIZE, height: SPOT_TEX_SIZE, format: Texture2D.PixelFormat.RGBA8888 });
        texture.uploadData(spotlightPixels(SPOT_TEX_SIZE, SPOT_DIM_ALPHA));
        const frame = new SpriteFrame();
        frame.texture = texture;
        frame.packable = false;
        spotCache = frame;
    } catch {
        return null;
    }
    return spotCache;
}

function paintLordIcon(g: Graphics, choice: LordChoice, cx: number, cy: number, r: number): void {
    g.lineWidth = 2;
    if (choice === 'stop') {
        g.fillColor = hexToColor('C0392B');
        g.circle(cx, cy, r);
        g.fill();
        g.fillColor = hexToColor('FFFFFF');
        g.rect(cx - r * 0.6, cy - r * 0.14, r * 1.2, r * 0.28);
        g.fill();
    } else if (choice === 'watch') {
        g.strokeColor = BUBBLE_TEXT;
        g.ellipse(cx, cy, r * 1.3, r * 0.75);
        g.stroke();
        g.fillColor = BUBBLE_TEXT;
        g.circle(cx, cy, r * 0.35);
        g.fill();
    } else {
        g.fillColor = hexToColor('E67E22');
        g.moveTo(cx, cy + r * 1.1);
        g.lineTo(cx - r * 0.8, cy - r * 0.2);
        g.lineTo(cx - r * 0.2, cy + r * 0.1);
        g.lineTo(cx, cy - r * 0.9);
        g.lineTo(cx + r * 0.3, cy + r * 0.1);
        g.lineTo(cx + r * 0.8, cy - r * 0.2);
        g.close();
        g.fill();
    }
}

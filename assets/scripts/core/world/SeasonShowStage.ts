/**
 * SeasonShowStage — 季末天下演出「舞台腳本」與播放狀態機（PROG-2-12240，docs/season-turn-world-show.md §3、§3A、§4）
 *
 * 純邏輯，不依賴 cc。吃 SeasonShowPlanner／Headlines／Rumor 的輸出，產出畫面層要演的東西：
 * - 哪些事件有 Q 頭組（上限 maxConcurrentGroups，預設 8；掉幀就在 season-show-tuning.json 降到 4）
 * - 段 2 特寫、段 3 傳聞字卡（印章「傳」）、段 4 揭曉字卡（印章「證」「訛」）、頭條
 * - 對話：不會自動出現，點某組才取得（點越多次態度輪流換：互嗆→勸降→求和）
 * - SeasonShowRunner：段落計時、略過本段（S 級特寫不可略過）、全部略過（S 級改靜態字卡）、兩倍速、頭條「知道了」
 * 數值皆暫定（provisional）。UI 文字一律由畫面層走 tr(key, zhTW)，這裡只給 key 與預設中文。
 */
import { GradedEvent, RumorRecord, ShowGrade } from './SeasonShowTypes';
import { Headline, HeadlineConfig, RevealedRumor, selectHeadlines } from './SeasonShowHeadlines';
import {
    DeviceTier, SEGMENT_ORDER, SeasonShowPlan, SeasonShowTuning, SegmentId, ShowMode, planSeasonShow, PlanSegment,
} from './SeasonShowPlanner';

export interface SeasonShowStageTuning extends SeasonShowTuning, HeadlineConfig {
    /** 舞台參數（暫定）；缺省時用裝置上限 */
    show?: { maxConcurrentGroups?: number; fxMaxConcurrent?: number };
}

export type GroupAnim = 'clash' | 'bow' | 'bump' | 'cheer' | 'flee' | 'march';
export type Stance = 'insult' | 'persuade' | 'peace';
export const STANCES: readonly Stance[] = ['insult', 'persuade', 'peace'];

export interface ShowGroup {
    eventId: string;
    grade: ShowGrade;
    kind: string;
    cityId?: string;
    /** 雙方君主／主將 id（缺第二方時用 'rival'，畫面層挑代替面孔） */
    sides: [string, string];
    anim: GroupAnim;
}

export interface ShowCard {
    eventId: string;
    grade: ShowGrade;
    kind: string;
    cityId?: string;
    /** 此事件有沒有 Q 頭組（超過上限的以旗與字卡表達） */
    hasHeads: boolean;
}

export interface RumorCard {
    eventId: string;
    rumorId?: string;
    /** 傳聞字卡 i18n key（來自 SeasonShowRumor 的 claimedText）；無紀錄時用一般傳聞 key */
    textKey: string;
    params: Record<string, string | number>;
    kind: string;
    cityId?: string;
}

export interface VerifyCard {
    rumorId: string;
    verdict: 'confirmed' | 'refuted';
}

export interface ShowScript {
    plan: SeasonShowPlan;
    /** 全部略過時使用的計畫（S 級靜態字卡） */
    planSkipAll: SeasonShowPlan;
    groups: ShowGroup[];
    worldCards: ShowCard[];
    closeups: ShowCard[];
    rumorCards: RumorCard[];
    verifyCards: VerifyCard[];
    headlines: Headline[];
    maxGroups: number;
    /** 事件 id → 分級事件，畫面層查細節用 */
    events: Map<string, GradedEvent>;
    /** 絕對季序（0 起算）；由 SeasonShowCycle 帶入，沒給就是 undefined */
    seasonIndex?: number;
}

export interface ShowScriptInput {
    tuning: SeasonShowStageTuning;
    mode?: ShowMode;
    graded: GradedEvent[];
    /** 本季新產生的傳聞（SeasonShowRumor.planRumors 的 records） */
    rumorRecords?: RumorRecord[];
    /** 本季揭曉的上季傳聞 */
    revealed?: RevealedRumor[];
    deviceTier?: DeviceTier;
    fastForwardRemaining?: number;
    /** 絕對季序（0 起算），原樣帶進 ShowScript.seasonIndex */
    seasonIndex?: number;
}

/** 同時跳動的 Q 頭組數上限：舞台參數與裝置上限取小 */
export function resolveMaxGroups(tuning: SeasonShowStageTuning, tier: DeviceTier = 'high'): number {
    const dev = tuning.device[tier].maxQHeadGroups;
    const cfg = tuning.show?.maxConcurrentGroups;
    return Math.max(0, typeof cfg === 'number' ? Math.min(cfg, dev) : dev);
}

export function animForKind(kind: string): GroupAnim {
    switch (kind) {
        case 'war': case 'city_attacked': case 'city_captured': case 'duel': return 'clash';
        case 'truce': case 'peace': return 'bow';
        case 'alliance': case 'marriage': case 'ally_letter': case 'ally_invite': return 'bump';
        case 'harvest': case 'festival': return 'cheer';
        case 'disaster': case 'unrest': return 'flee';
        default: return 'march';
    }
}

export function stanceForKind(kind: string): Stance {
    const a = animForKind(kind);
    return a === 'clash' ? 'insult' : a === 'bow' ? 'peace' : 'persuade';
}

function sides(e: GradedEvent): [string, string] {
    const a = e.event.actorIds ?? [];
    return [a[0] ?? 'lord_a', a[1] ?? 'rival'];
}

function toCard(g: GradedEvent, hasHeads: boolean): ShowCard {
    return { eventId: g.event.id, grade: g.grade, kind: g.event.kind, cityId: g.event.cityId, hasHeads };
}

export function buildShowScript(input: ShowScriptInput): ShowScript {
    const t = input.tuning;
    const tier = input.deviceTier ?? 'high';
    const maxGroups = resolveMaxGroups(t, tier);
    const rumorRecords = input.rumorRecords ?? [];
    const revealed = input.revealed ?? [];
    const headlines = selectHeadlines(t, { graded: input.graded, revealed });

    // Q 頭組：S／A／B 級，S 先；只在演出者（不含 C、D）
    const order: Record<ShowGrade, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };
    const big = input.graded
        .filter((g) => g.grade === 'S' || g.grade === 'A' || g.grade === 'B')
        .slice()
        .sort((a, b) => order[b.grade] - order[a.grade]
            || (b.event.magnitude ?? 0) - (a.event.magnitude ?? 0)
            || (a.event.id < b.event.id ? -1 : 1));
    const groups: ShowGroup[] = big.slice(0, maxGroups).map((g) => ({
        eventId: g.event.id, grade: g.grade, kind: g.event.kind, cityId: g.event.cityId, sides: sides(g), anim: animForKind(g.event.kind),
    }));
    const groupIds = new Set(groups.map((g) => g.eventId));

    const planInput = {
        graded: input.graded, rumorCount: rumorRecords.length, verifyCount: revealed.length,
        headlineCount: headlines.length, fastForwardRemaining: input.fastForwardRemaining, deviceTier: tier,
    };
    const plan = planSeasonShow(t, { ...planInput, mode: input.mode ?? 'normal' });
    const planSkipAll = planSeasonShow(t, { ...planInput, mode: 'skipAll' });
    const events = new Map<string, GradedEvent>();
    for (const g of input.graded) events.set(g.event.id, g);

    const seg = (id: SegmentId): PlanSegment | undefined => plan.segments.find((s) => s.id === id);
    const cardOf = (id: string): ShowCard | null => {
        const g = events.get(id);
        return g ? toCard(g, groupIds.has(id)) : null;
    };
    const pick = (ids: string[] | undefined): ShowCard[] => (ids ?? []).map(cardOf).filter((c): c is ShowCard => !!c);

    const byEvent = new Map<string, RumorRecord>();
    for (const r of rumorRecords) byEvent.set(r.sourceEventId, r);
    const rumorCards: RumorCard[] = [];
    for (const g of input.graded.filter((x) => x.grade === 'C').sort((a, b) => (a.event.id < b.event.id ? -1 : 1))) {
        const r = byEvent.get(g.event.id);
        rumorCards.push({
            eventId: g.event.id, rumorId: r?.rumorId, textKey: r?.claimedText ?? 'season_show.rumor.truth',
            params: r?.claimedParams ?? {}, kind: g.event.kind, cityId: g.event.cityId,
        });
    }

    return {
        plan, planSkipAll, groups,
        worldCards: pick(seg('worldMove')?.eventIds),
        closeups: pick(seg('closeup')?.eventIds),
        rumorCards,
        verifyCards: revealed.filter((r) => !!r.record.verdict)
            .map((r) => ({ rumorId: r.record.rumorId, verdict: r.record.verdict as 'confirmed' | 'refuted' })),
        headlines, maxGroups, events, seasonIndex: input.seasonIndex,
    };
}

// ---------------------------------------------------------------- 對話（點才出現）

export interface TalkLine { key: string; zhTW: string }

const TALK: Record<Stance, [string[], string[]]> = {
    insult: [
        ['你這點兵力也敢來？', '手下敗將，還不快退！'],
        ['少囂張，看誰先倒下！', '哼，嘴上功夫而已！'],
    ],
    persuade: [
        ['識時務者為俊傑，歸順吧。', '何苦硬撐，開城如何？'],
        ['想勸我？先過了我這關！', '話說得好聽，有誠意嗎？'],
    ],
    peace: [
        ['兩家交兵百姓受苦，不如言和。', '先放下兵器，坐下談談。'],
        ['也好，各退一步。', '依你，但糧草要補我一份。'],
    ],
};

function hash(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
}

/** 某組被點第 tapIndex 次（0 起算）時的兩句台詞；態度輪流換，起點依事件種類 */
export function dialogueFor(group: Pick<ShowGroup, 'eventId' | 'kind'>, tapIndex: number): { stance: Stance; lines: [TalkLine, TalkLine] } {
    const base = STANCES.indexOf(stanceForKind(group.kind));
    const stance = STANCES[(base + Math.max(0, tapIndex)) % STANCES.length];
    const variant = hash(group.eventId) % 2;
    const mk = (speaker: 0 | 1): TalkLine => ({
        key: `season_show.talk.${stance}.${speaker}.${variant}`,
        zhTW: TALK[stance][speaker][variant],
    });
    return { stance, lines: [mk(0), mk(1)] };
}

/** 所有對話的 key 與預設中文（i18n 申請檔與測試共用） */
export function allTalkLines(): TalkLine[] {
    const out: TalkLine[] = [];
    for (const s of STANCES) for (const sp of [0, 1] as const) for (let v = 0; v < 2; v++) {
        out.push({ key: `season_show.talk.${s}.${sp}.${v}`, zhTW: TALK[s][sp][v] });
    }
    return out;
}

// ---------------------------------------------------------------- 播放狀態機

export type RunnerSegment = { index: number; id: SegmentId; seconds: number; skippable: boolean; dismissable: boolean };

export class SeasonShowRunner {
    private _plan: SeasonShowPlan;
    private readonly _normal: SeasonShowPlan;
    private readonly _skipAllPlan: SeasonShowPlan;
    private readonly _tuning: SeasonShowTuning;
    private _index = -1;
    private _elapsed = 0;
    private _double = false;
    private _staticMode = false;
    private _done = false;

    constructor(script: Pick<ShowScript, 'plan' | 'planSkipAll'>, tuning: SeasonShowTuning) {
        this._normal = script.plan;
        this._plan = script.plan;
        this._skipAllPlan = script.planSkipAll;
        this._tuning = tuning;
        if (!script.plan.enabled) { this._done = true; return; }
        this._advance();
    }

    get done(): boolean { return this._done; }
    get staticMode(): boolean { return this._staticMode; }
    get doubleSpeed(): boolean { return this._double; }
    get elapsed(): number { return this._elapsed; }
    get plan(): SeasonShowPlan { return this._plan; }

    get current(): RunnerSegment | null {
        if (this._done) return null;
        const s = this._plan.segments[this._index];
        return { index: this._index, id: s.id, seconds: s.seconds, skippable: s.skippable, dismissable: !!s.dismissable };
    }

    /** 本段進度 0..1 */
    get progress(): number {
        const c = this.current;
        if (!c || c.seconds <= 0) return 1;
        return Math.min(1, this._elapsed / c.seconds);
    }

    /** 本段第幾張字卡（依時間平均分配） */
    beatIndex(count: number): number {
        if (count <= 0) return 0;
        return Math.min(count - 1, Math.floor(this.progress * count));
    }

    setDouble(on: boolean): void { this._double = on; }

    update(dt: number): void {
        const c = this.current;
        if (!c) return;
        // 兩倍速只加速可倍速的段；切身事（特寫、頭條）不倍速
        const fast = this._double && !this._staticMode && this._tuning.doubleSpeed.segments.indexOf(c.id) >= 0;
        this._elapsed += dt * (fast ? 1 / this._tuning.doubleSpeed.factor : 1);
        if (this._elapsed >= c.seconds) this._advance();
    }

    /** 略過本段；回傳是否真的略過（S 級特寫與頭條、縮回不可略過） */
    skipSegment(): boolean {
        const c = this.current;
        if (!c || !c.skippable) return false;
        this._advance();
        return true;
    }

    /** 全部略過：改用略過計畫，S 級改靜態字卡；已播過的段不重播 */
    skipAll(): void {
        if (this._done || this._staticMode) return;
        const from = Math.max(0, this._index);
        this._staticMode = true;
        this._plan = this._skipAllPlan;
        this._index = from - 1;
        // 已超過 closeup 的話就不會回頭；否則從 from 起找第一個沒被跳過的段
        this._advance();
    }

    /** 頭條「知道了」：提前結束頭條段 */
    dismissHeadline(): boolean {
        const c = this.current;
        if (!c || c.id !== 'headline' || !c.dismissable) return false;
        this._advance();
        return true;
    }

    private _advance(): void {
        this._elapsed = 0;
        for (let i = this._index + 1; i < this._plan.segments.length; i++) {
            const s = this._plan.segments[i];
            if (!s.skipped && s.seconds > 0) { this._index = i; return; }
        }
        this._index = this._plan.segments.length;
        this._done = true;
    }
}

export { SEGMENT_ORDER };

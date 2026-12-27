// @spec-source → docs/life-throw-events.md（生活圈抓取與丟擲相遇事件規格）；PROG-2-12217
/**
 * LifeThrow.ts — 生活圈抓起丟擲：能否抓、落點分類、事件抽選、每日上限與防洗（純邏輯，不依賴 cc）
 *
 * 職責：canGrab、classifyDrop、resolveThrow、LifeThrowLedger（計數與冷卻，可序列化）。
 * 不負責：拖曳手勢、拋物線動畫、冒泡文字（只回 i18n key）、友好度／心情／銀兩落地（呼叫端依 effects 寫入）、
 *         單挑模擬（效果 duel 只是邀約，交給 DuelInvite.checkDuelInvite／startDuel）、結緣資格（match 只是相親請求，仍走 BRD-01 檢驗）。
 */
import throwJson from '../../../../resources/data/life-throw-events.json';
import { isAdultAge, isAtLeast } from '../../../shared/rules/AgeGate';

export type ThrowGender = 'm' | 'f';
export type ThrowInjury = 'none' | 'light' | 'severe';

export interface ThrowSubject {
    id: string;
    gender?: ThrowGender;
    age: number;
    married?: boolean;
    personality?: string;
    force?: number;
    intellect?: number;
    role?: 'general' | 'civilian';
    injury?: ThrowInjury;
    isPlayer?: boolean;
    sleeping?: boolean;
    pregnant?: boolean;
    inClass?: boolean;
    away?: boolean;
    prisoner?: boolean;
    questNpc?: boolean;
    /** 連續被丟到討厭場景後的拒抓狀態（PickPlaceLedger.canPick 取反） */
    refusing?: boolean;
    unavailable?: boolean;
}

export interface ThrowPairRelation {
    friendship: number;
    isSpouse?: boolean;
    isKin?: boolean;
    isSchoolmate?: boolean;
    isSworn?: boolean;
    isRival?: boolean;
}

export type ThrowDrop =
    | { kind: 'person'; target: ThrowSubject; relation: ThrowPairRelation }
    | { kind: 'place'; sceneId?: string; hotspot?: 'water' | 'stall' | 'open' }
    | { kind: 'edge' };

export interface ThrowContext {
    /** 目前時段 1～7 */
    slot: number;
    /** 絕對時段序號（日 × 7 + 時段），冷卻用 */
    slotSeq: number;
    dayIndex: number;
    seasonIndex: number;
    season?: string;
    festival?: boolean;
    /** 放開當下所在場景（地點條件用） */
    sceneId?: string;
    /** 目前有效的增益（lucky／romance） */
    buffs?: string[];
}

export interface ThrowCond {
    g?: ThrowGender; a0?: number; a1?: number; mar?: boolean; pers?: string[];
    force0?: number; int0?: number; role?: 'general' | 'civilian'; inj?: 'light' | 'none';
}
export interface ThrowPairCond { f0?: number; f1?: number; rival?: boolean }
export interface ThrowSceneCond { slots?: number[]; scenes?: string[]; seasons?: string[] }

export interface ThrowEffect { t: string; [k: string]: unknown }
export interface ThrowEventDef {
    id: string; zone: string; nameKey: string; tags: string[]; weight: number; chance: number;
    fallback?: boolean;
    subject?: ThrowCond; target?: ThrowCond; pair?: ThrowPairCond; scene?: ThrowSceneCond;
    chanceMods?: { if: { pers?: string[]; festival?: boolean }; mul: number }[];
    friendshipSlope?: number;
    cooldownSlots: number; dailyCap?: number; seasonCap?: number;
    lines: { who: 'A' | 'T' | 'N'; key: string }[];
    effects: ThrowEffect[];
}
export interface ThrowZoneDef { id: string; kind: 'person' | 'place'; priority: number; nameKey: string; rule?: string }
export interface ThrowLimits {
    dailyThrows: number; perSubjectPerDay: number; perPairPerDay: number; repeatDecay: number; repeatDecayFloor: number;
    zoneRepeatDecay: number; romancePerDay: number; duelPerDay: number; matchPerSeason: number;
    romanceMinAge: number; elderAge: number; elderGap: number; hostileFriendship: number; friendFriendship: number;
    festivalRomanceMul: number; luckyChanceBonus: number; romanceBuffChanceBonus: number; maxChance: number;
}
export interface ThrowConfig {
    schema: string;
    gesture: Record<string, number | boolean>;
    grab: { blockers: { id: string; reason: string; lineKey: string | null }[]; minGrabAge: number };
    limits: ThrowLimits;
    placeZoneByScene: Record<string, string>;
    hotspotOverride: Record<string, string>;
    plannedScenes: string[];
    zones: ThrowZoneDef[];
    events: ThrowEventDef[];
}

export const DEFAULT_THROW_CONFIG: ThrowConfig = throwJson as unknown as ThrowConfig;

/** 與 LifeClock.SLOTS_PER_DAY 相同（1 天 7 時段）；冷卻換算用 */
export const LIFE_THROW_SLOTS_PER_DAY = 7;

// ───────────────────────── 能否抓起 ─────────────────────────

export type GrabBlockReason =
    | 'player' | 'sleeping' | 'severeInjured' | 'pregnant' | 'inClass' | 'away' | 'prisoner'
    | 'child' | 'questNpc' | 'refusing' | 'subjectDailyCap' | 'dailyCap' | 'pairDailyCap';
export interface GrabCheck { ok: boolean; reason?: GrabBlockReason; lineKey?: string | null }

/** 今日還能丟幾次（取每日總上限與單人上限較小者；無帳本時回滿額） */
export function throwsRemaining(subjectId: string | undefined, ledger?: LifeThrowLedger, cfg: ThrowConfig = DEFAULT_THROW_CONFIG): number {
    const L = cfg.limits;
    if (!ledger) return L.dailyThrows;
    const byTotal = L.dailyThrows - ledger.throwsToday;
    const bySubject = subjectId === undefined ? byTotal : L.perSubjectPerDay - ledger.subjectCount(subjectId);
    return Math.max(0, Math.min(byTotal, bySubject));
}

/** 判定順序＝規格書 §2.2 表列順序；每日總上限放最後（玩家看到「丟累了」） */
export function canGrab(s: ThrowSubject, ledger?: LifeThrowLedger, cfg: ThrowConfig = DEFAULT_THROW_CONFIG): GrabCheck {
    const block = (reason: GrabBlockReason): GrabCheck => {
        const b = cfg.grab.blockers.find(x => x.reason === reason);
        return { ok: false, reason, lineKey: b ? b.lineKey : null };
    };
    if (s.isPlayer) return block('player');
    if (s.sleeping) return block('sleeping');
    if (s.injury === 'severe') return block('severeInjured');
    if (s.pregnant) return block('pregnant');
    if (s.inClass) return block('inClass');
    if (s.away) return block('away');
    if (s.prisoner || s.unavailable) return block('prisoner');
    if (s.age < cfg.grab.minGrabAge) return block('child');
    if (s.questNpc) return block('questNpc');
    if (s.refusing) return block('refusing');
    if (ledger) {
        if (ledger.subjectCount(s.id) >= cfg.limits.perSubjectPerDay) return block('subjectDailyCap');
        if (ledger.throwsToday >= cfg.limits.dailyThrows) return { ok: false, reason: 'dailyCap', lineKey: 'life.throw.quota.empty' };
    }
    return { ok: true };
}

// ───────────────────────── 落點分類 ─────────────────────────

function zoneOf(cfg: ThrowConfig, id: string): ThrowZoneDef | undefined { return cfg.zones.find(z => z.id === id); }

/** 人物落點：依 priority 由小到大第一個符合者 */
export function classifyPersonZone(a: ThrowSubject, t: ThrowSubject, rel: ThrowPairRelation, cfg: ThrowConfig = DEFAULT_THROW_CONFIG): string {
    const L = cfg.limits;
    const bothAdult = a.age >= L.romanceMinAge && t.age >= L.romanceMinAge;
    const opposite = !!a.gender && !!t.gender && a.gender !== t.gender;
    const rules: Record<string, boolean> = {
        spouse: !!rel.isSpouse,
        kin: !!rel.isKin,
        schoolmate: !!rel.isSchoolmate,
        sworn: !!rel.isSworn,
        hostile: !!rel.isRival || rel.friendship <= L.hostileFriendship,
        oppositeSingle: opposite && bothAdult && !a.married && !t.married,
        oppositeTaken: opposite && bothAdult && (!!a.married || !!t.married),
        friend: rel.friendship >= L.friendFriendship,
        elder: t.age >= L.elderAge && a.age <= t.age - L.elderGap,
        civilian: t.role === 'civilian',
        other: true,
    };
    const zones = cfg.zones.filter(z => z.kind === 'person').sort((x, y) => x.priority - y.priority);
    for (const z of zones) if (z.rule && rules[z.rule]) return z.id;
    return 'sam';
}

export interface DropClass { zoneId: string | null; action: 'event' | 'cancel' }

/** 放開位置 → 落點區。edge＝拖出畫面或無效區：取消放回原處，不算一次丟擲 */
export function classifyDrop(a: ThrowSubject, drop: ThrowDrop, cfg: ThrowConfig = DEFAULT_THROW_CONFIG): DropClass {
    if (drop.kind === 'edge') return { zoneId: null, action: 'cancel' };
    if (drop.kind === 'person') {
        if (drop.target.id === a.id) return { zoneId: null, action: 'cancel' };
        return { zoneId: classifyPersonZone(a, drop.target, drop.relation, cfg), action: 'event' };
    }
    const byHot = drop.hotspot ? cfg.hotspotOverride[drop.hotspot] : undefined;
    const byScene = drop.sceneId ? cfg.placeZoneByScene[drop.sceneId] : undefined;
    const z = byHot ?? byScene ?? 'opn';
    return { zoneId: zoneOf(cfg, z) ? z : 'opn', action: 'event' };
}

// ───────────────────────── 條件與機率 ─────────────────────────

export function matchCond(c: ThrowCond | undefined, s: ThrowSubject): boolean {
    if (!c) return true;
    if (c.g && s.gender !== c.g) return false;
    if (c.a0 !== undefined && s.age < c.a0) return false;
    if (c.a1 !== undefined && s.age > c.a1) return false;
    if (c.mar !== undefined && !!s.married !== c.mar) return false;
    if (c.pers && (!s.personality || c.pers.indexOf(s.personality) < 0)) return false;
    if (c.force0 !== undefined && (s.force ?? 0) < c.force0) return false;
    if (c.int0 !== undefined && (s.intellect ?? 0) < c.int0) return false;
    if (c.role && (s.role ?? 'general') !== c.role) return false;
    if (c.inj === 'light' && s.injury !== 'light') return false;
    if (c.inj === 'none' && s.injury && s.injury !== 'none') return false;
    return true;
}

function matchPair(c: ThrowPairCond | undefined, rel: ThrowPairRelation | undefined): boolean {
    if (!c) return true;
    if (!rel) return false;
    if (c.f0 !== undefined && rel.friendship < c.f0) return false;
    if (c.f1 !== undefined && rel.friendship > c.f1) return false;
    if (c.rival !== undefined && !!rel.isRival !== c.rival) return false;
    return true;
}

function matchScene(c: ThrowSceneCond | undefined, ctx: ThrowContext): boolean {
    if (!c) return true;
    if (c.slots && c.slots.indexOf(ctx.slot) < 0) return false;
    if (c.scenes && (!ctx.sceneId || c.scenes.indexOf(ctx.sceneId) < 0)) return false;
    if (c.seasons && (!ctx.season || c.seasons.indexOf(ctx.season) < 0)) return false;
    return true;
}

const hasEffect = (e: ThrowEventDef, t: string) => e.effects.some(x => x.t === t);

// ───────────────────────── 計數帳本 ─────────────────────────

export interface ThrowLedgerState {
    day: number; season: number; throwsToday: number;
    subject: Record<string, number>; pair: Record<string, number>; zone: Record<string, number>;
    eventDay: Record<string, number>; eventSeason: Record<string, number>; eventLast: Record<string, number>;
    romanceDay: number; duelDay: number; matchSeason: number;
}

/** 空帳本（舊檔缺欄位、壞資料與新局共用） */
export function emptyLedger(day: number, season: number): ThrowLedgerState {
    return { day, season, throwsToday: 0, subject: {}, pair: {}, zone: {}, eventDay: {}, eventSeason: {}, eventLast: {}, romanceDay: 0, duelDay: 0, matchSeason: 0 };
}

/** 丟擲計數帳本：每日歸零（跨日呼叫 roll）、每季歸零季上限；可 snapshot／restore 進存檔 */
export class LifeThrowLedger {
    private _s: ThrowLedgerState;
    public constructor(day = 0, season = 0) { this._s = emptyLedger(day, season); }

    public get throwsToday(): number { return this._s.throwsToday; }
    public subjectCount(id: string): number { return this._s.subject[id] ?? 0; }
    public pairCount(aId: string, tKey: string): number { return this._s.pair[`${aId}>${tKey}`] ?? 0; }
    public zoneCount(aId: string, zone: string): number { return this._s.zone[`${aId}|${zone}`] ?? 0; }
    public eventDay(id: string): number { return this._s.eventDay[id] ?? 0; }
    public eventSeason(id: string): number { return this._s.eventSeason[id] ?? 0; }
    public eventLast(id: string): number | undefined { return this._s.eventLast[id]; }
    public get romanceDay(): number { return this._s.romanceDay; }
    public get duelDay(): number { return this._s.duelDay; }
    public get matchSeason(): number { return this._s.matchSeason; }

    /**
     * 進入新的一天／新的一季時呼叫；同日同季不動。
     * 過季：季計數（eventSeason、matchSeason）清掉。跨日：只留冷卻要用到的 eventLast（冷卻最長 7 時段＝1 天，留前一天起）。
     */
    public roll(day: number, season: number): void {
        if (season !== this._s.season) {
            this._s.eventSeason = {}; this._s.matchSeason = 0; this._s.season = season;
        }
        if (day !== this._s.day) {
            const floorSeq = (day - 1) * LIFE_THROW_SLOTS_PER_DAY;
            const eventLast: Record<string, number> = {};
            for (const id of Object.keys(this._s.eventLast)) {
                if (this._s.eventLast[id] >= floorSeq) eventLast[id] = this._s.eventLast[id];
            }
            const keep = { eventSeason: this._s.eventSeason, matchSeason: this._s.matchSeason, eventLast };
            this._s = { ...emptyLedger(day, season), ...keep };
        }
    }

    public record(aId: string, targetKey: string, zone: string, ev: ThrowEventDef, slotSeq: number, matched: boolean): void {
        const s = this._s;
        s.throwsToday++;
        s.subject[aId] = (s.subject[aId] ?? 0) + 1;
        const pk = `${aId}>${targetKey}`; s.pair[pk] = (s.pair[pk] ?? 0) + 1;
        const zk = `${aId}|${zone}`; s.zone[zk] = (s.zone[zk] ?? 0) + 1;
        // 只記有上限的事件（dailyCap／seasonCap），其餘不佔存檔空間
        if (ev.dailyCap !== undefined) s.eventDay[ev.id] = (s.eventDay[ev.id] ?? 0) + 1;
        if (ev.seasonCap !== undefined) s.eventSeason[ev.id] = (s.eventSeason[ev.id] ?? 0) + 1;
        s.eventLast[ev.id] = slotSeq;
        if (ev.tags.indexOf('romance') >= 0 && !ev.fallback) s.romanceDay++;
        if (hasEffect(ev, 'duel')) s.duelDay++;
        if (matched) s.matchSeason++;
    }

    public snapshot(): ThrowLedgerState { return JSON.parse(JSON.stringify(this._s)) as ThrowLedgerState; }
    public restore(raw: unknown): void {
        const r = raw as Partial<ThrowLedgerState> | null | undefined;
        if (!r || typeof r !== 'object' || typeof r.day !== 'number' || typeof r.season !== 'number') { this._s = emptyLedger(0, 0); return; }
        this._s = { ...emptyLedger(r.day, r.season), ...r } as ThrowLedgerState;
    }
}

// ───────────────────────── 抽選 ─────────────────────────

export interface ThrowInput {
    subject: ThrowSubject;
    drop: ThrowDrop;
    ctx: ThrowContext;
}

export interface ThrowResult {
    ok: boolean;
    /** 取消（edge）或被擋；ok=false 時不計次數 */
    reason?: GrabBlockReason | 'cancel';
    lineKey?: string | null;
    zoneId?: string;
    event?: ThrowEventDef;
    /** 本次是否為「特別事件」（false＝落到區域保底反應） */
    special?: boolean;
    /** 實際計算出的觸發機率（除錯與 UI 提示用） */
    chance?: number;
    /** 已擲過機率的效果（match 沒中就被拿掉）；人物目標為街民時 match 改為 refer */
    effects?: ThrowEffect[];
}

function targetKey(drop: ThrowDrop): string {
    return drop.kind === 'person' ? drop.target.id : drop.kind === 'place' ? `place:${drop.sceneId ?? drop.hotspot ?? 'open'}` : 'edge';
}

/**
 * 年齡門檻（雙方都要達到）：規則層硬擋，不靠資料欄位。
 * 整個 opp 區（異性單身）與 spo.date 需 20 歲；sam.wine、fri.wine、swo.drink 需 18 歲。不符者不進池，改抽同區其他事件（保底不擋）。
 */
export const EVENT_MIN_AGE_BOTH: Record<string, number> = {
    // 賭坊全系列（gmb）：未滿 18 不進池，連保底 gmb.fb（扣銀）也不出；改落到 opn（街上）保底

    'spo.date': 20,
    'sam.wine': 18,
    'fri.wine': 18,
    'swo.drink': 18,
};

/** 區域層年齡門檻：整區不分事件，未達者落點改到 opn（保底不擋，但不讓未成年人碰賭坊扣銀） */
export const ZONE_MIN_AGE_BOTH: Record<string, number> = { gmb: 18 };
export const ZONE_MIN_AGE_FALLBACK = 'opn';

export function eventMinAgeBoth(e: ThrowEventDef): number {
    if (e.zone === 'opp') return 20;
    if (e.zone === 'gmb') return ZONE_MIN_AGE_BOTH.gmb;
    return EVENT_MIN_AGE_BOTH[e.id] ?? 0;
}

/** 事件是否此刻可選（不含機率）：條件、冷卻、上限 */
export function isEligible(
    e: ThrowEventDef, a: ThrowSubject, drop: ThrowDrop, ctx: ThrowContext, ledger: LifeThrowLedger, cfg: ThrowConfig = DEFAULT_THROW_CONFIG,
): boolean {
    const L = cfg.limits;
    const t = drop.kind === 'person' ? drop.target : undefined;
    const rel = drop.kind === 'person' ? drop.relation : undefined;
    if (!matchCond(e.subject, a)) return false;
    if (e.target && (!t || !matchCond(e.target, t))) return false;
    if (!matchPair(e.pair, rel)) return false;
    if (!matchScene(e.scene, ctx)) return false;
    if (e.fallback) return true;
    const minBoth = eventMinAgeBoth(e);
    if (minBoth > 0 && (!isAtLeast(a.age, minBoth) || (t !== undefined && !isAtLeast(t.age, minBoth)))) return false;
    // 浪漫類（romance 標籤或 match 效果）：雙方都要滿 romanceMinAge（20，不放寬）；
    // 除非事件本身指定配偶條件（mar），否則雙方都不能有配偶
    if (e.tags.indexOf('romance') >= 0 || hasEffect(e, 'match')) {
        if (!isAtLeast(a.age, L.romanceMinAge)) return false;
        if (t && !isAtLeast(t.age, L.romanceMinAge)) return false;
        const spouseCond = e.subject?.mar !== undefined || e.target?.mar !== undefined;
        if (!spouseCond && (a.married || (t && t.married))) return false;
    }
    if (e.dailyCap !== undefined && ledger.eventDay(e.id) >= e.dailyCap) return false;
    if (e.seasonCap !== undefined && ledger.eventSeason(e.id) >= e.seasonCap) return false;
    const last = ledger.eventLast(e.id);
    if (last !== undefined && ctx.slotSeq - last < e.cooldownSlots) return false;
    if (e.tags.indexOf('romance') >= 0 && ledger.romanceDay >= L.romancePerDay) return false;
    if (hasEffect(e, 'duel')) {
        if (ledger.duelDay >= L.duelPerDay) return false;
        if (t && (t.unavailable || t.injury === 'severe')) return false;
        // 單挑雙方都須滿 18（isAdultAge）；不符者此事件不進池，改由區域保底（搞笑或聊天）反應
        if (!isAdultAge(a.age) || (t && !isAdultAge(t.age))) return false;
    }
    if (hasEffect(e, 'match') && ledger.matchSeason >= L.matchPerSeason) return false;
    return true;
}

/** 計算事件觸發機率：基礎 × 防洗衰減 × 修正 + 友好斜率 + 增益，夾在 [0, maxChance] */
export function eventChance(
    e: ThrowEventDef, a: ThrowSubject, drop: ThrowDrop, zoneId: string, ctx: ThrowContext, ledger: LifeThrowLedger, cfg: ThrowConfig = DEFAULT_THROW_CONFIG,
): number {
    if (e.fallback) return 1;
    const L = cfg.limits;
    let p = e.chance;
    for (const m of e.chanceMods ?? []) {
        const okPers = !m.if.pers || (!!a.personality && m.if.pers.indexOf(a.personality) >= 0);
        const okFest = m.if.festival === undefined || !!ctx.festival === m.if.festival;
        if (okPers && okFest) p *= m.mul;
    }
    if (e.friendshipSlope && drop.kind === 'person') p += e.friendshipSlope * drop.relation.friendship;
    const buffs = ctx.buffs ?? [];
    if (buffs.indexOf('lucky') >= 0) p += L.luckyChanceBonus * 0.5;
    if (e.tags.indexOf('romance') >= 0 && buffs.indexOf('romance') >= 0) p += L.romanceBuffChanceBonus;
    const pairN = ledger.pairCount(a.id, targetKey(drop));
    p *= Math.max(L.repeatDecayFloor, Math.pow(L.repeatDecay, pairN));
    p *= Math.pow(L.zoneRepeatDecay, ledger.zoneCount(a.id, zoneId));
    return Math.max(0, Math.min(L.maxChance, p));
}

/**
 * 一次丟擲：先 canGrab（呼叫端通常在抓起時已查，這裡再保險一次）→ 落點分類 → 篩可選事件 → 依權重挑一個 →
 * 擲機率，沒中就走該區保底事件。成功後呼叫 ledger.record（本函式已代為記帳）。
 */
export function resolveThrow(
    input: ThrowInput, ledger: LifeThrowLedger, rng: () => number, cfg: ThrowConfig = DEFAULT_THROW_CONFIG,
): ThrowResult {
    const { subject: a, drop, ctx } = input;
    ledger.roll(ctx.dayIndex, ctx.seasonIndex);
    const grab = canGrab(a, ledger, cfg);
    if (!grab.ok) return { ok: false, reason: grab.reason, lineKey: grab.lineKey };
    // 同一對每日上限（perPairPerDay）：同一人被丟到上限後當天不再計，視同「丟累了」
    if (drop.kind === 'person' && ledger.pairCount(a.id, drop.target.id) >= cfg.limits.perPairPerDay) {
        return { ok: false, reason: 'pairDailyCap', lineKey: 'life.throw.block.tired' };
    }
    const cls = classifyDrop(a, drop, cfg);
    if (cls.action === 'cancel' || !cls.zoneId) return { ok: false, reason: 'cancel' };
    // 區域年齡門檻（gmb 等）：未達者不進該區，改落到街上保底區
    const zoneMin = ZONE_MIN_AGE_BOTH[cls.zoneId] ?? 0;
    const zoneId = zoneMin > 0 && !isAtLeast(a.age, zoneMin) ? ZONE_MIN_AGE_FALLBACK : cls.zoneId;

    const inZone = cfg.events.filter(e => e.zone === zoneId);
    const fallback = inZone.find(e => e.fallback);
    if (!fallback) return { ok: false, reason: 'cancel' };
    const pool = inZone.filter(e => !e.fallback && isEligible(e, a, drop, ctx, ledger, cfg));

    let chosen = fallback;
    let special = false;
    let chance = 1;
    if (pool.length > 0) {
        const total = pool.reduce((s, e) => s + Math.max(0, e.weight), 0);
        let r = rng() * total;
        let pick = pool[pool.length - 1];
        for (const e of pool) { r -= Math.max(0, e.weight); if (r < 0) { pick = e; break; } }
        chance = eventChance(pick, a, drop, zoneId, ctx, ledger, cfg);
        if (rng() < chance) { chosen = pick; special = true; }
    }

    const civilianTarget = drop.kind === 'person' && drop.target.role === 'civilian';
    const effects: ThrowEffect[] = [];
    let matched = false;
    for (const fx of chosen.effects) {
        if (fx.t === 'match') {
            const p = typeof fx.p === 'number' ? fx.p : 1;
            if (rng() >= p) continue;
            const stage = civilianTarget && (fx.stage === 'meet' || fx.stage === 'blind') ? 'refer' : fx.stage;
            effects.push({ ...fx, stage });
            matched = true;
        } else effects.push(fx);
    }
    ledger.record(a.id, targetKey(drop), zoneId, chosen, ctx.slotSeq, matched);
    return { ok: true, zoneId, event: chosen, special, chance, effects };
}

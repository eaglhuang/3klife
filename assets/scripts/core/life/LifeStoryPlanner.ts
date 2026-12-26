/**
 * LifeStoryPlanner — 生活圈「輪到時選哪件事」的規則引擎（純 TS，不 import cc、不碰存檔）。
 *
 * 時機（小事約 30 秒、大事約 5 分鐘）由別的模組決定，這裡只負責：
 *   1. 先找「接續」：上一件事的 kind／outcome／經過秒數符合，當事人在場且不忙，就接（causeId 指向它）。
 *      接續不受 pairBlocked／actorBlocked 限制；同一件事只接一次。
 *   2. 沒有接續，才從一般規則加權抽人、抽店、抽結果。
 *   3. 回傳 StoryPlan：要發的事件、誰要移動、好感動作代號、心情變化、台詞鍵。
 * 本檔不 emit、不搬人、不改心情；呼叫端自己做。台詞文字不在這裡（只給 lineKeys）。
 */
import { isAdultId } from '../systems/AdultGate';
import type {
    LifeHappening,
    LifeHappeningInput,
    LifeHappeningKind,
    LifeHappeningLog,
    LifeHappeningOutcome,
    LifeHappeningWeight,
} from './LifeHappening';

export interface StoryActor {
    id: string;
    personality: 'Loyal' | 'Brave' | 'Wise' | 'Playful';
    mood: number; /* -50..50 */
    needs: { hunger: number; sleep: number; fun: number; social: number }; /* 0..100，<30 為低 */
    sceneId: string;
    busy: boolean;
    /** 手頭緊：荷包快空，或剛花過錢（借錢不還的對象條件） */
    short?: boolean;
}

export interface StoryContext {
    actors: readonly StoryActor[];
    affinityOf(a: string, b: string): number;
    openScenes: readonly string[];
    season: number;
    slotSeq: number;
    atSec: number;
    pairBlocked(a: string, b: string): boolean;
    actorBlocked(id: string): boolean;
    /** 吵完還在休息的一對：一般吵架不再挑這一對（可省略＝不限制） */
    quarrelResting?(a: string, b: string): boolean;
    /** 預設走 AdultGate；未滿 18 不演酒、醉、感情的事 */
    isAdult?(id: string): boolean;
}

export interface StoryPlan {
    ruleId: string;
    input: LifeHappeningInput;
    moveTo: string | null;
    targetMoveTo: string | null;
    affinityActionId: string | null;
    moodDelta: { actor: number; target: number };
    lineKeys: { actor: string; target: string | null };
    /** 存檔紀錄改用這個規則 id（讀信頁才找得到句子） */
    recordRule?: string;
}

export type LifeStoryNeed = 'hunger' | 'sleep' | 'fun' | 'social';
export type LifeStoryPersonality = 'Loyal' | 'Brave' | 'Wise' | 'Playful';
/** 一般規則只能 pick；接續規則取前一件事的人（loser ＝ 輸家，由 spar 結果推） */
export type LifeStoryActorPick = 'pick' | 'prevActor' | 'prevTarget' | 'third' | 'loser';
/** none＝自己的事；pick＝隨機挑一個合適的人；chainRival＝同一段前因裡的對手 */
export type LifeStoryTargetPick = 'none' | 'pick' | 'prevActor' | 'prevTarget' | 'third' | 'chainRival';
/** peacemaker＝與雙方好感總和最高且不忙；confidantOfPrevActor＝前一件事 actor 的知己（不是 target） */
export type LifeStoryThird = 'peacemaker' | 'confidantOfPrevActor';
export type LifeStoryRel = 'any' | 'confidant' | 'rival' | 'normal';

export interface LifeStoryAfter {
    readonly kinds: readonly LifeHappeningKind[];
    /** 'success' | 'fail' | 'refused' | 'even' | '*'（任意） */
    readonly outcomes: readonly string[];
    readonly minSec: number;
    readonly maxSec: number;
}

export interface LifeStoryRule {
    readonly id: string;
    readonly kind: LifeHappeningKind;
    readonly weight: LifeHappeningWeight;
    readonly scenes: readonly string[];
    readonly reason: string;
    readonly outcomes: Readonly<Partial<Record<LifeHappeningOutcome, number>>>;
    readonly base: number;
    readonly needBoost: Readonly<Partial<Record<LifeStoryNeed, number>>>;
    readonly personality: Readonly<Partial<Record<LifeStoryPersonality, number>>>;
    readonly moodLow: number;
    readonly moodHigh: number;
    readonly actor: LifeStoryActorPick;
    readonly target: LifeStoryTargetPick;
    readonly targetRel: LifeStoryRel;
    readonly thirdPick: LifeStoryThird | null;
    readonly after: LifeStoryAfter | null;
    readonly chance: number;
    readonly mood: { readonly actor: number; readonly target: number };
    /** 台詞沿用哪一條規則的句庫（key 用這個 id）；沒寫就是規則自己的 id */
    readonly lineRule: string;
    /** 有對象時套的好感代號（權重表 perSeasonCap 管每季上限）；沒寫就照舊由 kind 決定 */
    readonly affinityAction: string | null;
    /** 對象要手頭緊（short）或個性貪玩愛花 */
    readonly targetShort: boolean;
    /** 指定沿用的現有台詞鍵（優先於 lineRule） */
    readonly lines: { readonly actor: string; readonly target: string } | null;
}

export interface LifeStoryRules {
    readonly rules: readonly LifeStoryRule[];
}

// ─── 常數 ───────────────────────────────────────────────────────────────────

const NEED_KEYS: readonly LifeStoryNeed[] = ['hunger', 'sleep', 'fun', 'social'];
const PERSONALITY_KEYS: readonly LifeStoryPersonality[] = ['Loyal', 'Brave', 'Wise', 'Playful'];
const OUTCOME_KEYS: readonly LifeHappeningOutcome[] = ['success', 'fail', 'refused', 'even'];
const AFTER_OUTCOMES: readonly string[] = ['success', 'fail', 'refused', 'even', '*'];
const WEIGHTS: readonly LifeHappeningWeight[] = ['small', 'big'];
/** 故事規則可用的事件種類（不做結親、結拜、生子、打工） */
const STORY_KINDS: readonly LifeHappeningKind[] = [
    'eat', 'drink', 'drunk', 'rest', 'practice', 'shop', 'stroll', 'show_off', 'mishap',
    'chat', 'befriend', 'spar', 'gift', 'quarrel', 'banter', 'brawl', 'break_up_fight', 'jealous', 'reconcile', 'borrow',
];
const REASONS: readonly string[] = [
    'need.hunger', 'need.sleep', 'need.fun', 'need.social', 'need.gold',
    'trait.loyal', 'trait.brave', 'trait.wise', 'trait.playful',
    'relation.friend', 'relation.rival', 'relation.confidant', 'relation.spouse',
    'mood.low', 'mood.high',
    'story.drunk', 'story.drunk_trouble', 'story.stop_fight', 'story.thanks', 'story.apology',
    'story.jealous', 'story.lost_duel', 'story.rematch', 'story.gift', 'story.recall',
];
const ACTOR_PICKS: readonly LifeStoryActorPick[] = ['pick', 'prevActor', 'prevTarget', 'third', 'loser'];
const TARGET_PICKS: readonly LifeStoryTargetPick[] = ['none', 'pick', 'prevActor', 'prevTarget', 'third', 'chainRival'];
const THIRD_PICKS: readonly LifeStoryThird[] = ['peacemaker', 'confidantOfPrevActor'];
const REL_PICKS: readonly LifeStoryRel[] = ['any', 'confidant', 'rival', 'normal'];

const STREET = 'mkt_street';
const LOW_NEED = 30;
const CONFIDANT_AFF = 70;
const RIVAL_AFF = -20;
const MOOD_EDGE = 20;
const RECENT_LIMIT = 8;
const FOLLOW_LOOKBACK = 200;

// ─── 讀資料（壞資料略過，不丟例外） ─────────────────────────────────────────

type Obj = Record<string, unknown>;

function asObj(v: unknown): Obj | null {
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null;
}

function asList(v: unknown): unknown[] | null {
    return Array.isArray(v) ? v : null;
}

function asStr(v: unknown): string | null {
    return typeof v === 'string' && v.length > 0 ? v : null;
}

function asNum(v: unknown, def: number): number {
    return typeof v === 'number' && isFinite(v) ? v : def;
}

function nonNeg(v: unknown, def: number): number {
    const n = asNum(v, def);
    return n < 0 ? def : n;
}

function clampMood(v: unknown): number {
    return Math.max(-20, Math.min(20, asNum(v, 0)));
}

function oneOf<T extends string>(v: unknown, list: readonly T[]): T | null {
    return typeof v === 'string' && list.indexOf(v as T) >= 0 ? (v as T) : null;
}

function filterOneOf<T extends string>(v: unknown, list: readonly T[]): T[] {
    const out: T[] = [];
    const arr = asList(v);
    if (!arr) return out;
    for (let i = 0; i < arr.length; i++) {
        const s = oneOf(arr[i], list);
        if (s !== null && out.indexOf(s) < 0) out.push(s);
    }
    return out;
}

function strList(v: unknown): string[] {
    const out: string[] = [];
    const arr = asList(v);
    if (!arr) return out;
    for (let i = 0; i < arr.length; i++) {
        const s = asStr(arr[i]);
        if (s !== null && out.indexOf(s) < 0) out.push(s);
    }
    return out;
}

function readMap<K extends string>(v: unknown, keys: readonly K[]): Partial<Record<K, number>> {
    const out: Partial<Record<K, number>> = {};
    const o = asObj(v);
    if (!o) return out;
    for (let i = 0; i < keys.length; i++) {
        const n = o[keys[i]];
        if (typeof n === 'number' && isFinite(n) && n >= 0) out[keys[i]] = n;
    }
    return out;
}

function outcomeMap(v: unknown): Partial<Record<LifeHappeningOutcome, number>> {
    const m = readMap(v, OUTCOME_KEYS);
    let sum = 0;
    for (let i = 0; i < OUTCOME_KEYS.length; i++) sum += m[OUTCOME_KEYS[i]] ?? 0;
    return sum > 0 ? m : { success: 1 };
}

function toAfter(raw: unknown): LifeStoryAfter | null {
    const a = asObj(raw);
    if (!a) return null;
    const kinds = filterOneOf(a.kinds, STORY_KINDS);
    const outcomes = strList(a.outcomes).filter((s) => AFTER_OUTCOMES.indexOf(s) >= 0);
    const minSec = asNum(a.minSec, -1);
    const maxSec = asNum(a.maxSec, -1);
    if (kinds.length === 0 || outcomes.length === 0 || minSec < 0 || maxSec < minSec) return null;
    return { kinds, outcomes, minSec, maxSec };
}

function toRule(raw: unknown): LifeStoryRule | null {
    const o = asObj(raw);
    if (!o) return null;
    const id = asStr(o.id);
    const kind = oneOf(o.kind, STORY_KINDS);
    const weight = oneOf(o.weight, WEIGHTS);
    const reason = asStr(o.reason);
    const scenes = strList(o.scenes);
    const actor = oneOf(o.actor, ACTOR_PICKS);
    const target = oneOf(o.target, TARGET_PICKS);
    const targetRel = oneOf(o.targetRel === undefined ? 'any' : o.targetRel, REL_PICKS);
    const thirdPick = oneOf(o.thirdPick, THIRD_PICKS);
    if (!id || !kind || !weight || !reason || scenes.length === 0 || !actor || !target || !targetRel) return null;
    if (reason !== null && REASONS.indexOf(reason) < 0) return null;

    let after: LifeStoryAfter | null = null;
    if (o.after !== undefined && o.after !== null) {
        after = toAfter(o.after);
        if (!after) return null;
    }
    // 接續規則：角色一定來自前一件事；一般規則：actor 一定 pick、target 只能 none／pick
    if (after) {
        if (actor === 'pick') return null;
    } else if (actor !== 'pick' || (target !== 'none' && target !== 'pick')) {
        return null;
    }
    if ((actor === 'third' || target === 'third') && !thirdPick) return null;
    if (actor === 'third' && target === 'third') return null;

    const mood = asObj(o.mood);
    const lines = asObj(o.lines);
    const actorKey = lines ? asStr(lines.actor) : null;
    const targetKey = lines ? asStr(lines.target) : null;
    return {
        id,
        kind,
        weight,
        scenes,
        reason,
        outcomes: outcomeMap(o.outcomes),
        base: nonNeg(o.base, 1),
        needBoost: readMap(o.needBoost, NEED_KEYS),
        personality: readMap(o.personality, PERSONALITY_KEYS),
        moodLow: nonNeg(o.moodLow, 1),
        moodHigh: nonNeg(o.moodHigh, 1),
        actor,
        target,
        targetRel,
        thirdPick,
        after,
        chance: Math.min(1, nonNeg(o.chance, 1)),
        mood: { actor: clampMood(mood ? mood.actor : 0), target: clampMood(mood ? mood.target : 0) },
        lineRule: asStr(o.lineRule) ?? id,
        affinityAction: asStr(o.affinityAction),
        targetShort: o.targetShort === true,
        lines: actorKey && targetKey ? { actor: actorKey, target: targetKey } : null,
    };
}

function hasRuleId(list: readonly LifeStoryRule[], id: string): boolean {
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return true;
    return false;
}

/** 把 life-story-rules.json 的內容整理成可用的規則；壞的那筆略過，不丟例外 */
export function normalizeLifeStoryRules(raw: unknown): LifeStoryRules {
    const out: LifeStoryRule[] = [];
    const root = asObj(raw);
    const list = asList(root ? root.rules : raw) ?? [];
    for (let i = 0; i < list.length; i++) {
        try {
            const rule = toRule(list[i]);
            if (rule && !hasRuleId(out, rule.id)) out.push(rule);
        } catch (_error) {
            // 壞資料略過
        }
    }
    return { rules: out };
}

// ─── 共用小工具 ─────────────────────────────────────────────────────────────

function isOpen(ctx: StoryContext, sceneId: string): boolean {
    return sceneId === STREET || ctx.openScenes.indexOf(sceneId) >= 0;
}

function openOf(ctx: StoryContext, scenes: readonly string[]): string[] {
    const out: string[] = [];
    for (let i = 0; i < scenes.length; i++) {
        if (isOpen(ctx, scenes[i]) && out.indexOf(scenes[i]) < 0) out.push(scenes[i]);
    }
    return out;
}

function pickOne<T>(list: readonly T[], rnd: () => number): T {
    const i = Math.floor(rnd() * list.length);
    return list[Math.min(list.length - 1, Math.max(0, i))];
}

function findActor(ctx: StoryContext, id: string | null): StoryActor | null {
    if (id === null) return null;
    for (let i = 0; i < ctx.actors.length; i++) {
        if (ctx.actors[i].id === id) return ctx.actors[i];
    }
    return null;
}

function relOf(ctx: StoryContext, a: string, b: string): LifeStoryRel {
    const v = ctx.affinityOf(a, b);
    return v >= CONFIDANT_AFF ? 'confidant' : v <= RIVAL_AFF ? 'rival' : 'normal';
}

function relMatch(rel: LifeStoryRel, actual: LifeStoryRel): boolean {
    return rel === 'any' || rel === actual;
}

/** 在哪一間店：本來就在可用的店就不動，否則從開著的店隨機挑一間；全關則 null */
function chooseScene(ctx: StoryContext, scenes: readonly string[], cur: string, rnd: () => number): string | null {
    const open = openOf(ctx, scenes);
    if (open.length === 0) return null;
    if (open.indexOf(cur) >= 0) return cur;
    return pickOne(open, rnd);
}

function mulFor(rule: LifeStoryRule, actor: StoryActor): number {
    const p = rule.personality[actor.personality];
    let m = p === undefined ? 1 : p;
    if (actor.mood <= -MOOD_EDGE) m *= rule.moodLow;
    else if (actor.mood >= MOOD_EDGE) m *= rule.moodHigh;
    return m;
}

function generalWeight(rule: LifeStoryRule, actor: StoryActor): number {
    let needMul = 1;
    for (let i = 0; i < NEED_KEYS.length; i++) {
        const k = NEED_KEYS[i];
        const b = rule.needBoost[k];
        if (b !== undefined && actor.needs[k] < LOW_NEED) needMul += b;
    }
    return rule.base * needMul * mulFor(rule, actor);
}

function rollOutcome(rule: LifeStoryRule, rnd: () => number): LifeHappeningOutcome {
    let total = 0;
    for (let i = 0; i < OUTCOME_KEYS.length; i++) total += rule.outcomes[OUTCOME_KEYS[i]] ?? 0;
    let x = rnd() * total;
    for (let i = 0; i < OUTCOME_KEYS.length; i++) {
        const w = rule.outcomes[OUTCOME_KEYS[i]];
        if (w === undefined || w <= 0) continue;
        x -= w;
        if (x < 0) return OUTCOME_KEYS[i];
    }
    return 'success';
}

function affinityActionFor(kind: LifeHappeningKind, actorId: string, targetId: string | null, ctx: StoryContext): string | null {
    if (targetId === null) return null;
    if (kind === 'reconcile') return 'life_auto_reconcile';
    if (kind === 'quarrel' || kind === 'brawl') {
        return ctx.affinityOf(actorId, targetId) <= RIVAL_AFF ? null : 'life_auto_quarrel';
    }
    return null;
}

function buildPlan(
    rule: LifeStoryRule,
    actor: StoryActor,
    target: StoryActor | null,
    outcome: LifeHappeningOutcome,
    scene: string,
    ctx: StoryContext,
    causeId: string | null,
    rnd: () => number,
): StoryPlan {
    const targetId = target ? target.id : null;
    const actorLine = rnd() < 0.5 ? 0 : 1;
    const targetLine = rnd() < 0.5 ? 0 : 1;
    const input: LifeHappeningInput = {
        kind: rule.kind,
        weight: rule.weight,
        actorId: actor.id,
        targetId,
        outcome,
        sceneId: scene,
        season: ctx.season,
        slotSeq: ctx.slotSeq,
        atSec: ctx.atSec,
        reason: rule.reason,
        causeId,
    };
    return {
        ...(rule.lines ? { recordRule: rule.lines.actor.split('.')[2] } : {}),
        ruleId: rule.id,
        input,
        moveTo: actor.sceneId === scene ? null : scene,
        targetMoveTo: target && target.sceneId !== scene ? scene : null,
        affinityActionId: rule.affinityAction !== null && targetId !== null
            ? rule.affinityAction
            : affinityActionFor(rule.kind, actor.id, targetId, ctx),
        moodDelta: { actor: rule.mood.actor, target: target ? rule.mood.target : 0 },
        lineKeys: {
            actor: rule.lines ? rule.lines.actor : 'life.story.' + rule.lineRule + '.actor.' + actorLine,
            target: !target ? null : rule.lines ? rule.lines.target : 'life.story.' + rule.lineRule + '.target.' + targetLine,
        },
    };
}

// ─── 一般規則（沒有前因） ───────────────────────────────────────────────────

/** 一般規則的對象：不忙、不被擋、關係符合 targetRel；沒有就 null */
function pickOtherFor(rule: LifeStoryRule, actor: StoryActor, ctx: StoryContext, rnd: () => number): StoryActor | null {
    const pool: StoryActor[] = [];
    for (let i = 0; i < ctx.actors.length; i++) {
        const b = ctx.actors[i];
        if (b.id === actor.id || b.busy || ctx.actorBlocked(b.id) || ctx.pairBlocked(actor.id, b.id)) continue;
        if (rule.kind === 'quarrel' && ctx.quarrelResting && ctx.quarrelResting(actor.id, b.id)) continue;
        if (!relMatch(rule.targetRel, relOf(ctx, actor.id, b.id))) continue;
        if (rule.targetShort && !b.short && b.personality !== 'Playful') continue;
        pool.push(b);
    }
    return pool.length > 0 ? pickOne(pool, rnd) : null;
}

interface GeneralOption {
    rule: LifeStoryRule;
    actor: StoryActor;
    target: StoryActor | null;
    w: number;
}

function tryGeneral(
    weight: LifeHappeningWeight,
    ctx: StoryContext,
    rules: readonly LifeStoryRule[],
    rnd: () => number,
): StoryPlan | null {
    const opts: GeneralOption[] = [];
    for (let r = 0; r < rules.length; r++) {
        const rule = rules[r];
        if (rule.after || rule.weight !== weight) continue;
        if (openOf(ctx, rule.scenes).length === 0) continue;
        for (let i = 0; i < ctx.actors.length; i++) {
            const a = ctx.actors[i];
            if (a.busy || ctx.actorBlocked(a.id)) continue;
            let target: StoryActor | null = null;
            if (rule.target === 'pick') {
                target = pickOtherFor(rule, a, ctx, rnd);
                if (!target) continue;
            }
            const w = generalWeight(rule, a);
            if (w > 0) opts.push({ rule, actor: a, target, w });
        }
    }
    let total = 0;
    for (let i = 0; i < opts.length; i++) total += opts[i].w;
    if (opts.length === 0 || total <= 0) return null;

    let x = rnd() * total;
    let chosen = opts[opts.length - 1];
    for (let i = 0; i < opts.length; i++) {
        x -= opts[i].w;
        if (x < 0) {
            chosen = opts[i];
            break;
        }
    }
    const scene = chooseScene(ctx, chosen.rule.scenes, chosen.actor.sceneId, rnd);
    if (scene === null) return null;
    return buildPlan(chosen.rule, chosen.actor, chosen.target, rollOutcome(chosen.rule, rnd), scene, ctx, null, rnd);
}

// ─── 接續規則（有前因） ─────────────────────────────────────────────────────

/** 最近的事（當事人或對象在 ctx 裡的），新的在前 */
function collectRecent(ctx: StoryContext, log: LifeHappeningLog): LifeHappening[] {
    const out: LifeHappening[] = [];
    for (let i = 0; i < ctx.actors.length; i++) {
        const list = log.recentOf(ctx.actors[i].id, RECENT_LIMIT);
        for (let j = 0; j < list.length; j++) {
            const e = list[j];
            // 主公插手只是旁註，不當作連續劇的一步（免得蓋掉前面的吵架、斷了和好）
            if (e.kind === 'lord_step_in') continue;
            let dup = false;
            for (let k = 0; k < out.length; k++) {
                if (out[k].id === e.id) {
                    dup = true;
                    break;
                }
            }
            if (!dup) out.push(e);
        }
    }
    out.sort((x, y) => y.atSec - x.atSec);
    return out;
}

/** 這件事是否已經被接過（log 裡有事件的 causeId 指向它） */
function hasFollower(ev: LifeHappening, ctx: StoryContext, log: LifeHappeningLog): boolean {
    const ids: string[] = [ev.actorId];
    if (ev.targetId !== null) ids.push(ev.targetId);
    for (let i = 0; i < ctx.actors.length; i++) ids.push(ctx.actors[i].id);
    for (let i = 0; i < ids.length; i++) {
        const list = log.recentOf(ids[i], FOLLOW_LOOKBACK);
        for (let j = 0; j < list.length; j++) {
            if (list[j].causeId === ev.id && list[j].kind !== 'lord_step_in') return true;
        }
    }
    return false;
}

function afterMatches(after: LifeStoryAfter, ev: LifeHappening, ctx: StoryContext): boolean {
    if (after.kinds.indexOf(ev.kind) < 0) return false;
    if (after.outcomes.indexOf('*') < 0 && after.outcomes.indexOf(ev.outcome) < 0) return false;
    const elapsed = ctx.atSec - ev.atSec;
    return elapsed >= after.minSec && elapsed <= after.maxSec;
}

/** 第三人：peacemaker 取與雙方好感總和最高者；confidantOfPrevActor 從 a 的知己中隨機 */
function pickThird(
    how: LifeStoryThird | null,
    a: string,
    b: string | null,
    ctx: StoryContext,
    rnd: () => number,
): StoryActor | null {
    if (how === null || b === null) return null;
    let best: StoryActor | null = null;
    let bestScore = 0;
    const pool: StoryActor[] = [];
    for (let i = 0; i < ctx.actors.length; i++) {
        const c = ctx.actors[i];
        if (c.busy || c.id === a || c.id === b) continue;
        if (how === 'peacemaker') {
            const score = ctx.affinityOf(a, c.id) + ctx.affinityOf(b, c.id);
            if (best === null || score > bestScore) {
                best = c;
                bestScore = score;
            }
        } else if (ctx.affinityOf(a, c.id) >= CONFIDANT_AFF) {
            pool.push(c);
        }
    }
    if (how === 'peacemaker') return best;
    return pool.length > 0 ? pickOne(pool, rnd) : null;
}

/** 前因鏈裡最近一次與 prevActor 對打的對手（spar 的兩人） */
function rivalPartnerId(ev: LifeHappening, log: LifeHappeningLog): string | null {
    const chain = log.chainOf(ev.id);
    for (let i = chain.length - 1; i >= 0; i--) {
        const e = chain[i];
        if (e.id === ev.id || e.targetId === null) continue;
        if (e.actorId === ev.actorId && e.targetId !== ev.actorId) return e.targetId;
        if (e.targetId === ev.actorId && e.actorId !== ev.actorId) return e.actorId;
    }
    return null;
}

function pickChainOther(actor: StoryActor, ctx: StoryContext, rnd: () => number): StoryActor | null {
    const pool: StoryActor[] = [];
    for (let i = 0; i < ctx.actors.length; i++) {
        const b = ctx.actors[i];
        if (b.id !== actor.id && !b.busy) pool.push(b);
    }
    return pool.length > 0 ? pickOne(pool, rnd) : null;
}

function chainPlan(
    rule: LifeStoryRule,
    ev: LifeHappening,
    ctx: StoryContext,
    log: LifeHappeningLog,
    rnd: () => number,
): StoryPlan | null {
    const prevA = ev.actorId;
    const prevT = ev.targetId;

    let actor: StoryActor | null = null;
    if (rule.actor === 'prevActor') actor = findActor(ctx, prevA);
    else if (rule.actor === 'prevTarget') actor = findActor(ctx, prevT);
    else if (rule.actor === 'loser') {
        actor = findActor(ctx, ev.outcome === 'fail' ? prevA : ev.outcome === 'success' ? prevT : null);
    } else if (rule.actor === 'third') actor = pickThird(rule.thirdPick, prevA, prevT, ctx, rnd);
    if (!actor || actor.busy) return null;

    let target: StoryActor | null = null;
    if (rule.target === 'prevActor') target = findActor(ctx, prevA);
    else if (rule.target === 'prevTarget') target = findActor(ctx, prevT);
    else if (rule.target === 'third') target = pickThird(rule.thirdPick, prevA, prevT, ctx, rnd);
    else if (rule.target === 'chainRival') target = findActor(ctx, rivalPartnerId(ev, log));
    else if (rule.target === 'pick') target = pickChainOther(actor, ctx, rnd);
    if (rule.target !== 'none' && (!target || target.busy || target.id === actor.id)) return null;

    const scene = chooseScene(ctx, rule.scenes, actor.sceneId, rnd);
    if (scene === null) return null;
    const p = Math.min(1, rule.chance * mulFor(rule, actor));
    if (rnd() >= p) return null;
    return buildPlan(rule, actor, target, rollOutcome(rule, rnd), scene, ctx, ev.id, rnd);
}

function tryChain(
    weight: LifeHappeningWeight,
    ctx: StoryContext,
    log: LifeHappeningLog,
    rules: readonly LifeStoryRule[],
    rnd: () => number,
): StoryPlan | null {
    const recent = collectRecent(ctx, log);
    for (let e = 0; e < recent.length; e++) {
        const ev = recent[e];
        if (hasFollower(ev, ctx, log)) continue;
        for (let r = 0; r < rules.length; r++) {
            const rule = rules[r];
            if (!rule.after || rule.weight !== weight) continue;
            if (!afterMatches(rule.after, ev, ctx)) continue;
            const plan = chainPlan(rule, ev, ctx, log, rnd);
            if (plan) return plan;
        }
    }
    return null;
}

// ─── 入口 ───────────────────────────────────────────────────────────────────

/**
 * 輪到時選一件事。先接續（前因），接不上才從一般規則加權抽。
 * 回傳 null 表示這一輪沒有合適的事（店沒開、人忙、人數不夠等）。
 */
function planLifeStoryRaw(
    weight: LifeHappeningWeight,
    ctx: StoryContext,
    log: LifeHappeningLog,
    rules: LifeStoryRules,
    rnd: () => number,
): StoryPlan | null {
    const list = rules.rules;
    const chained = tryChain(weight, ctx, log, list, rnd);
    if (chained) return chained;
    return tryGeneral(weight, ctx, list, rnd);
}

// ─── 接續存檔：上次吵過架（只用存檔的事件，不重放它的好感或金錢） ─────────────

/** 存檔裡某一對武將最近一件事（正式 id；actorId 由存檔的 actorIsFirst 還原） */
export interface CarriedPairMemory {
    actorId: string;
    targetId: string;
    kind: LifeHappeningKind;
    outcome: LifeHappeningOutcome;
    season: number;
}

/** 只接最近這幾季內的事 */
export const CARRIED_WINDOW_SEASONS = 2;
/** 上次吵架後「和好」：沿用 life-story-rules.json 的同名規則 */
export const CARRIED_RECONCILE_RULE_ID = 'reconcile_after_quarrel';
/** 上次吵架後「記仇」：life-story-rules.json 的規則；after 窗口設成不可能，只由存檔接續，不會接即時的吵架。不套好感 */
export const CARRIED_GRUDGE_RULE_ID = 'grudge_after_quarrel';
/** 接續來的事，「為什麼」用這個代號（句子是「上次…」） */
export const CARRIED_REASON = 'story.recall';

/**
 * 上次存檔裡吵過架的兩人，這次能接「和好」或「記仇」。
 * 條件：最近一件是 quarrel（最近一件若已是和好就不接）、在 CARRIED_WINDOW_SEASONS 季內、雙方在場且不忙。
 * 回傳的 plan 沒有 causeId（前因在存檔裡，不在本次事件簿），「為什麼」用 CARRIED_REASON。
 * 純函式：不 emit、不改好感、不改金錢；好感只來自和好規則本身的新一件事。
 */
export function planCarriedStory(
    ctx: StoryContext,
    log: LifeHappeningLog,
    mems: readonly CarriedPairMemory[],
    rules: LifeStoryRules,
    rnd: () => number,
): StoryPlan | null {
    const recon = rules.rules.find((r) => r.id === CARRIED_RECONCILE_RULE_ID);
    const grudge = rules.rules.find((r) => r.id === CARRIED_GRUDGE_RULE_ID);
    if (!recon || !grudge) return null;
    for (let i = 0; i < mems.length; i++) {
        const m = mems[i];
        if (m.kind !== 'quarrel') continue;
        const ago = ctx.season - m.season;
        if (ago < 0 || ago > CARRIED_WINDOW_SEASONS) continue;
        const a = findActor(ctx, m.actorId);
        const b = findActor(ctx, m.targetId);
        if (!a || !b || a.busy || b.busy) continue;
        // 合成的前因事件：只給規則取人用，不會 emit，也不會套用它原本的好感
        const synth = {
            id: '', kind: m.kind, weight: 'small', actorId: m.actorId, targetId: m.targetId, outcome: m.outcome,
            sceneId: '', season: m.season, slotSeq: 0, atSec: 0, causeId: null, reason: '', effects: {}, extra: {},
        } as LifeHappening;
        const order = rnd() < 0.5 ? [recon, grudge] : [grudge, recon];
        for (let k = 0; k < order.length; k++) {
            const rule = order[k];
            const plan = chainPlan(rule, synth, ctx, log, rnd);
            if (!plan) continue;
            plan.input = { ...plan.input, causeId: null, reason: CARRIED_REASON };
            if (rule.id === CARRIED_GRUDGE_RULE_ID) plan.affinityActionId = null;
            return plan;
        }
    }
    return null;
}

/**
 * 入口（有存檔時用）：先接本次的連續劇，再接存檔的吵架，最後才是一般規則。
 * 只有小事會接存檔；大事照舊。
 */
function planLifeStoryWithCarriedRaw(
    weight: LifeHappeningWeight,
    ctx: StoryContext,
    log: LifeHappeningLog,
    rules: LifeStoryRules,
    rnd: () => number,
    mems: readonly CarriedPairMemory[],
): StoryPlan | null {
    const list = rules.rules;
    const chained = tryChain(weight, ctx, log, list, rnd);
    if (chained) return chained;
    if (weight === 'small') {
        const carried = planCarriedStory(ctx, log, mems, rules, rnd);
        if (carried) return carried;
    }
    return tryGeneral(weight, ctx, list, rnd);
}

/** 喝酒、醉酒、吃醋（感情）的事：相關的人只要有一位未滿 18 或年齡不明就不演 */
function isAdultOnlyBlocked(plan: StoryPlan, ctx: StoryContext, log: LifeHappeningLog, rules: LifeStoryRules): boolean {
    const rule = rules.rules.find((r) => r.id === plan.ruleId);
    if (!rule) return false;
    if (!(rule.kind === 'drink' || rule.kind === 'drunk' || rule.kind === 'jealous' || /^story\.(drunk|jealous)/.test(rule.reason))) return false;
    const isAdult = ctx.isAdult ?? isAdultId;
    const cause = plan.input.causeId ? log.get(plan.input.causeId) : null;
    const people = [plan.input.actorId, plan.input.targetId, cause?.actorId, cause?.targetId];
    return people.some((id) => !!id && !isAdult(id));
}

/** 抽到不給演的就把那條規則拿掉再抽 */
function planAllowed(plan: (rules: LifeStoryRules) => StoryPlan | null, ctx: StoryContext, log: LifeHappeningLog, rules: LifeStoryRules): StoryPlan | null {
    let left = rules;
    for (;;) {
        const out = plan(left);
        if (!out || !isAdultOnlyBlocked(out, ctx, log, rules)) return out;
        const next = left.rules.filter((r) => r.id !== out.ruleId);
        if (next.length === left.rules.length) return null;
        left = { ...left, rules: next };
    }
}

export function planLifeStory(
    weight: LifeHappeningWeight,
    ctx: StoryContext,
    log: LifeHappeningLog,
    rules: LifeStoryRules,
    rnd: () => number,
): StoryPlan | null {
    return planAllowed((r) => planLifeStoryRaw(weight, ctx, log, r, rnd), ctx, log, rules);
}

export function planLifeStoryWithCarried(
    weight: LifeHappeningWeight,
    ctx: StoryContext,
    log: LifeHappeningLog,
    rules: LifeStoryRules,
    rnd: () => number,
    mems: readonly CarriedPairMemory[],
): StoryPlan | null {
    return planAllowed((r) => planLifeStoryWithCarriedRaw(weight, ctx, log, r, rnd, mems), ctx, log, rules);
}

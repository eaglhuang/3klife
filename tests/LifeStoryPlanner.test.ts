/**
 * LifeStoryPlanner 測試 — 故事規則引擎：三條連續劇接得起來、接續只接一次、關係／店／忙碌限制、
 * 統計（餓→酒樓、Brave→鬧事）、30 分鐘模擬不丟例外、壞資料不丟例外。全程固定種子，不依賴真實時間。
 */
import { asAdults } from './AdultFixture';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { LifeHappeningLog, type LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import {
    normalizeLifeStoryRules,
    planLifeStory,
    type LifeStoryRules,
    type StoryActor,
    type StoryContext,
    type StoryPlan,
} from '../assets/scripts/core/life/LifeStoryPlanner';

const ALL_SCENES = [
    'mkt_street', 'mkt_tavern', 'mkt_teahouse', 'mkt_inn', 'mkt_bath', 'mkt_grocery',
    'mil_range', 'mil_arena', 'mkt_bookshop',
];
const ZERO = (): number => 0;

/** 固定種子亂數（mulberry32） */
function rng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function loadRules(): LifeStoryRules {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/life-story-rules.json'), 'utf8'));
    return normalizeLifeStoryRules(raw);
}

/** 單人喝醉那條線用：拿掉會先搶走「喝酒」前因的一起喝醉（它在 LifeStoryTheater 測） */
function soloRules(): LifeStoryRules {
    return { rules: loadRules().rules.filter((r) => r.id !== 'drunk_together') };
}

function pairKey(a: string, b: string): string {
    return a < b ? a + '|' + b : b + '|' + a;
}

function actor(id: string, over: Partial<StoryActor> = {}): StoryActor {
    return {
        id,
        personality: 'Loyal',
        mood: 0,
        needs: { hunger: 100, sleep: 100, fun: 100, social: 100 },
        sceneId: 'mkt_street',
        busy: false,
        ...over,
    };
}

interface CtxOpts {
    aff?: Record<string, number>;
    open?: string[];
    atSec?: number;
    pairBlocked?: (a: string, b: string) => boolean;
    actorBlocked?: (id: string) => boolean;
}

function ctxOf(actors: readonly StoryActor[], opts: CtxOpts = {}): StoryContext {
    const aff = opts.aff || {};
    return {
        actors,
        affinityOf: (a: string, b: string) => {
            const v = aff[pairKey(a, b)];
            return v === undefined ? 0 : v;
        },
        openScenes: opts.open || ALL_SCENES,
        season: 1,
        slotSeq: 0,
        atSec: opts.atSec || 0,
        pairBlocked: opts.pairBlocked || (() => false),
        actorBlocked: opts.actorBlocked || (() => false),
    };
}

function emitBase(log: LifeHappeningLog, kind: LifeHappening['kind'], weight: 'small' | 'big', actorId: string, targetId: string | null, sceneId: string, atSec: number, outcome: LifeHappening['outcome'] = 'success'): LifeHappening {
    return log.emit({
        kind, weight, actorId, targetId, outcome, sceneId, season: 1, slotSeq: 0, atSec, reason: 'need.social',
    });
}

function mustPlan(p: StoryPlan | null, ruleId: string): StoryPlan {
    assert.isTrue(p !== null, '應該有計畫：' + ruleId);
    const plan = p as StoryPlan;
    assert.equals(ruleId, plan.ruleId);
    return plan;
}

// ─── 模擬 ───────────────────────────────────────────────────────────────────

interface SimResult {
    total: number;
    nulls: number;
    kinds: string[];
    ruleCounts: Record<string, number>;
    bigCount: number;
}

export function simulate(seed: number): SimResult {
    const rnd = rng(seed);
    const rules = loadRules();
    const log = new LifeHappeningLog();
    const personalities: StoryActor['personality'][] = ['Loyal', 'Brave', 'Wise', 'Playful'];
    const actors: StoryActor[] = [];
    for (let i = 0; i < 8; i++) {
        actors.push(actor('a' + i, {
            personality: personalities[i % 4],
            mood: Math.floor(rnd() * 80) - 40,
            needs: {
                hunger: 20 + Math.floor(rnd() * 80),
                sleep: 20 + Math.floor(rnd() * 80),
                fun: 20 + Math.floor(rnd() * 80),
                social: 20 + Math.floor(rnd() * 80),
            },
            sceneId: ALL_SCENES[Math.floor(rnd() * ALL_SCENES.length)],
        }));
    }
    const aff: Record<string, number> = {};
    for (let i = 0; i < actors.length; i++) {
        for (let j = i + 1; j < actors.length; j++) {
            aff[pairKey(actors[i].id, actors[j].id)] = Math.floor(rnd() * 130) - 40;
        }
    }
    const result: SimResult = { total: 0, nulls: 0, kinds: [], ruleCounts: {}, bigCount: 0 };

    const tick = (ctx: StoryContext, weight: 'small' | 'big'): void => {
        const plan = planLifeStory(weight, ctx, log, rules, rnd);
        if (!plan) {
            result.nulls++;
            return;
        }
        const ev = log.emit(plan.input);
        result.total++;
        if (weight === 'big') result.bigCount++;
        if (result.kinds.indexOf(ev.kind) < 0) result.kinds.push(ev.kind);
        result.ruleCounts[plan.ruleId] = (result.ruleCounts[plan.ruleId] || 0) + 1;
        const who = actors.filter((a) => a.id === ev.actorId)[0];
        const other = ev.targetId === null ? null : actors.filter((a) => a.id === ev.targetId)[0];
        if (who) {
            if (plan.moveTo !== null) who.sceneId = plan.moveTo;
            who.mood = Math.max(-50, Math.min(50, who.mood + plan.moodDelta.actor));
            if (ev.kind === 'eat') who.needs.hunger = 100;
            if (ev.kind === 'rest') who.needs.sleep = 100;
            if (ev.kind === 'drink' || ev.kind === 'chat') who.needs.social = Math.min(100, who.needs.social + 30);
            if (ev.kind === 'practice') who.needs.fun = Math.min(100, who.needs.fun + 30);
        }
        if (other) {
            if (plan.targetMoveTo !== null) other.sceneId = plan.targetMoveTo;
            other.mood = Math.max(-50, Math.min(50, other.mood + plan.moodDelta.target));
        }
    };

    for (let t = 30; t <= 1800; t += 30) {
        for (let i = 0; i < actors.length; i++) {
            const n = actors[i].needs;
            n.hunger = Math.max(0, n.hunger - 1.5);
            n.sleep = Math.max(0, n.sleep - 1);
            n.fun = Math.max(0, n.fun - 1);
            n.social = Math.max(0, n.social - 1);
        }
        const ctx = ctxOf(actors, { aff, atSec: t });
        tick(ctx, 'small');
        if (t % 300 === 0) tick(ctx, 'big');
    }
    return result;
}

// ─── 測試 ───────────────────────────────────────────────────────────────────

export function createLifeStoryPlannerSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryPlanner (生活圈故事規則引擎)');

    suite.test('壞資料：略過該筆，不丟例外；規則數與 id 去重正確', () => {
        const raw = {
            rules: [
                null, 42, 'x', { id: 'x' },
                { id: 'bad_scenes', kind: 'eat', weight: 'small', scenes: 'mkt_tavern', reason: 'need.hunger', actor: 'pick', target: 'none' },
                { id: 'bad_reason', kind: 'eat', weight: 'small', scenes: ['mkt_tavern'], reason: '自由文字', actor: 'pick', target: 'none' },
                { id: 'sworn_out', kind: 'sworn', weight: 'big', scenes: ['mkt_tavern'], reason: 'need.hunger', actor: 'pick', target: 'none' },
                { id: 'bad_after', kind: 'quarrel', weight: 'small', scenes: ['mkt_tavern'], reason: 'story.jealous', after: { kinds: ['nope'], minSec: 0, maxSec: 1 }, actor: 'prevActor', target: 'prevTarget' },
                { id: 'third_no_pick', kind: 'break_up_fight', weight: 'small', scenes: ['mkt_tavern'], reason: 'story.stop_fight', after: { kinds: ['brawl'], outcomes: ['*'], minSec: 0, maxSec: 9 }, actor: 'third', target: 'prevActor' },
                { id: 'ok_eat', kind: 'eat', weight: 'small', scenes: ['mkt_tavern'], reason: 'need.hunger', actor: 'pick', target: 'none' },
                { id: 'ok_eat', kind: 'eat', weight: 'small', scenes: ['mkt_tavern'], reason: 'need.hunger', actor: 'pick', target: 'none' },
            ],
        };
        const rules = normalizeLifeStoryRules(raw);
        assert.equals(1, rules.rules.length);
        assert.equals('ok_eat', rules.rules[0].id);
        assert.equals(0, normalizeLifeStoryRules(null).rules.length);
        assert.equals(0, normalizeLifeStoryRules(42).rules.length);
        assert.equals(0, normalizeLifeStoryRules('x').rules.length);
        assert.equals(0, normalizeLifeStoryRules({ rules: 'x' }).rules.length);
        const log = new LifeHappeningLog();
        const ctx = ctxOf([actor('A', { sceneId: 'mkt_tavern' })]);
        assert.isTrue(planLifeStory('small', ctx, log, rules, ZERO) !== null);
        assert.isTrue(planLifeStory('small', ctx, log, normalizeLifeStoryRules(null), ZERO) === null);
    });

    suite.test('正式資料：可以正常讀入，三條連續劇與日常都在', () => {
        const rules = loadRules().rules;
        const ids: string[] = rules.map((r) => r.id);
        assert.equals(30, rules.length, '25 條原規則＋借錢不還、一起喝醉＋存檔接續的記仇（grudge_after_quarrel）＋打招呼、一起吃飯');
        const need = ['drunk_after_drink', 'brawl_after_drunk', 'break_up_after_brawl', 'reconcile_after_break',
            'jealous_after_gift', 'quarrel_after_jealous', 'reconcile_after_quarrel',
            'spar_after_banter', 'practice_after_spar', 'rematch_after_practice'];
        for (let i = 0; i < need.length; i++) assert.isTrue(ids.indexOf(need[i]) >= 0, '缺規則 ' + need[i]);
        let daily = 0;
        let bigGeneral = 0;
        for (let i = 0; i < rules.length; i++) {
            if (!rules[i].after && rules[i].weight === 'small') daily++;
            if (!rules[i].after && rules[i].weight === 'big') bigGeneral++;
        }
        assert.isTrue(daily >= 8, '日常至少 8 條');
        assert.isTrue(bigGeneral >= 1 && bigGeneral <= 2, '不需前因的大事 1～2 條');
    });

    suite.test('喝酒線：drink → drunk → brawl → break_up → reconcile，causeId 串得起來', () => {
        const rules = soloRules();
        const log = new LifeHappeningLog();
        const A = actor('A', { personality: 'Brave', sceneId: 'mkt_tavern' });
        const B = actor('B', { sceneId: 'mkt_tavern' });
        const C = actor('C', { personality: 'Wise', sceneId: 'mkt_street' });
        const actors = [A, B, C];
        const drink = emitBase(log, 'drink', 'small', 'A', null, 'mkt_tavern', 0);

        const p1 = mustPlan(planLifeStory('small', ctxOf(actors, { atSec: 60 }), log, rules, ZERO), 'drunk_after_drink');
        const e1 = log.emit(p1.input);
        assert.equals(drink.id, e1.causeId as string);

        const p2 = mustPlan(planLifeStory('big', ctxOf(actors, { atSec: 200 }), log, rules, ZERO), 'brawl_after_drunk');
        assert.equals(e1.id, p2.input.causeId as string);
        const e2 = log.emit(p2.input);
        assert.isTrue(e2.targetId !== null && e2.targetId !== 'A', '鬧事對象不是自己');

        const p3 = mustPlan(planLifeStory('small', ctxOf(actors, { atSec: 300 }), log, rules, ZERO), 'break_up_after_brawl');
        assert.equals('C', p3.input.actorId);
        assert.equals('A', p3.input.targetId as string);
        const e3 = log.emit(p3.input);

        const p4 = mustPlan(planLifeStory('small', ctxOf(actors, { atSec: 400 }), log, rules, ZERO), 'reconcile_after_break');
        assert.equals('A', p4.input.actorId);
        assert.equals('C', p4.input.targetId as string);
        assert.isTrue(p4.lineKeys.actor.indexOf('life.story.reconcile_after_break.actor.') === 0, '台詞鍵格式');
        const e4 = log.emit(p4.input);

        const chain = log.chainOf(e4.id).map((e) => e.kind).join(',');
        assert.equals('drink,drunk,brawl,break_up_fight,reconcile', chain);
        assert.equals(e3.id, e4.causeId as string);
    });

    suite.test('同一件事只接一次：接過的前因不會再被接', () => {
        const rules = soloRules();
        const log = new LifeHappeningLog();
        const A = actor('A', { sceneId: 'mkt_tavern' });
        const B = actor('B');
        const drink = emitBase(log, 'drink', 'small', 'A', null, 'mkt_tavern', 0);
        const p1 = mustPlan(planLifeStory('small', ctxOf([A, B], { atSec: 60 }), log, rules, ZERO), 'drunk_after_drink');
        log.emit(p1.input);
        const again = planLifeStory('small', ctxOf([A, B], { atSec: 70 }), log, rules, ZERO);
        assert.isTrue(again === null || again.ruleId !== 'drunk_after_drink', '不可再接一次 drunk');
        assert.isTrue(again === null || again.input.causeId !== drink.id, '不可再以同一前因接');
    });

    suite.test('吃醋線：gift → jealous（知己在旁）→ quarrel → reconcile', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const A = actor('A', { sceneId: 'mkt_teahouse' });
        const B = actor('B', { sceneId: 'mkt_teahouse' });
        const C = actor('C', { sceneId: 'mkt_street' });
        const aff: Record<string, number> = { 'A|C': 80, 'A|B': 10 };
        const ctx = (t: number): StoryContext => ctxOf([A, B, C], { aff, atSec: t });
        const gift = emitBase(log, 'gift', 'small', 'A', 'B', 'mkt_teahouse', 0);
        const p1 = mustPlan(planLifeStory('small', ctx(60), log, rules, ZERO), 'jealous_after_gift');
        assert.equals('C', p1.input.actorId);
        assert.equals('A', p1.input.targetId as string);
        assert.isTrue(p1.input.targetId !== 'B', '吃醋的第三人不能是 target 本人');
        const e1 = log.emit(p1.input);
        assert.equals(gift.id, e1.causeId as string);

        const p2 = mustPlan(planLifeStory('small', ctx(120), log, rules, ZERO), 'quarrel_after_jealous');
        assert.equals('C', p2.input.actorId);
        assert.equals('A', p2.input.targetId as string);
        assert.equals('life_auto_quarrel', p2.affinityActionId as string);
        const e2 = log.emit(p2.input);

        const p3 = mustPlan(planLifeStory('small', ctx(200), log, rules, ZERO), 'reconcile_after_quarrel');
        assert.equals('A', p3.input.actorId);
        assert.equals('C', p3.input.targetId as string);
        assert.equals('life_auto_reconcile', p3.affinityActionId as string);
        const e3 = log.emit(p3.input);

        assert.equals('gift,jealous,quarrel,reconcile', log.chainOf(e3.id).map((e) => e.kind).join(','));
        assert.equals(e2.id, e3.causeId as string);
    });

    suite.test('較勁線：banter → spar → practice（輸家）→ 隔一陣子再 spar', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const A = actor('A', { sceneId: 'mkt_teahouse' });
        const B = actor('B', { sceneId: 'mkt_teahouse' });
        const aff: Record<string, number> = { 'A|B': -30 };
        const ctx = (t: number): StoryContext => ctxOf([A, B], { aff, atSec: t });
        const banter = emitBase(log, 'banter', 'small', 'A', 'B', 'mkt_teahouse', 0);

        const p1 = mustPlan(planLifeStory('big', ctx(60), log, rules, ZERO), 'spar_after_banter');
        assert.equals(null, p1.affinityActionId);
        const e1 = log.emit(p1.input);
        assert.equals(banter.id, e1.causeId as string);

        const p2 = mustPlan(planLifeStory('small', ctx(120), log, rules, ZERO), 'practice_after_spar');
        assert.equals('B', p2.input.actorId);
        assert.equals(null, p2.input.targetId);
        const e2 = log.emit(p2.input);

        const p3 = mustPlan(planLifeStory('big', ctx(500), log, rules, ZERO), 'rematch_after_practice');
        assert.equals('B', p3.input.actorId);
        assert.equals('A', p3.input.targetId as string);
        assert.equals(null, p3.affinityActionId);
        const e3 = log.emit(p3.input);
        assert.equals(e2.id, e3.causeId as string);
        assert.equals('banter,spar,practice,spar', log.chainOf(e3.id).map((e) => e.kind).join(','));
    });

    suite.test('沒有第三人時不勸架', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const A = actor('A', { sceneId: 'mkt_street' });
        const B = actor('B', { sceneId: 'mkt_street' });
        emitBase(log, 'brawl', 'big', 'A', 'B', 'mkt_street', 0);
        const p = planLifeStory('small', ctxOf([A, B], { atSec: 60 }), log, rules, ZERO);
        assert.isTrue(p === null || p.ruleId !== 'break_up_after_brawl', '只有兩人時不該勸架');
    });

    suite.test('宿敵：quarrel 的 affinityActionId 為 null；非宿敵才有 life_auto_quarrel', () => {
        const rules = normalizeLifeStoryRules({
            rules: [
                { id: 't_rival', kind: 'quarrel', weight: 'small', scenes: ['mkt_street'], reason: 'story.jealous', actor: 'pick', target: 'pick', targetRel: 'rival', outcomes: { fail: 1 } },
                { id: 't_normal', kind: 'quarrel', weight: 'small', scenes: ['mkt_street'], reason: 'story.jealous', actor: 'pick', target: 'pick', targetRel: 'normal', outcomes: { fail: 1 } },
            ],
        });
        const A = actor('A');
        const B = actor('B');
        const log = new LifeHappeningLog();
        const rival = planLifeStory('small', ctxOf([A, B], { aff: { 'A|B': -30 } }), log, rules, ZERO);
        assert.equals('t_rival', rival ? rival.ruleId : 'null');
        assert.equals(null, rival ? rival.affinityActionId : 'x');
        const normal = planLifeStory('small', ctxOf([A, B], { aff: { 'A|B': 10 } }), log, rules, ZERO);
        assert.equals('t_normal', normal ? normal.ruleId : 'null');
        assert.equals('life_auto_quarrel', normal ? (normal.affinityActionId as string) : 'x');
    });

    suite.test('一般吵架：吵完還在休息的一對不再挑（只有兩人時不吵；沒休息就吵）', () => {
        const rules = normalizeLifeStoryRules({
            rules: [
                { id: 't_normal', kind: 'quarrel', weight: 'small', scenes: ['mkt_street'], reason: 'story.jealous', actor: 'pick', target: 'pick', targetRel: 'normal', outcomes: { fail: 1 } },
            ],
        });
        const A = actor('A');
        const B = actor('B');
        const log = new LifeHappeningLog();
        const resting = { ...ctxOf([A, B]), quarrelResting: () => true };
        assert.equals(null, planLifeStory('small', resting, log, rules, ZERO), '休息中的那一對不可再吵');
        const free = { ...ctxOf([A, B]), quarrelResting: () => false };
        const p = planLifeStory('small', free, log, rules, ZERO);
        assert.equals('t_normal', p ? p.ruleId : 'null', '沒在休息就可以吵');
    });

    suite.test('餓的人較常去酒樓（統計，固定種子）', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const count = (hunger: number): number => {
            const rnd = rng(7);
            const X = actor('X', { needs: { hunger, sleep: 100, fun: 100, social: 100 } });
            const Y = actor('Y');
            let tavern = 0;
            for (let i = 0; i < 3000; i++) {
                const p = planLifeStory('small', ctxOf([X, Y], { atSec: i }), log, rules, rnd);
                if (p && p.input.actorId === 'X' && p.input.sceneId === 'mkt_tavern') tavern++;
            }
            return tavern;
        };
        const hungry = count(5);
        const fed = count(100);
        assert.isTrue(hungry > 0, '餓的人應該會去酒樓');
        assert.isTrue(hungry > fed * 1.5, '餓的人去酒樓的次數應明顯較多：' + hungry + ' vs ' + fed);
    });

    suite.test('Brave 較常鬧事（統計，固定種子）', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const rnd = rng(11);
        const P = actor('P', { personality: 'Brave', sceneId: 'mkt_tavern' });
        const Q = actor('Q', { personality: 'Wise', sceneId: 'mkt_tavern' });
        let brave = 0;
        let wise = 0;
        for (let i = 0; i < 3000; i++) {
            const p = planLifeStory('big', ctxOf([P, Q], { atSec: i }), log, rules, rnd);
            if (!p || p.ruleId !== 'brawl_open') continue;
            if (p.input.actorId === 'P') brave++;
            else wise++;
        }
        assert.isTrue(brave + wise > 0, '應該有鬧事');
        assert.isTrue(brave > wise * 3, 'Brave 應明顯較常鬧事：' + brave + ' vs ' + wise);
    });

    suite.test('沒開的店不去（店沒開就換別的或 null）', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const rnd = rng(3);
        const ctx = ctxOf([actor('A'), actor('B'), actor('C')], { open: ['mkt_teahouse'], atSec: 0 });
        let planned = 0;
        for (let i = 0; i < 400; i++) {
            const p = planLifeStory(i % 2 === 0 ? 'small' : 'big', ctx, log, rules, rnd);
            if (!p) continue;
            planned++;
            const ok = ['mkt_street', 'mkt_teahouse'];
            assert.isTrue(ok.indexOf(p.input.sceneId) >= 0, '不該去沒開的店：' + p.input.sceneId);
            assert.isTrue(p.moveTo === null || ok.indexOf(p.moveTo) >= 0, '不該搬去沒開的店');
            assert.isTrue(p.targetMoveTo === null || ok.indexOf(p.targetMoveTo) >= 0, '不該搬去沒開的店');
        }
        assert.isTrue(planned > 0, '有開的店時應該有事可做');
    });

    suite.test('忙的人不選（不論一般或接續）', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const rnd = rng(5);
        const X = actor('X', { busy: true });
        const Y = actor('Y');
        const Z = actor('Z');
        const ctx = ctxOf([X, Y, Z], { atSec: 0 });
        for (let i = 0; i < 800; i++) {
            const p = planLifeStory(i % 2 === 0 ? 'small' : 'big', ctx, log, rules, rnd);
            if (!p) continue;
            assert.isTrue(p.input.actorId !== 'X' && p.input.targetId !== 'X', '忙的人不該被選');
        }
        // 接續時，前一件事的當事人忙碌 → 不接
        const busyLog = new LifeHappeningLog();
        const drink = emitBase(busyLog, 'drink', 'small', 'X', null, 'mkt_tavern', 0);
        const p = planLifeStory('small', ctxOf([X, Y, Z], { atSec: 60 }), busyLog, rules, ZERO);
        assert.isTrue(p === null || p.input.causeId !== drink.id, '忙的人的前因不接');
    });

    suite.test('人數不夠：一個人時大事（需要對象）回 null', () => {
        const rules = loadRules();
        const log = new LifeHappeningLog();
        const solo = ctxOf([actor('A')], { atSec: 0 });
        const p = planLifeStory('big', solo, log, rules, ZERO);
        assert.isTrue(p === null, '一個人不該有大事：' + (p ? p.ruleId : ''));
    });

    suite.test('接續不受 pairBlocked／actorBlocked 限制', () => {
        const rules = soloRules();
        const log = new LifeHappeningLog();
        const A = actor('A', { personality: 'Brave', sceneId: 'mkt_tavern' });
        const B = actor('B', { sceneId: 'mkt_tavern' });
        const blockAll = { pairBlocked: (): boolean => true, actorBlocked: (): boolean => true };
        emitBase(log, 'drink', 'small', 'A', null, 'mkt_tavern', 0);
        const p1 = mustPlan(planLifeStory('small', ctxOf([A, B], { atSec: 60, ...blockAll }), log, rules, ZERO), 'drunk_after_drink');
        log.emit(p1.input);
        mustPlan(planLifeStory('big', ctxOf([A, B], { atSec: 200, ...blockAll }), log, rules, ZERO), 'brawl_after_drunk');
    });

    suite.test('模擬 30 分鐘（小事每 30 秒、大事每 5 分鐘）：不丟例外、種類至少 8 種、同一規則不超過 30%', () => {
        for (let seed = 1; seed <= 3; seed++) {
            const r = simulate(seed);
            assert.isTrue(r.total >= 40, '事件太少：' + r.total);
            assert.isTrue(r.bigCount >= 3, '大事太少：' + r.bigCount);
            assert.isTrue(r.kinds.length >= 8, '種類不足 8：' + r.kinds.join(','));
            let maxId = '';
            let maxN = 0;
            const ids = Object.keys(r.ruleCounts);
            for (let i = 0; i < ids.length; i++) {
                if (r.ruleCounts[ids[i]] > maxN) {
                    maxN = r.ruleCounts[ids[i]];
                    maxId = ids[i];
                }
            }
            assert.isTrue(maxN / r.total <= 0.3, '同一規則超過 30%：' + maxId + ' ' + maxN + '/' + r.total);
        }
    });

    suite.test('模擬：同一種子結果固定（可重現）', () => {
        const a = simulate(9);
        const b = simulate(9);
        assert.equals(a.total + ':' + a.nulls + ':' + a.kinds.join(','), b.total + ':' + b.nulls + ':' + b.kinds.join(','));
    });

    return asAdults(suite);
}

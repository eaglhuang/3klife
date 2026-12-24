/**
 * LifeStreetMotion.test.ts — 大街走動模擬：直拿 412x892／橫拿 892x412、多組種子，每組 180 秒
 *
 * 鎖住：一直有 2～3 人在走、站著的人至少隔一個身寬、每分鐘至少一次 8～12 秒的雙人聊天。
 */
import streetJson from '../assets/resources/data/life-proto-street.json';
import { assert, TestSuite } from './TestRunner';
import { createWalker, layoutStreet, stepWalker } from '../assets/scripts/ui/life/LifeStreetModel';
import type { StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, portraitStreetWidth, squeezeToWalkBand } from '../assets/scripts/ui/life/LifeStreetPortrait';
import { spreadStreetPeople } from '../assets/scripts/ui/life/LifeStreetFigure';
import { createHabitState, tickHabit } from '../assets/scripts/ui/life/LifeStreetHabits';
import { clearance, createMotionState, planStrolls, settleStopped, streetMotionField, tickChat } from '../assets/scripts/ui/life/LifeStreetMotion';
import type { MotionPerson } from '../assets/scripts/ui/life/LifeStreetMotion';

const cfg = streetJson as unknown as StreetConfig;
const DT = 1 / 30;
const SECONDS = 180;
const VIEWS: readonly (readonly [number, number])[] = [[412, 892], [892, 412]];

function seeded(seed: number): () => number {
    let s = seed >>> 0 || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function simulate(W: number, H: number, n: number, seed: number) {
    const portrait = H > W;
    const base = layoutStreet(portrait ? portraitStreetWidth(W, H) : W, H, cfg);
    const L = portrait ? squeezeToWalkBand(base, H) : squeezeToWalkBand(base, H, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
    const panX = portrait ? (L.ground.w / (1 - 2 * cfg.layout.marginXRel) - W) / 2 : 0;
    const field = streetMotionField(L, W, H, panX);
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const spots = spreadStreetPeople(ids.map((id) => ({ id, sceneId: cfg.venues[0] })), L, H);
    const people = ids.map((id) => ({ id, walker: createWalker(spots[id].x, spots[id].y), held: false }));
    const state = createMotionState();
    const rnd = seeded(seed);
    let frames = 0;
    let walkSum = 0;
    let inRange = 0;
    let trips = 0;
    const since: Record<string, number> = {};
    let worstSec = 0;
    let outOfField = 0;
    let meets = 0;
    const lengths: number[] = [];
    let startAt = 0;
    const gaps: number[] = [];
    let lastStart = 0;
    let lines = 0;
    for (let t = 0; t < SECONDS; t += DT) {
        const before = people.map((p) => p.walker.phase);
        const had = !!state.chat;
        const r = tickChat(state, field, people, DT, { blocked: false, walkSpeed: cfg.walk.speedPxPerSec, rnd });
        if (!had && state.chat) { startAt = t; gaps.push(t - lastStart); lastStart = t; }
        for (const e of r.events) {
            if (e.kind === 'meet') { meets++; }
            if (e.kind === 'line') lines++;
            if (e.kind === 'end' && !e.aborted) lengths.push(t - startAt);
        }
        planStrolls(state, field, people, DT, rnd);
        people.forEach((p, i) => {
            stepWalker(p.walker, DT, {
                speed: r.speeds[p.id] ?? cfg.walk.speedPxPerSec, idleMinSec: 0, idleMaxSec: 0, stationary: true,
                yard: L.ground, headH: L.headH, wanderPx: 0, seed: p.id,
            });
            if (before[i] !== 'walk' && p.walker.phase === 'walk') trips++;
            if (p.walker.x < field.x0 - 1 || p.walker.x > field.x1 + 1) outOfField++;
        });
        if (t < 8) continue;
        const walking = people.filter((p) => p.walker.phase === 'walk').length;
        frames++;
        walkSum += walking;
        // 聊天中兩人站著，其他人照樣走
        if (walking >= 2 && walking <= 3) inRange++;
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
            const a = people[i].walker;
            const b = people[j].walker;
            if (a.phase !== 'idle' || b.phase !== 'idle') { since[`${i}-${j}`] = 0; continue; }
            const key = `${i}-${j}`;
            const c = clearance(field, a.x, a.y, b.x, b.y) / field.bodyW(Math.min(a.y, b.y));
            // 同一幀剛走到的人下一幀才讓開：只看持續半秒以上的擠
            since[key] = c < -0.05 ? (since[key] ?? 0) + DT : 0;
            worstSec = Math.max(worstSec, since[key]);
        }
    }
        return {
        walkers: walkSum / frames, inRange: inRange / frames, tripsPerMin: trips / (SECONDS / 60),
        worstSec, outOfField, chatsPerMin: meets / (SECONDS / 60), lengths, lines, maxGap: Math.max(...gaps.slice(1)), firstChat: gaps[0],
    };
}

export function createLifeStreetMotionSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetMotion（大街走動模擬）');

    for (const [W, H] of VIEWS) {
        suite.test(`${W}x${H}：一直有人走、站著不擠、每分鐘有 8～12 秒的聊天`, () => {
            const all = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => simulate(W, H, 5, seed * 977));
            const min = (f: (r: typeof all[number]) => number): number => Math.min(...all.map(f));
            const max = (f: (r: typeof all[number]) => number): number => Math.max(...all.map(f));
            console.log(`[street ${W}x${H}] walkers ${min((r) => r.walkers).toFixed(2)}~${max((r) => r.walkers).toFixed(2)}`
                + ` inRange>=${min((r) => r.inRange).toFixed(2)} trips/min>=${min((r) => r.tripsPerMin).toFixed(1)}`
                + ` crowdedSec<=${max((r) => r.worstSec).toFixed(2)} chats/min>=${min((r) => r.chatsPerMin).toFixed(2)}`
                + ` chatSec ${min((r) => Math.min(...r.lengths)).toFixed(1)}~${max((r) => Math.max(...r.lengths)).toFixed(1)} maxGap ${max((r) => r.maxGap).toFixed(0)}`);
            for (const r of all) {
                assert.isTrue(r.walkers >= 2 && r.walkers <= 3.2);
                assert.isTrue(r.inRange >= 0.85);
                assert.isTrue(r.worstSec <= 0.5);
                assert.equals(0, r.outOfField);
                assert.isTrue(r.chatsPerMin >= 1 && r.maxGap <= 60);
                assert.isTrue(r.lines >= r.lengths.length * 3);
                for (const s of r.lengths) assert.isTrue(s >= 8 && s <= 12);
            }
        });
    }

    return suite;
}

/** 加上生活感、點人打招呼（停在原地）：回傳任兩個停下的人持續疊住的最長秒數 */
function simulateStops(W: number, H: number, seed: number): { worst: number; why: string } {
    const portrait = H > W;
    const base = layoutStreet(portrait ? portraitStreetWidth(W, H) : W, H, cfg);
    const L = portrait ? squeezeToWalkBand(base, H) : squeezeToWalkBand(base, H, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
    const field = streetMotionField(L, W, H, portrait ? (L.ground.w / (1 - 2 * cfg.layout.marginXRel) - W) / 2 : 0);
    const ids = ['p0', 'p1', 'p2', 'p3', 'p4'];
    const spots = spreadStreetPeople(ids.map((id) => ({ id, sceneId: cfg.venues[0] })), L, H);
    const people = ids.map((id) => ({ id, walker: createWalker(spots[id].x, spots[id].y), held: false }));
    const motion = createMotionState();
    const habits = createHabitState();
    const rnd = seeded(seed);
    const greet: Record<string, number> = {};
    const since: Record<string, number> = {};
    let worst = 0;
    let why = '';
    let nextGreet = 3;
    for (let t = 0; t < 180; t += DT) {
        nextGreet -= DT;
        if (nextGreet <= 0) {
            nextGreet = 2 + rnd() * 3;
            const p = people[Math.floor(rnd() * people.length)];
            if (p.id !== habits.active?.id && !greet[p.id]) {
                greet[p.id] = 2.5;
                settleStopped(field, p.walker, people.filter((o) => o.id !== p.id && (greet[o.id] > 0 || o.id === habits.active?.id
                    || o.id === motion.chat?.aId || o.id === motion.chat?.bId))
                    .map((o) => (o.walker.phase === 'walk' && !(greet[o.id] > 0) ? { x: o.walker.tx, y: o.walker.ty } : o.walker)));
            }
        }
        const now = (): MotionPerson[] => people.map((p) => ({ ...p, held: greet[p.id] > 0, stopped: greet[p.id] > 0 }));
        const talking = motion.chat;
        tickHabit(habits, field, now().map((p) => (talking && (p.id === talking.aId || p.id === talking.bId) ? { ...p, held: true } : p)), DT, { blocked: false, rnd });
        const list = now().map((p) => (p.id === habits.active?.id ? { ...p, held: true } : p));
        const r = tickChat(motion, field, list, DT, { blocked: false, walkSpeed: cfg.walk.speedPxPerSec, rnd });
        planStrolls(motion, field, list, DT, rnd);
        for (const p of people) {
            if (greet[p.id] > 0) { greet[p.id] -= DT; continue; }
            stepWalker(p.walker, DT, { speed: r.speeds[p.id] ?? cfg.walk.speedPxPerSec, idleMinSec: 0, idleMaxSec: 0, stationary: true, yard: L.ground, headH: L.headH, wanderPx: 0, seed: p.id });
        }
        for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
            const a = people[i];
            const b = people[j];
            const key = `${i}-${j}`;
            const stop = (p: typeof a): boolean => greet[p.id] > 0 || p.walker.phase === 'idle';
            const c = clearance(field, a.walker.x, a.walker.y, b.walker.x, b.walker.y) / field.bodyW(Math.min(a.walker.y, b.walker.y));
            since[key] = stop(a) && stop(b) && c < -0.05 ? (since[key] ?? 0) + DT : 0;
            if (since[key] > worst) {
                worst = since[key];
                const tag = (p: typeof a): string => (greet[p.id] > 0 ? 'greet' : p.id === habits.active?.id ? habits.active.kind
                    : motion.chat && (p.id === motion.chat.aId || p.id === motion.chat.bId) ? `chat-${motion.chat.phase}` : 'idle');
                why = `${tag(a)}+${tag(b)} t=${t.toFixed(1)} c=${c.toFixed(2)}`;
            }
        }
    }
    return { worst, why };
}

export function createLifeStreetStopSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetMotion（任何停下都守一身寬）');

    for (const [W, H] of VIEWS) {
        suite.test(`${W}x${H}：看攤、休息、聊天、招呼、進出店口停下都不疊`, () => {
            const bad: string[] = [];
            for (let seed = 1; seed <= 24; seed++) {
                const r = simulateStops(W, H, seed * 977);
                if (r.worst > 0.5) bad.push(`${seed}:${r.worst.toFixed(1)}s ${r.why}`);
            }
            assert.equals('', bad.join(' | '));
        });
    }

    return suite;
}

export function createLifeStreetHabitsSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetHabits（生活感）');

    suite.test('直拿橫拿 180 秒：進店、出店、看攤、休息都會發生，一次只一人，聊天照舊每分鐘一次', () => {
        for (const [W, H] of VIEWS) {
            const portrait = H > W;
            const base = layoutStreet(portrait ? portraitStreetWidth(W, H) : W, H, cfg);
            const L = portrait ? squeezeToWalkBand(base, H) : squeezeToWalkBand(base, H, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
            const field = streetMotionField(L, W, H, portrait ? (L.ground.w / (1 - 2 * cfg.layout.marginXRel) - W) / 2 : 0);
            const ids = ['p0', 'p1', 'p2', 'p3', 'p4'];
            const spots = spreadStreetPeople(ids.map((id) => ({ id, sceneId: cfg.venues[0] })), L, H);
            const people = ids.map((id) => ({ id, walker: createWalker(spots[id].x, spots[id].y), held: false }));
            const motion = createMotionState();
            const habits = createHabitState();
            const rnd = seeded(977);
            const seen: Record<string, number> = { enter: 0, exit: 0, browse: 0, rest: 0, end: 0 };
            let meets = 0;
            for (let t = 0; t < 180; t += DT) {
                const talking = motion.chat;
                for (const e of tickHabit(habits, field, people.map((p) => ({ ...p, held: !!talking && (p.id === talking.aId || p.id === talking.bId) })), DT, { blocked: false, rnd })) seen[e.kind]++;
                const list = people.map((p) => ({ ...p, held: p.id === habits.active?.id }));
                const r = tickChat(motion, field, list, DT, { blocked: false, walkSpeed: cfg.walk.speedPxPerSec, rnd });
                meets += r.events.filter((e) => e.kind === 'meet').length;
                planStrolls(motion, field, list, DT, rnd);
                for (const p of people) {
                    stepWalker(p.walker, DT, { speed: r.speeds[p.id] ?? cfg.walk.speedPxPerSec, idleMinSec: 0, idleMaxSec: 0, stationary: true, yard: L.ground, headH: L.headH, wanderPx: 0, seed: p.id });
                }
            }
            assert.isTrue(seen.enter > 0 && seen.exit > 0 && seen.browse > 0 && seen.rest > 0, `${W}x${H} ${JSON.stringify(seen)}`);
            assert.isTrue(seen.exit <= seen.enter);
            assert.isTrue(meets >= 3, `${W}x${H} 聊天 ${meets}`);
        }
    });

    suite.test('被佔住或劇情中：中斷並收尾', () => {
        const habits = createHabitState();
        habits.active = { id: 'a', kind: 'shop', phase: 'do', t: 0 };
        const L = squeezeToWalkBand(layoutStreet(892, 412, cfg), 412, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
        const events = tickHabit(habits, streetMotionField(L, 892, 412, 0), [{ id: 'a', walker: createWalker(0, 0), held: false }], DT, { blocked: true, rnd: seeded(1) });
        assert.equals('end', events[0].kind);
        assert.isTrue(habits.active === null);
    });

    return suite;
}

export function createLifeStreetMotionRoomSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetMotion（讓場子、吵架避開）');

    const scene = () => {
        const L = squeezeToWalkBand(layoutStreet(892, 412, cfg), 412, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP);
        const field = streetMotionField(L, 892, 412, 0);
        const y = (field.y0 + field.y1) / 2;
        const person = (id: string, x: number) => ({ id, walker: createWalker(x, y), held: false });
        return { field, person };
    };

    suite.test('小劇場開演：站在場子裡的路人走到場子外', () => {
        const { field, person } = scene();
        const reach = field.bodyW(field.y0) * 2;
        field.keepOut = { x0: -reach, x1: reach };
        const people = [person('a', 0), person('b', 20)];
        planStrolls(createMotionState(), field, people, DT, seeded(3));
        for (const p of people) {
            assert.equals('walk', p.walker.phase);
            assert.isTrue(Math.abs(p.walker.tx) >= reach, `目的地還在場子裡 ${p.walker.tx}`);
        }
    });

    suite.test('吵架未和好的兩人靠近：各自走開、不找對方聊天', () => {
        const { field, person } = scene();
        field.avoid = () => true;
        const w = field.bodyW(field.y0);
        const people = [person('a', -w * 0.6), person('b', w * 0.6)];
        const state = createMotionState();
        state.chatIn = 0;
        tickChat(state, field, people, DT, { blocked: false, walkSpeed: cfg.walk.speedPxPerSec, rnd: seeded(5) });
        assert.isTrue(state.chat === null);
        planStrolls(state, field, people, DT, seeded(5));
        const [a, b] = people;
        assert.isTrue(a.walker.phase === 'walk' && b.walker.phase === 'walk');
        assert.isTrue(clearance(field, a.walker.tx, a.walker.ty, b.walker.tx, b.walker.ty) >= w * 0.5);
    });

    return suite;
}

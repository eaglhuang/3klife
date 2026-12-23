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
import { clearance, createMotionState, planStrolls, streetMotionField, tickChat } from '../assets/scripts/ui/life/LifeStreetMotion';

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

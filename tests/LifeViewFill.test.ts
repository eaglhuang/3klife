/** LifeViewFill.test.ts — 直拿 412 寬的鏡頭內（含平移後）至少看得到 4 人 */
import streetJson from '../assets/resources/data/life-proto-street.json';
import { assert, TestSuite } from './TestRunner';
import { createWalker, layoutStreet, stepWalker, setWalkTarget } from '../assets/scripts/ui/life/LifeStreetModel';
import type { StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { portraitStreetWidth, squeezeToWalkBand } from '../assets/scripts/ui/life/LifeStreetPortrait';
import { spreadStreetPeople } from '../assets/scripts/ui/life/LifeStreetFigure';
import { createMotionState, fillViewTargets, planStrolls, streetMotionField } from '../assets/scripts/ui/life/LifeStreetMotion';

const cfg = streetJson as unknown as StreetConfig;

export function createLifeViewFillSuite(): TestSuite {
    const suite = new TestSuite('LifeViewFill（鏡頭內至少 4 人）');
    suite.test('模擬 60 秒、鏡頭左中右平移：走到定位後都有 4 人', () => {
        const W = 412;
        const H = 892;
        const L = squeezeToWalkBand(layoutStreet(portraitStreetWidth(W, H), H, cfg), H);
        const max = (L.ground.w / (1 - 2 * cfg.layout.marginXRel) - W) / 2;
        const ids = ['a', 'b', 'c', 'd', 'e'];
        const spots = spreadStreetPeople(ids.map((id) => ({ id, sceneId: cfg.venues[0] })), L, H);
        const people = ids.map((id) => ({ id, walker: createWalker(spots[id].x, spots[id].y), held: false }));
        const state = createMotionState();
        let s = 7;
        const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        const dt = 1 / 30;
        for (const pan of [max, 0, -max]) {
            const field = streetMotionField(L, W, H, pan);
            let good = 0;
            let frames = 0;
            for (let t = 0; t < 20; t += dt) {
                planStrolls(state, field, people, dt, rnd);
                for (const m of fillViewTargets(field, people, rnd)) setWalkTarget(people[ids.indexOf(m.id)].walker, m.x, m.y);
                for (const p of people) {
                    stepWalker(p.walker, dt, { speed: cfg.walk.speedPxPerSec * 2, idleMinSec: 0, idleMaxSec: 0, stationary: true, yard: L.ground, headH: L.headH, wanderPx: 0, seed: p.id });
                }
                if (t < 12) continue;
                frames++;
                if (people.filter((p) => p.walker.x >= field.viewL && p.walker.x <= field.viewR).length >= 4) good++;
            }
            assert.isTrue(good / frames >= 0.95, `pan=${pan.toFixed(0)} ${(good / frames).toFixed(2)}`);
        }
    });
    return suite;
}

/**
 * LifeStreetAct.test.ts — street acts: data, sampling, pair limits, avoid boxes, stopping
 */
import { assert, TestSuite } from './TestRunner';
import actsJson from '../assets/resources/data/street-acts.json';
import duoJson from '../assets/resources/data/street-duo-skits-24.json';
import { actHalfSpan, compileActs, compileDuoSkits, missingActProps, sampleAct } from '../assets/scripts/ui/life/LifeStreetAct';
import type { ActData, DuoData } from '../assets/scripts/ui/life/LifeStreetAct';
import { ACT_EMOTE_MIN_PX, LifeStreetActStage } from '../assets/scripts/ui/life/LifeStreetActStage';
import type { ActPerson, ActWorld } from '../assets/scripts/ui/life/LifeStreetActStage';

import { actQaOf, pickActPair, pickActScript } from '../assets/scripts/ui/life/LifeStreetActTrigger';

export function createLifeStreetActSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetAct');
    const data = actsJson as unknown as ActData;
    const duo = duoJson as unknown as DuoData;
    const acts = compileActs(data);
    const skits = compileDuoSkits(duo, data);
    const person = (id: string, x: number): ActPerson => ({ id, x, y: 100, bodyW: 80, bodyH: 160, facing: 1 });
    const world = (patch: Partial<ActWorld> = {}): ActWorld => ({ viewL: -900, viewR: 900, viewTop: 800, avoid: [], isBusy: () => false, ...patch });
    const stage = (): LifeStreetActStage => new LifeStreetActStage(data.unitBodies, data.leadInSec);

    suite.test('8 acts are in data; those without prop art are left out and listed', () => {
        assert.equals(8, data.acts.length);
        assert.equals('nod,bow,give,cheers,ignore', acts.map((a) => a.id).join());
        assert.equals('wave,shake,five', missingActProps(data).map((m) => m.act).join());
    });

    suite.test('24 skits: every move and icon word is translated', () => {
        assert.equals(24, skits.length);
        for (const d of duo.items) {
            for (const s of d.steps) {
                assert.isTrue(!!data.duoMoves[s.action!]);
                assert.isTrue(!s.icon || !!data.duoIcons[s.icon]);
            }
        }
    });

    suite.test('every script: no overlap, no swap, ends near its start with a neutral body', () => {
        for (const s of [...acts, ...skits]) {
            for (let t = 0; t <= s.durationSec; t += 0.05) {
                const f = sampleAct(s, t);
                assert.isTrue(f.B.x - f.A.x >= 0.49);
            }
            const end = sampleAct(s, s.durationSec);
            for (const side of ['A', 'B'] as const) {
                const p = end[side];
                assert.isTrue(Math.abs(p.x - s.start[side].x) <= 0.11);
                assert.isTrue(Math.abs(p.y) < 1e-6 && Math.abs(p.sx - 1) < 1e-6 && Math.abs(p.sy - 1) < 1e-6 && p.tilt === 0);
            }
            assert.isTrue(actHalfSpan(s) <= 0.75);
        }
    });

    suite.test('at most two pairs, one pair per person, pairs do not overlap', () => {
        const st = stage();
        assert.isTrue(st.start(acts[0], person('a', -600), person('b', -500), world()));
        assert.isTrue(!st.start(acts[0], person('a', 0), person('c', 100), world()));
        assert.isTrue(!st.start(acts[0], person('c', -560), person('d', -540), world()));
        assert.isTrue(st.start(acts[0], person('c', 500), person('d', 600), world()));
        assert.isTrue(!st.start(acts[0], person('e', 0), person('f', 20), world()));
    });

    suite.test('no start over an avoid box or when busy', () => {
        const button = { x: -20, y: 150, w: 60, h: 60 };
        assert.isTrue(!stage().start(acts[0], person('a', -50), person('b', 50), world({ avoid: [button] })));
        assert.isTrue(!stage().start(acts[0], person('a', -50), person('b', 50), world({ isBusy: (id) => id === 'b' })));
    });

    suite.test('a full run: emotes are at least 40px and both are released once', () => {
        const st = stage();
        st.start(acts[0], person('a', -300), person('b', 300), world());
        let smallest = Infinity;
        for (let i = 0; i < 100 && st.count > 0; i++) {
            for (const v of st.tick(0.1, world())) for (const a of v.actors) if (a.emote) smallest = Math.min(smallest, a.emote.r * 2);
        }
        assert.isTrue(smallest >= ACT_EMOTE_MIN_PX && smallest < Infinity);
        const out = st.takeReleased();
        assert.equals(2, out.length);
        assert.isTrue(out.every((r) => r.done));
        assert.equals(0, st.takeReleased().length);
    });

    suite.test('busy (click, skit, shift) stops the pair at once, feet on the ground', () => {
        const st = stage();
        st.start(skits[0], person('a', -100), person('b', 100), world());
        st.tick(1.5, world());
        assert.equals(0, st.tick(0.1, world({ isBusy: (id) => id === 'a' })).length);
        const out = st.takeReleased();
        assert.equals(2, out.length);
        assert.isTrue(out.every((r) => !r.done && r.y === 100));
    });

    suite.test('trigger picks only people standing near, unless QA', () => {
        const at = (id: string, x: number) => ({ id, x, y: 0, bodyW: 50 });
        assert.equals(pickActPair([at('a', 0), at('b', 500)], () => 0), null);
        assert.equals(pickActPair([at('a', 0), at('b', 500)], () => 0, true)?.join(), 'a,b');
        assert.equals(pickActPair([at('a', 0), at('b', 100)], () => 0)?.join(), 'a,b');
    });

    suite.test('trigger keeps a duo skit for the matching relation and reads the QA switch', () => {
        const list = [{ id: 'duo', relation: '好友' }, { id: 'solo', relation: '' }];
        assert.equals(pickActScript(list, 'stranger', () => 0), 'solo');
        assert.equals(pickActScript(list, 'friend', () => 0), 'duo');
        assert.equals(actQaOf('?streetQa=1'), null);
        assert.equals(actQaOf('?a=1&streetActQa=1'), '1');
    });

    return suite;
}

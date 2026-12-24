/**
 * AcademyLessonScene.test.ts — 上課演出的純邏輯：能力拆解、噴數字規劃、時間軸、時鐘。
 */
import { TestSuite, assert } from './TestRunner';
import { LESSON_BASE_SOURCE, LESSON_MAX_NUMBER_NODES, fitChunksToGain, planNumberChunks, splitLessonGain } from '../assets/scripts/ui/coreux/AcademyLessonSplit';
import { LESSON_MAX_PARTICLES, LessonClock, lessonArrivedSum, lessonChunkAt, lessonParticlesAt, lessonPhaseAt, lessonRainbowAlpha } from '../assets/scripts/ui/coreux/AcademyLessonTimeline';
import {
    LESSON_ACT_FX_COUNT, LESSON_REACT_FX_COUNT, createLessonActPose, createLessonFxPose,
    lessonActFxAt, lessonActPoseAt, lessonPropSpec, lessonReactFxAt, lessonReactShapes,
} from '../assets/scripts/ui/coreux/AcademyLessonActs';
import type { LessonActPose, LessonOutcome } from '../assets/scripts/ui/coreux/AcademyLessonActs';
import { LESSON_SCENE_MS } from '../assets/scripts/ui/coreux/AcademyMobileTypes';

let seed = 12345;
const rnd = (): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const sumOf = (s: { base: number; mentors: { amount: number }[] }): number => s.base + s.mentors.reduce((a, m) => a + m.amount, 0);

export function createAcademyLessonSceneSuite(): TestSuite {
    const suite = new TestSuite('AcademyLessonScene');

    suite.test('拆解：加總恆等於 total（隨機 3000 組）', () => {
        for (let n = 0; n < 3000; n++) {
            const total = Math.floor(rnd() * 80);
            const base = Math.floor(rnd() * 60);
            const cnt = Math.floor(rnd() * 4);
            const ms = Array.from({ length: cnt }, (_, i) => ({ id: 'm' + i, name: 'n' + i, burst: rnd() < 0.5, bonusPct: rnd() < 0.2 ? 0 : Math.round(rnd() * 30) }));
            const s = splitLessonGain('str', total, base, ms);
            assert.equals(total, sumOf(s), `n=${n}`);
            assert.isTrue(s.base >= 0 && s.mentors.every((m) => Number.isInteger(m.amount) && m.amount >= 0));
            const s2 = splitLessonGain('str', total, base, ms);
            assert.equals(JSON.stringify(s), JSON.stringify(s2));
        }
    });

    suite.test('拆解：邊界（0、無陪練、全 0、碰上限）', () => {
        assert.equals(0, sumOf(splitLessonGain('int', 0, 5, [{ id: 'a', name: 'a', burst: true, bonusPct: 10 }])));
        const none = splitLessonGain('int', 9, 4, []);
        assert.equals(9, none.base);
        const zero = splitLessonGain('int', 9, 4, [{ id: 'a', name: 'a', burst: false, bonusPct: 0 }]);
        assert.equals(9, zero.base);
        assert.equals(0, zero.mentors[0].amount);
        const capped = splitLessonGain('int', 3, 10, [{ id: 'a', name: 'a', burst: false, bonusPct: 10 }]);
        assert.equals(3, capped.base);
        assert.equals(0, capped.mentors[0].amount);
        const even = splitLessonGain('int', 5, 0, [{ id: 'b', name: 'b', burst: false, bonusPct: 10 }, { id: 'a', name: 'a', burst: false, bonusPct: 10 }]);
        assert.equals(5, sumOf(even));
        assert.equals(3, even.mentors[1].amount, '同值時 id 小者先得餘數');
    });

    suite.test('噴數字：來源加總、總和、節點上限', () => {
        for (let n = 0; n < 500; n++) {
            const total = Math.floor(rnd() * 500);
            const ms = Array.from({ length: 3 }, (_, i) => ({ id: 'm' + i, name: 'n', burst: rnd() < 0.7, bonusPct: 1 + Math.round(rnd() * 30) }));
            const s = splitLessonGain('cha', total, Math.floor(rnd() * 100), ms);
            const chunks = planNumberChunks(s);
            assert.isTrue(chunks.length <= LESSON_MAX_NUMBER_NODES);
            assert.equals(total, chunks.reduce((a, c) => a + c.value, 0));
            for (const m of s.mentors) assert.equals(m.amount, chunks.filter((c) => c.source === m.id).reduce((a, c) => a + c.value, 0));
            assert.equals(s.base, chunks.filter((c) => c.source === LESSON_BASE_SOURCE).reduce((a, c) => a + c.value, 0));
        }
        const tight = planNumberChunks(splitLessonGain('str', 100, 10, [{ id: 'a', name: 'a', burst: true, bonusPct: 5 }]), 4);
        assert.isTrue(tight.length <= 4);
        assert.equals(100, tight.reduce((a, c) => a + c.value, 0));
        const noBurst = planNumberChunks(splitLessonGain('str', 10, 4, [{ id: 'a', name: 'a', burst: false, bonusPct: 5 }]));
        assert.equals(1, noBurst.filter((c) => c.source === 'a').length);
    });

    suite.test('時間軸：階段邊界與倍速', () => {
        assert.equals('burst', lessonPhaseAt(0, true).phase);
        assert.equals('burst', lessonPhaseAt(399, true).phase);
        assert.equals('enter', lessonPhaseAt(400, true).phase);
        assert.equals('act', lessonPhaseAt(900, true).phase);
        assert.equals('settle', lessonPhaseAt(2400, true).phase);
        assert.equals('done', lessonPhaseAt(2800, true).phase);
        assert.isTrue(lessonPhaseAt(100, true).burstT >= 0);
        assert.equals(-1, lessonPhaseAt(100, false).burstT);
        assert.equals(-1, lessonPhaseAt(500, true).burstT);
        assert.equals(0, lessonPhaseAt(900, true).actIndex);
        assert.equals(2, lessonPhaseAt(2399, true).actIndex);
        assert.equals(-1, lessonPhaseAt(500, true).actIndex);
        const c = new LessonClock(() => {});
        c.setSpeed(2);
        c.advance(1000);
        assert.equals(2000, c.sceneMs);
    });

    suite.test('時間軸：數字 2400 前全部飛完且加總吻合', () => {
        const vals = [3, 4, 5, 6, 7];
        assert.equals('wait', lessonChunkAt(899, 0, 5).phase);
        assert.equals(0, lessonArrivedSum(1000, vals));
        assert.equals(25, lessonArrivedSum(2400, vals));
        for (let i = 0; i < vals.length; i++) assert.equals('gone', lessonChunkAt(2400, i, vals.length).phase);
    });

    suite.test('時鐘：onDone 只一次、跳過、dispose 後不回呼', () => {
        let n = 0;
        const a = new LessonClock(() => { n++; });
        a.advance(3000);
        a.advance(3000);
        a.skip();
        assert.equals(1, n);
        let m = 0;
        const b = new LessonClock(() => { m++; });
        b.skip();
        b.skip();
        b.advance(5000);
        assert.equals(1, m);
        assert.equals(LESSON_SCENE_MS, b.sceneMs);
        let k = 0;
        const c = new LessonClock(() => { k++; });
        c.advance(100);
        c.dispose();
        c.advance(5000);
        c.skip();
        assert.equals(0, k);
    });

    suite.test('粒子：上限、沒有爆發就沒有、演完清空；彩虹需 3 人', () => {
        const heads = Array.from({ length: 5 }, (_, i) => ({ x: i * 10, y: 0 }));
        const sky = [{ x: 0, y: 100 }, { x: 50, y: 120 }, { x: 90, y: 90 }];
        for (let ms = 0; ms <= 2800; ms += 10) {
            assert.isTrue(lessonParticlesAt(ms, heads, sky).length <= LESSON_MAX_PARTICLES, `ms=${ms}`);
            assert.equals(0, lessonParticlesAt(ms, [], sky).length);
        }
        assert.isTrue(lessonParticlesAt(200, heads, sky).every((p) => p.kind === 'spark'));
        assert.isTrue(lessonParticlesAt(700, heads, sky).some((p) => p.kind === 'paper'));
        assert.equals(0, lessonParticlesAt(2800, heads, sky).length);
        assert.equals(0, lessonRainbowAlpha(2800, 2));
        assert.equals(1, lessonRainbowAlpha(2800, 3));
    });

    suite.test('數字：調整到實際增量（上限截掉時）加總恰等於 gain', () => {
        for (let n = 0; n < 1000; n++) {
            const total = 1 + Math.floor(rnd() * 200);
            const gain = Math.floor(rnd() * total);
            const s = splitLessonGain('str', total, Math.floor(rnd() * 50), [{ id: 'a', name: 'a', burst: true, bonusPct: 1 + Math.round(rnd() * 20) }]);
            const fitted = fitChunksToGain(planNumberChunks(s), gain);
            assert.equals(gain, fitted.reduce((a, c) => a + c.value, 0), `n=${n}`);
            assert.isTrue(fitted.every((c) => c.value > 0));
        }
        assert.equals(0, fitChunksToGain([{ source: 'a', value: 5 }], 0).length);
    });

    const STATS = ['str', 'int', 'lea', 'pol', 'cha'] as const;
    const OUTCOMES: readonly LessonOutcome[] = ['great', 'good', 'fail'];
    const at = (stat: typeof STATS[number], ms: number, o: LessonOutcome = 'good', order = 0): LessonActPose => lessonActPoseAt(stat, ms, o, order, createLessonActPose());
    /** 一段時間內的姿態軌跡（用來比較兩段動作是否不同） */
    const track = (stat: typeof STATS[number], o: LessonOutcome, from: number, to: number): number[] => {
        const out: number[] = [];
        for (let ms = from; ms <= to; ms += 50) { const p = at(stat, ms, o); out.push(p.dx, p.dy, p.lean / 90, p.sy, p.tx, p.ty, p.tr / 90); }
        return out;
    };
    const gap = (a: number[], b: number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

    suite.test('動作：五課兩兩明顯不同，且都真的在動', () => {
        for (const a of STATS) {
            const ta = track(a, 'good', 900, 2200);
            const moved = ta.some((v, i) => Math.abs(v - ta[i % 7]) > 0.1);
            assert.isTrue(moved, `${a} 要有動作`);
            for (const b of STATS) if (a !== b) assert.isTrue(gap(ta, track(b, 'good', 900, 2200)) > 0.15, `${a} vs ${b}`);
        }
    });

    suite.test('反應：大成功、一般、失手定格各不相同；大成功跳得最高', () => {
        for (const stat of STATS) {
            const end = OUTCOMES.map((o) => track(stat, o, LESSON_SCENE_MS, LESSON_SCENE_MS));
            assert.isTrue(gap(end[0], end[1]) > 0.03, `${stat} great/good`);
            assert.isTrue(gap(end[1], end[2]) > 0.1, `${stat} good/fail`);
            assert.isTrue(at(stat, LESSON_SCENE_MS, 'fail').sy < 0.9, `${stat} 垂頭`);
            const peak = (o: LessonOutcome): number => { let m = 0; for (let ms = 2250; ms <= 2800; ms += 10) m = Math.max(m, at(stat, ms, o).dy); return m; };
            assert.isTrue(peak('great') > peak('good') + 0.08, `${stat} 跳高`);
        }
    });

    suite.test('姿態：全程數值有限、幅度受限、逐幀不跳格，寫進同一物件', () => {
        const p = createLessonActPose();
        for (const stat of STATS) for (const o of OUTCOMES) for (let order = 0; order < 4; order++) {
            let prev: LessonActPose | null = null;
            for (let ms = 0; ms <= LESSON_SCENE_MS; ms += 8) {
                assert.isTrue(lessonActPoseAt(stat, ms, o, order, p) === p);
                assert.isTrue(Object.values(p).every((v) => Number.isFinite(v)), `${stat} ${o} ${ms}`);
                assert.isTrue(Math.abs(p.dx) < 0.3 && p.dy > -0.1 && p.dy < 0.35 && p.sy > 0.75 && p.sy < 1.2 && p.sx > 0.85 && p.sx < 1.2, `${stat} ${o} ${ms}`);
                if (prev) assert.isTrue(Math.abs(p.dx - prev.dx) < 0.06 && Math.abs(p.dy - prev.dy) < 0.06 && Math.abs(p.sy - prev.sy) < 0.06 && Math.abs(p.ty - prev.ty) < 0.09, `跳格 ${stat} ${o} ${order} ${ms}`);
                prev = { ...p };
            }
        }
        assert.equals(at('str', 0).dx, at('str', 900).dx);
        assert.equals(at('str', 99999).sy, at('str', LESSON_SCENE_MS).sy);
    });

    suite.test('道具與特效：每課都有道具剪影，特效節點值有限', () => {
        const f = createLessonFxPose();
        for (const stat of STATS) {
            const spec = lessonPropSpec(stat);
            assert.isTrue(spec.tool.shapes.length > 0 && spec.fx.length > 0, stat);
            for (const o of OUTCOMES) for (let ms = 0; ms <= LESSON_SCENE_MS; ms += 40) {
                const p = at(stat, ms, o);
                for (let i = 0; i < LESSON_ACT_FX_COUNT[stat]; i++) {
                    lessonActFxAt(stat, p, i, f);
                    assert.isTrue(Object.values(f).every((v) => Number.isFinite(v)) && f.alpha >= 0 && f.alpha <= 1, `${stat} fx ${ms}`);
                }
                for (let i = 0; i < LESSON_REACT_FX_COUNT[o]; i++) {
                    lessonReactFxAt(o, ms, i, f);
                    assert.isTrue(Object.values(f).every((v) => Number.isFinite(v)) && f.alpha >= 0 && f.alpha <= 1, `${o} react ${ms}`);
                }
            }
        }
        for (const o of OUTCOMES) for (let i = 0; i < LESSON_REACT_FX_COUNT[o]; i++) assert.isTrue(lessonReactShapes(o, i).length > 0);
    });

    return suite;
}

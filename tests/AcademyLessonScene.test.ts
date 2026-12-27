/**
 * AcademyLessonScene.test.ts — 上課演出的純邏輯：能力拆解、噴數字規劃、時間軸、時鐘。
 */
import { TestSuite, assert } from './TestRunner';
import { LESSON_BASE_SOURCE, LESSON_MAX_NUMBER_NODES, fitChunksToGain, planNumberChunks, splitLessonGain } from '../assets/scripts/ui/coreux/AcademyLessonSplit';
import { LessonClock, clampFloatX, lessonArrivedSum, lessonChunkAt, lessonFloatHalfWidth, lessonPhaseAt, placeLessonFloats,
    lessonFriendBonus, lessonFriendFloatAt, lessonStageLayout } from '../assets/scripts/ui/coreux/AcademyLessonTimeline';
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
        assert.equals('ready', lessonPhaseAt(0).phase);
        assert.equals('ready', lessonPhaseAt(399).phase);
        assert.equals('enter', lessonPhaseAt(400).phase);
        assert.equals('act', lessonPhaseAt(900).phase);
        assert.equals('settle', lessonPhaseAt(2400).phase);
        assert.equals('done', lessonPhaseAt(2800).phase);
        assert.equals(0, lessonPhaseAt(900).actIndex);
        assert.equals(2, lessonPhaseAt(2399).actIndex);
        assert.equals(-1, lessonPhaseAt(500).actIndex);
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

    suite.test('飄字：最左車道與放大時仍在畫面內', () => {
        const halfScreen = 540;
        const margin = 32;
        const half = lessonFloatHalfWidth(3, 60, 1.35 * 2.67, 12);
        const x = clampFloatX(-700, half, halfScreen, margin);
        assert.isTrue(x - half >= -halfScreen + margin - 1e-9, `左界 ${x}`);
        assert.equals(x, clampFloatX(x, half, halfScreen, margin));
        const spots = placeLessonFloats([{ startMs: 900, x: -520, y: 0, halfW: half, halfH: 60 * 0.5 * 1.35 * 2.67 }], { halfScreen, margin, stepX: 60 * 2.67, stepY: 216, overlapMs: 800 });
        assert.isTrue(spots[0].x - half >= -halfScreen + margin - 1e-9, `車道 ${spots[0].x}`);
        const s135 = clampFloatX(-500, lessonFloatHalfWidth(2, 48, 1.35 * 2.67, 12), halfScreen, margin);
        assert.isTrue(s135 >= -halfScreen + margin, `兩位數 ${s135}`);
    });

    suite.test('飄字：兩位數比一位數寬，放不下就置中不出界', () => {
        assert.isTrue(lessonFloatHalfWidth(3, 60, 1, 12) > lessonFloatHalfWidth(2, 48, 1, 12));
        assert.equals(0, clampFloatX(300, 900, 540, 32));
    });

    suite.test('飄字：同時段連續兩個不重疊', () => {
        const u = 2.67;
        const halfScreen = 540;
        const mk = (startMs: number, text: string, size: number): { startMs: number; x: number; y: number; halfW: number; halfH: number } => ({
            startMs, x: -200, y: 300, halfW: lessonFloatHalfWidth(text.length, size, 1.35 * u, 12), halfH: size * 0.5 * 1.35 * u,
        });
        const boxes = [mk(900, '+10', 60), mk(950, '+9', 48), mk(980, '+10', 60)];
        const spots = placeLessonFloats(boxes, { halfScreen, margin: 32, stepX: 60 * u, stepY: 216, overlapMs: 800 });
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
            const overlap = Math.abs(spots[i].x - spots[j].x) < boxes[i].halfW + boxes[j].halfW && Math.abs(spots[i].y - spots[j].y) < boxes[i].halfH + boxes[j].halfH;
            assert.isTrue(!overlap, `${i} 與 ${j} 重疊`);
        }
        for (const s of spots) assert.isTrue(Math.abs(s.x) <= halfScreen, `出界 ${s.x}`);
    });

    const BAR = { barW: (v: number): number => Math.min(v - 20, 370), barH: 64, btnW: 150, btnH: 68, headroom: 200 };

    suite.test('站位：直拿 1～5 位陪練格狀並排，每排三個、不重疊、不出界、不壓結算條', () => {
        for (const [W, H] of [[1080, 1920], [1080, 2338], [720, 1280]]) {
            const inset = { left: 0, right: 0, top: H * 0.05, bottom: H * 0.03 };
            for (let n = 0; n <= 7; n++) {
                const lay = lessonStageLayout(W, H, inset, { ...BAR, mentors: n });
                assert.equals(Math.min(n, 5) + 1, lay.actors.length, `${W}x${H} ${n}`);
                const rows = new Set(lay.actors.map((a) => a.y)).size;
                assert.equals(Math.ceil(lay.actors.length / 3), rows, `${W}x${H} ${n} 排數`);
                const barTop = lay.barY + 32 * lay.u;
                const boxes = lay.actors.map((a) => {
                    const w = Math.min(a.h * 1.2, a.maxW);
                    return { l: a.x - w / 2, r: a.x + w / 2, b: a.y, t: a.y + a.h };
                });
                boxes.forEach((p, i) => {
                    assert.isTrue(p.l >= -W / 2 && p.r <= W / 2 && p.b >= barTop && p.t <= H / 2 - inset.top - 200 * lay.u + 1e-6, `${W}x${H} ${n} 第 ${i} 個出界`);
                    boxes.slice(i + 1).forEach((q) => assert.isTrue(!(p.l < q.r && q.l < p.r && p.b < q.t && q.b < p.t), `${W}x${H} ${n} 重疊`));
                });
                assert.equals(Math.max(...lay.actors.map((a) => a.y)), lay.actors[0].y, '學員在上排');
            }
        }
    });

    suite.test('站位：橫拿一排、最多三位陪練，左半各占一格不互疊，人少時更大', () => {
        const W = 1920;
        const size = (n: number) => lessonStageLayout(W, 1080, { left: 0, right: 0, top: 0, bottom: 0 }, { ...BAR, mentors: n });
        const lay = size(5);
        assert.equals(4, lay.actors.length);
        assert.isTrue(lay.actors.every((a) => a.y === lay.groundY));
        lay.actors.forEach((a, i) => {
            assert.isTrue(a.x - a.maxW / 2 >= -W / 2 && a.x + a.maxW / 2 <= lay.barX - (BAR.barW(W / lay.u) / 2) * lay.u, `第 ${i} 個不壓結算條`);
            if (i) assert.isTrue(a.x - a.maxW / 2 >= lay.actors[i - 1].x + lay.actors[i - 1].maxW / 2, `第 ${i} 個不互疊`);
        });
        assert.isTrue(size(1).actors[0].h >= 540, `兩人時高 ${size(1).actors[0].h}`);
    });

    suite.test('友情彈字：份量不超過實際增量、失手沒有；出現後上升再淡出', () => {
        assert.equals(4, lessonFriendBonus(false, 12, 4));
        assert.equals(3, lessonFriendBonus(false, 3, 4));
        assert.equals(0, lessonFriendBonus(true, 12, 4));
        assert.equals(0, lessonFriendBonus(false, 0, 4));
        assert.equals(0, lessonFriendFloatAt(1600).alpha);
        assert.equals(1, lessonFriendFloatAt(2000).alpha);
        assert.equals(0, lessonFriendFloatAt(LESSON_SCENE_MS).alpha);
        assert.isTrue(lessonFriendFloatAt(2200).rise > lessonFriendFloatAt(1800).rise);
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
            assert.isTrue((spec.tool.shapes.length > 0 || stat === 'str') && spec.fx.length > 0, stat);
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

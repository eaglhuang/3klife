/**
 * AcademyBurstTimeline.test.ts — 學府爆發三段演出：分段、秒數、數字拆分、白閃只一次、鏡頭與大字。
 * 秒數照核准示範 docs/ui-ux/academy-storyboard-1226/burst-tiers-render.py。
 */
import { TestSuite, assert } from './TestRunner';
import {
    burstCameraAt, burstConfig, burstDimAlpha, burstFlashAlpha, burstHeadAt, burstImpacts, burstNumberAt, burstNumbers,
    burstStage, burstTierOf, burstTotalAt, splitBurstNumbers,
} from '../assets/scripts/ui/coreux/AcademyBurstTimeline';
import { burstPlanOf } from '../assets/scripts/ui/coreux/AcademyBurstScene';
import { LessonClock } from '../assets/scripts/ui/coreux/AcademyLessonTimeline';
import type { LessonSceneInput } from '../assets/scripts/ui/coreux/AcademyMobileTypes';

const close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const input = (patch: Partial<LessonSceneInput>, burst = [true]): LessonSceneInput => ({
    studentId: 's', studentName: 's', stat: 'str', title: 't', failed: false,
    split: { stat: 'str', total: 14, base: 10, mentors: burst.map((b, i) => ({ id: 'm' + i, name: 'n', burst: b, amount: 0 })) },
    extraGains: [], before: 50, after: 64, cap: 120, tr: (_k, f) => f, ...patch,
});

export function createAcademyBurstTimelineSuite(): TestSuite {
    const suite = new TestSuite('AcademyBurstTimeline');

    suite.test('分段：1～2、3～4、5 以上；大頭數量＝教官數', () => {
        assert.equals('1,1,2,2,3,3', [1, 2, 3, 4, 5, 6].map(burstTierOf).join(','));
        for (let n = 1; n <= 7; n++) {
            assert.equals(n, burstConfig(n).booms.length);
            for (const [w, h] of [[1080, 1920], [1688, 780]]) assert.equals(n, burstStage(w, h, n).homes.length);
        }
    });

    suite.test('秒數：總長、爆炸、飛行、收束與大字照示範', () => {
        const [a, b, c] = [burstConfig(1), burstConfig(3), burstConfig(5)];
        assert.equals('3,3.85,4.45', [a.dur, b.dur, c.dur].join(','));
        assert.equals('0.95', a.booms.join(','));
        assert.equals('1.05,1.33,1.61', b.booms.join(','));
        assert.equals('1.6,1.6,1.6,1.6,1.6', c.booms.join(','));
        assert.equals('0.32,0.28,0.3', [a.fly, b.fly, c.fly].join(','));
        assert.equals('1.95/2.05,2.62/2.73,3.1/3.2', [a, b, c].map((x) => x.absorb + '/' + x.show).join(','));
        assert.equals(1, burstImpacts(c).length);
        assert.equals(3, burstImpacts(b).length);
    });

    suite.test('數字拆分：加總恰等於實際增益，每顆至少 1', () => {
        for (let gain = 0; gain <= 200; gain++) {
            for (const parts of [5, 14, 32]) {
                const v = splitBurstNumbers(gain, parts);
                assert.equals(gain, v.reduce((x, y) => x + y, 0), `gain=${gain} parts=${parts}`);
                assert.equals(Math.min(gain, parts), v.length);
                assert.isTrue(v.every((x) => Number.isInteger(x) && x >= 1));
            }
        }
    });

    suite.test('數字與大字：顆數、收束後等於增益、收束後數字消失', () => {
        for (const [n, count] of [[1, 5], [3, 14], [5, 32]]) {
            const cfg = burstConfig(n);
            const stage = burstStage(1080, 1920, n);
            const nums = burstNumbers(cfg, stage, 96);
            assert.equals(count, nums.length);
            assert.isTrue(!burstTotalAt(cfg, nums, 96, cfg.show - 0.01).visible);
            let last = 0;
            for (let t = cfg.show; t <= cfg.dur; t += 0.02) {
                const total = burstTotalAt(cfg, nums, 96, t);
                if (!total.visible) continue;
                assert.isTrue(total.value >= last && total.value <= 96);
                last = total.value;
            }
            assert.equals(96, burstTotalAt(cfg, nums, 96, cfg.dur).value);
            assert.isTrue(nums.every((x) => !burstNumberAt(x, stage, cfg.dur).visible));
            assert.equals(n >= 5, burstTotalAt(cfg, nums, 96, cfg.dur).banner > 0, `橫幅 n=${n}`);
        }
    });

    suite.test('白閃：只有 5 人以上、只閃一次、0.3 秒內', () => {
        for (let n = 1; n <= 6; n++) {
            const cfg = burstConfig(n);
            let rises = 0;
            let lit = 0;
            let prev = 0;
            for (let ms = 0; ms <= cfg.dur * 1000; ms += 5) {
                const a = burstFlashAlpha(cfg, ms / 1000);
                if (a > 0 && prev === 0) rises++;
                if (a > 0) lit += 0.005;
                prev = a;
            }
            assert.equals(n >= 5 ? 1 : 0, rises, `n=${n}`);
            assert.isTrue(lit <= 0.31);
        }
        assert.isTrue(close(0.88, burstFlashAlpha(burstConfig(5), 1.65)));
    });

    suite.test('氛圍與鏡頭：第一段不暗；第三段明顯晃動推近；開頭結尾不晃', () => {
        const peak = (n: number): number => {
            const cfg = burstConfig(n);
            let m = 0;
            for (let t = 0; t <= cfg.dur; t += 0.01) m = Math.max(m, Math.abs(burstCameraAt(cfg, t).dx));
            return m;
        };
        assert.equals(0, burstDimAlpha(burstConfig(1), 2));
        assert.isTrue(burstDimAlpha(burstConfig(3), 2) < burstDimAlpha(burstConfig(5), 2));
        assert.isTrue(peak(1) < peak(3) && peak(3) < peak(5));
        for (const n of [1, 3, 5]) {
            assert.equals(1, burstCameraAt(burstConfig(n), 0).zoom);
            assert.isTrue(burstCameraAt(burstConfig(n), burstConfig(n).dur).zoom < 1.01);
        }
    });

    suite.test('大頭：爆炸前震動、爆炸後飛向學生、飛到就消失', () => {
        const cfg = burstConfig(3);
        const stage = burstStage(1080, 1920, 3);
        for (let i = 0; i < 3; i++) {
            const b = cfg.booms[i];
            assert.isTrue(burstHeadAt(cfg, stage, i, b - 0.05).shaking);
            const flying = burstHeadAt(cfg, stage, i, b + cfg.fly - 0.001);
            assert.isTrue(flying.flying && flying.trail.length === 9);
            assert.isTrue(Math.hypot(flying.x - stage.target.x, flying.y - stage.target.y) < 5);
            assert.isTrue(!burstHeadAt(cfg, stage, i, b + cfg.fly).visible);
        }
    });

    suite.test('觸發：要有彩圈、練成、有增益；參與教官全部算', () => {
        assert.equals(3, burstPlanOf(input({}, [true, false, false]))!.mentors.length);
        assert.equals(14, burstPlanOf(input({}))!.gain);
        assert.equals(null, burstPlanOf(input({}, [false, false])));
        assert.equals(null, burstPlanOf(input({ failed: true })));
        assert.equals(null, burstPlanOf(input({ after: 50 })));
    });

    suite.test('時鐘：依段落總長結束、2 倍速、跳過只回呼一次', () => {
        let done = 0;
        const c = new LessonClock(() => { done++; }, 4450);
        c.setSpeed(2);
        c.advance(2000);
        assert.equals(0, done);
        c.advance(300);
        c.skip();
        assert.equals(1, done);
        assert.equals(4450, c.sceneMs);
    });

    return suite;
}

/**
 * TeaMiniGameRules — 茶藝打工小遊戲的純邏輯測試：圈數、圈速窗、沫散與超時、暫停、跳點、時限、中途離開（null）、評等邊界。
 * 取樣用固定間隔（50 毫秒）與等角速度手寫，期望值好算。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    TEA_RULES, createTeaRun, releaseTea, runTeaOps, stepTea, teaGrade, teaNear, teaSweetLaps, tickTea, wrapAngle,
    type TeaOp, type TeaRun,
} from '../assets/scripts/core/life/work/TeaMiniGameRules';

/** 參數順序：實際值在前、期望值在後 */
const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };

const STEP_MS = 50;
const TWO_PI = Math.PI * 2;

/**
 * 連續取樣：依序畫出每一圈（毫秒數），每圈 = 等間隔取樣、角度等速前進。
 * 第一個取樣只當基準（不計時間），之後每筆 +50 毫秒；每圈角度多跑 0.1%，確保剛好過 2π。
 */
function trace(laps: readonly number[], startT = 0, startAngle = 0): TeaOp[] {
    const ops: TeaOp[] = [{ t: startT, kind: 'move', angle: startAngle, near: true }];
    let t = startT;
    let ang = startAngle;
    for (const lapMs of laps) {
        const n = lapMs / STEP_MS;
        const step = (TWO_PI * 1.001) / n;
        for (let i = 0; i < n; i++) {
            t += STEP_MS;
            ang += step;
            ops.push({ t, kind: 'move', angle: ang, near: true });
        }
    }
    return ops;
}

/** 直接用 stepTea 跑一串取樣，回傳最後的 run（不經 runTeaOps） */
function runSteps(ops: readonly TeaOp[]): TeaRun {
    const run = createTeaRun();
    for (const op of ops) {
        if (op.kind === 'move') stepTea(run, op.t, op.angle, op.near);
        else if (op.kind === 'release') { tickTea(run, op.t); releaseTea(run); }
    }
    return run;
}

export function createTeaMiniGameRulesSuite(): TestSuite {
    const suite = new TestSuite('TeaMiniGameRules（茶藝打工純邏輯）');

    suite.test('規則常數：3 圈、20 秒、沫散 <1 秒、超時 >6 秒、穩 1.5～3.5 秒', () => {
        assert.equals(TEA_RULES.laps, 3);
        assert.equals(TEA_RULES.timeLimitMs, 20000);
        assert.equals(TEA_RULES.fastLapMs, 1000);
        assert.equals(TEA_RULES.slowLapMs, 6000);
        assert.equals(TEA_RULES.sweetMinMs, 1500);
        assert.equals(TEA_RULES.sweetMaxMs, 3500);
    });

    suite.test('wrapAngle 把角度差折到 [-π, π)', () => {
        assert.equals(Math.abs(wrapAngle(TWO_PI + 0.1) - 0.1) < 1e-9, true);
        assert.equals(Math.abs(wrapAngle(-TWO_PI - 0.1) + 0.1) < 1e-9, true);
        const w = wrapAngle(3.5);
        assert.isTrue(w >= -Math.PI && w < Math.PI);
    });

    suite.test('軌道帶：半徑 100 時 130 在帶內、131 不在帶內，內側 70 在、69 不在', () => {
        assert.isTrue(teaNear(130, 100));
        assert.isTrue(!teaNear(131, 100));
        assert.isTrue(teaNear(70, 100));
        assert.isTrue(!teaNear(69, 100));
    });

    suite.test('三圈都在 1.5～3.5 秒：很好（2）', () => {
        const run = runSteps(trace([2000, 2000, 2000]));
        assert.equals(run.laps, 3);
        assert.equals(run.endMs !== null, true);
        assert.equals(teaGrade(run), 2);
    });

    suite.test('三圈裡 2 圈穩就很好；只有 1 圈穩則普通（1）', () => {
        assert.equals(teaGrade(runSteps(trace([2000, 2000, 1200]))), 2);
        assert.equals(teaGrade(runSteps(trace([2000, 1200, 1200]))), 1);
    });

    suite.test('圈速窗邊界：1500 與 3500 算穩，1450 與 3550 不算', () => {
        assert.equals(teaSweetLaps(runSteps(trace([1500, 3500, 1500]))), 3);
        assert.equals(teaSweetLaps(runSteps(trace([1450, 3550, 1450]))), 0);
    });

    suite.test('兩圈完成（時限到）：普通（1）；只有一圈：搞砸（0）', () => {
        const two = runSteps(trace([2000, 2000]));
        assert.equals(two.laps, 2);
        assert.equals(two.endMs, null);
        tickTea(two, TEA_RULES.timeLimitMs);
        assert.equals(teaGrade(two), 1);
        assert.equals(teaGrade(runSteps(trace([2000]))), 0);
    });

    suite.test('沫散：一圈不到 1 秒不計圈，並記沫散；有沫散即使三圈全完也是搞砸（0）', () => {
        const ops = trace([800, 2000, 2000, 2000]);
        const run = createTeaRun();
        const events = ops.filter((o): o is Extract<TeaOp, { kind: 'move' }> => o.kind === 'move')
            .map((o) => stepTea(run, o.t, o.angle, o.near));
        assert.isTrue(events.includes('scatter'));
        assert.equals(run.scattered, 1);
        assert.equals(run.laps, 3);
        assert.equals(teaGrade(run), 0);
    });

    suite.test('超時：一圈超過 6 秒回傳 timeout、不計圈，並記超時；有超時即搞砸（0）', () => {
        const run = createTeaRun();
        const events: string[] = [];
        for (const op of trace([7000, 2000])) {
            if (op.kind === 'move') events.push(stepTea(run, op.t, op.angle, op.near));
        }
        assert.isTrue(events.includes('timeout'));
        assert.equals(run.timedOut >= 1, true);
        assert.equals(teaGrade(run), 0);
    });

    suite.test('放開暫停：放開期間的時間不計入圈速', () => {
        const run = createTeaRun();
        // 先畫半圈（500 毫秒，角度約 1 弧度）
        for (let i = 0; i <= 10; i++) stepTea(run, i * STEP_MS, i * 0.1, true);
        assert.equals(run.lapActiveMs, 500);
        releaseTea(run);
        // 放開 10 秒後才接著畫：第一個取樣只當基準，不計時間
        stepTea(run, 10500, 1.1, true);
        assert.equals(run.lapActiveMs, 500);
        stepTea(run, 10550, 1.2, true);
        assert.equals(run.lapActiveMs, 550);
        assert.equals(run.laps, 0);
    });

    suite.test('不在軌道帶內（near 為 false）視同放開，不推進進度', () => {
        const run = createTeaRun();
        stepTea(run, 0, 0, true);
        stepTea(run, 50, 0.5, false);
        assert.equals(run.lastAngle, null);
        assert.equals(run.accRad, 0);
    });

    suite.test('單次取樣的角度跳動超過 π/2 視為跳點，不計進度；計時仍照走（有上限）', () => {
        const run = createTeaRun();
        stepTea(run, 0, 0, true);
        stepTea(run, 50, 2.0, true);
        assert.equals(run.accRad, 0);
        assert.equals(run.lapActiveMs, 50);
    });

    suite.test('單次計入的拖曳時間上限 250 毫秒（取樣間隔很長時不會灌水）', () => {
        const run = createTeaRun();
        stepTea(run, 0, 0, true);
        stepTea(run, 1000, 0.01, true);
        assert.equals(run.lapActiveMs, TEA_RULES.maxDtMs);
    });

    suite.test('沒有任何拖曳：時限到結束，grade 0；離開時間未到回傳 null', () => {
        assert.equals(runTeaOps([])?.grade, 0);
        assert.equals(runTeaOps([{ t: 3000, kind: 'leave' }]), null);
    });

    suite.test('中途離開回傳 null；遊戲結束後的離開不影響結算', () => {
        const ops = trace([2000, 2000, 2000]);
        ops.push({ t: 500, kind: 'leave' });
        assert.equals(runTeaOps(ops), null);
        const done = trace([2000, 2000, 2000]);
        done.push({ t: 25000, kind: 'leave' });
        assert.equals(runTeaOps(done)?.grade, 2);
    });

    suite.test('runTeaOps 走完三圈即結束，之後的取樣忽略', () => {
        const ops = trace([2000, 2000, 2000, 2000]);
        assert.equals(runTeaOps(ops)?.grade, 2);
    });

    return suite;
}

/**
 * AcademySessionTrainFx — 學府修業頁訓練結算動畫的狀態（PROG-2-12624）
 *
 * 涵蓋：開始（依序浮出、數字條從增加前逐步加到真實值）、失敗（不排加號、只留失敗狀態）、
 * 連點（新的一次作廢舊的一代，舊回呼不再生效）、取消（休息、換頁、離頁）、跑完（靜態加號列留著，飄字清掉）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    resolveTrainResult,
    SessionTrainFx,
    TRAIN_FX_RISE_MS,
    TRAIN_FX_RISE_PX,
    TRAIN_FX_STAGGER_MS,
    trainFxTotalMs,
} from '../assets/scripts/ui/coreux/AcademySessionTrainFx';

const TWO = [{ stat: 'str', amount: 3 }, { stat: 'int', amount: 2 }];

export function createAcademySessionTrainFxSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionTrainFx (修業結算動畫狀態 PROG-2-12624)');

    suite.test('總長：沒有增加為 0；n 個增加＝(n-1)×間隔＋單一飄完時間', () => {
        assert.equals(0, trainFxTotalMs(0));
        assert.equals(TRAIN_FX_RISE_MS, trainFxTotalMs(1));
        assert.equals(TRAIN_FX_STAGGER_MS + TRAIN_FX_RISE_MS, trainFxTotalMs(2));
    });

    suite.test('開始：只保留 amount > 0 的增量，動畫進行中', () => {
        const fx = new SessionTrainFx();
        fx.start([{ stat: 'str', amount: 3 }, { stat: 'lea', amount: 0 }, { stat: 'int', amount: 2 }], false);
        assert.isTrue(fx.running);
        assert.isFalse(fx.failed);
        assert.equals(2, fx.deltas.length);
        assert.equals('str', fx.deltas[0].stat);
        assert.equals('int', fx.deltas[1].stat);
    });

    suite.test('浮出：第一個在 t=0 原位且不透明，之後依序延後，淡完後為 null', () => {
        const fx = new SessionTrainFx();
        fx.start(TWO, false);
        fx.tick(0);
        const first = fx.chipState(0);
        assert.equals(0, first!.rise);
        assert.equals(1, first!.alpha);
        assert.equals(null, fx.chipState(1), '第二個還沒到時間');
        fx.tick(TRAIN_FX_STAGGER_MS);
        assert.isTrue(fx.chipState(1) !== null, '第二個在間隔後出現');
        fx.tick(TRAIN_FX_RISE_MS / 2);
        const mid = fx.chipState(0)!;
        assert.isTrue(mid.rise > 0 && mid.rise < TRAIN_FX_RISE_PX, '中途往上飄');
        assert.isTrue(mid.alpha > 0 && mid.alpha < 1, '中途淡出');
    });

    suite.test('數字條：動畫開始是增加前的值，跑完回到真實值', () => {
        const fx = new SessionTrainFx();
        fx.start([{ stat: 'str', amount: 3 }], false);
        fx.tick(0);
        assert.equals(50, fx.valueOf('str', 53), '增加前的數字');
        assert.equals(53, fx.valueOf('lea', 53), '沒有增量的維度不動');
        fx.tick(TRAIN_FX_RISE_MS);
        assert.isFalse(fx.running);
        assert.equals(53, fx.valueOf('str', 53), '跑完後是真實值');
    });

    suite.test('數字條是單調遞增（不會中途倒退）', () => {
        const fx = new SessionTrainFx();
        fx.start([{ stat: 'str', amount: 9 }], false);
        let prev = -Infinity;
        for (let t = 0; t <= TRAIN_FX_RISE_MS; t += 50) {
            fx.tick(t);
            const v = fx.valueOf('str', 109);
            assert.isTrue(v >= prev, `t=${t} 不應倒退`);
            prev = v;
        }
        assert.equals(109, prev);
    });

    suite.test('失敗：不排加號，只留失敗狀態；數字條維持真實值', () => {
        const fx = new SessionTrainFx();
        fx.start(TWO, true);
        assert.isTrue(fx.failed);
        assert.isFalse(fx.running);
        assert.equals(0, fx.deltas.length);
        assert.equals(null, fx.chipState(0));
        assert.equals(50, fx.valueOf('str', 50));
    });

    suite.test('全部為 0 且沒有失敗：不跑動畫、也不是失敗', () => {
        const fx = new SessionTrainFx();
        fx.start([{ stat: 'str', amount: 0 }], false);
        assert.isFalse(fx.running);
        assert.isFalse(fx.failed);
    });

    suite.test('連點：新的一次作廢舊的一代，舊回呼 isCurrent 為假，增量換成新的', () => {
        const fx = new SessionTrainFx();
        const g1 = fx.start(TWO, false);
        fx.tick(300);
        const g2 = fx.start([{ stat: 'cha', amount: 4 }], false);
        assert.isTrue(g2 > g1, '代數遞增');
        assert.isFalse(fx.isCurrent(g1), '舊回呼不再生效');
        assert.isTrue(fx.isCurrent(g2));
        assert.equals(1, fx.deltas.length);
        assert.equals('cha', fx.deltas[0].stat);
        fx.tick(0);
        assert.equals(0, fx.chipState(0)!.rise, '從頭開始，不沿用舊的時間');
    });

    suite.test('取消：休息、換頁、離頁都會清掉動畫與失敗狀態，舊回呼失效', () => {
        const fx = new SessionTrainFx();
        const g = fx.start(TWO, false);
        fx.tick(200);
        fx.cancel();
        assert.isFalse(fx.running);
        assert.isFalse(fx.isCurrent(g));
        assert.equals(0, fx.deltas.length);
        assert.equals(null, fx.chipState(0));
        assert.equals(53, fx.valueOf('str', 53));
        const failed = new SessionTrainFx();
        failed.start([], true);
        failed.cancel();
        assert.isFalse(failed.failed, '取消後失敗字也要收掉');
    });

    suite.test('取消後的 tick 不會復活動畫', () => {
        const fx = new SessionTrainFx();
        fx.start(TWO, false);
        fx.cancel();
        fx.tick(10);
        assert.isFalse(fx.running);
        assert.equals(null, fx.chipState(0));
    });

    suite.test('跑完：running 變 false，回呼不再有效；之後 tick 無作用', () => {
        const fx = new SessionTrainFx();
        const g = fx.start(TWO, false);
        fx.tick(fx.totalMs + 999);
        assert.isFalse(fx.running);
        assert.isFalse(fx.isCurrent(g));
        assert.equals(2, fx.deltas.length, '靜態加號列所需的增量仍在');
        assert.equals(null, fx.chipState(1));
    });

    suite.test('判語（滿值成功）：新回合、增量為 0、未失敗 → capped，不是 failed', () => {
        const r = resolveTrainResult({ turn: 4, failed: false }, { turn: 5, failed: false }, 0);
        assert.isTrue(r.current);
        assert.isFalse(r.failed);
        assert.equals('capped', r.verdict ?? 'none');
    });

    suite.test('判語（失敗）：新回合失敗 → failed，動畫不排加號', () => {
        const r = resolveTrainResult({ turn: 4, failed: false }, { turn: 5, failed: true }, 0);
        assert.isTrue(r.current);
        assert.isTrue(r.failed);
        assert.equals('failed', r.verdict ?? 'none');
    });

    suite.test('判語（失敗後休息）：休息後沒有新回合，上一次的失敗結果不再採用', () => {
        const stale = { turn: 5, failed: true };
        const r = resolveTrainResult(stale, stale, 0);
        assert.isFalse(r.current);
        assert.isFalse(r.failed);
        assert.equals('none', r.verdict ?? 'none');
    });

    suite.test('判語（沒有結果）：引擎沒有回傳本次結果 → 不顯示判語', () => {
        const r = resolveTrainResult(null, null, 2);
        assert.isFalse(r.current);
        assert.equals('none', r.verdict ?? 'none');
    });

    return suite;
}

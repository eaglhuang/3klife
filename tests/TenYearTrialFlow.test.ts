/**
 * TenYearTrialFlow.test.ts — 十歲歷練的流程與獎勵帳本（規格 §4.4、§7）
 *
 * 涵蓋：?trialPath=1 才開（預設關）、完整跑完只送一次獎勵、連按兩次不重複送、
 * 中途關閉不送獎勵且不能續跑、同一孩子一趟、獎勵不超過引擎上限。
 */
import { TestSuite, assert } from './TestRunner';
import { loadTrialConfig, deriveTrialSeed, TenYearTrialConfig, TrialRouteId } from '../assets/scripts/core/systems/TenYearTrialConfig';
import {
    isTenYearTrialPreviewOn, isTrialAge, TrialRewardLedger, TenYearTrialRun, TrialRewardSummary,
} from '../assets/scripts/core/systems/TenYearTrialFlow';
import rawConfig from '../assets/resources/data/ten-year-trial.json';

function loadConfig(): TenYearTrialConfig {
    const r = loadTrialConfig(rawConfig);
    if (!r.ok) throw new Error('ten-year-trial.json 驗證失敗: ' + r.errors.join('; '));
    return r.config;
}

const CHILD = { str: 60, int: 40, lea: 50, cha: 30, pol: 20 };

function seedFor(childId: string): string {
    return deriveTrialSeed('world-seed-test', 'clan-uuid-test', childId, 1);
}

/** 固定策略玩到底：岔路走穩路、事件選穩、終點選第 1 項；最多 600 步保險 */
function playOut(run: TenYearTrialRun): void {
    let guard = 0;
    while (!run.isFinished && !run.isClosed && guard < 600) {
        guard += 1;
        const st = run.state;
        if (!st) return;
        if (st.phase === 'roll') run.roll();
        else if (st.phase === 'fork') run.chooseFork('safe');
        else if (st.phase === 'event') run.chooseEvent('steady');
        else if (st.phase === 'ending') run.chooseEnding(0);
        else return;
    }
}

function newRun(ledger: TrialRewardLedger, cfg: TenYearTrialConfig, childId: string, path: TrialRouteId, grants: TrialRewardSummary[]): TenYearTrialRun {
    const run = new TenYearTrialRun(ledger, cfg, childId, (s) => { grants.push(s); });
    const r = run.start({ path, seedHex: seedFor(childId), childStats: CHILD });
    if (!r.ok) throw new Error('start failed: ' + r.reason);
    return run;
}

export function createTenYearTrialFlowSuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialFlow');

    suite.test('預設關閉：沒有 ?trialPath=1 就不開；只有 1 才開', () => {
        assert.isFalse(isTenYearTrialPreviewOn(''), 'empty search must be off');
        assert.isFalse(isTenYearTrialPreviewOn(null), 'null search must be off');
        assert.isFalse(isTenYearTrialPreviewOn('?trialPath=0'), '0 must be off');
        assert.isFalse(isTenYearTrialPreviewOn('?rosterChips=1'), 'other flags must not turn it on');
        assert.isTrue(isTenYearTrialPreviewOn('?trialPath=1'), '1 must be on');
        assert.isTrue(isTrialAge(10), 'age 10 triggers');
        assert.isFalse(isTrialAge(9), 'age 9 does not trigger');
        assert.isFalse(isTrialAge(11), 'age 11 does not trigger');
    });

    suite.test('完整跑完只送出一次獎勵，獎勵數值不超過引擎上限', () => {
        const cfg = loadConfig();
        const ledger = new TrialRewardLedger();
        const grants: TrialRewardSummary[] = [];
        const run = newRun(ledger, cfg, 'child-full', 'martial', grants);
        playOut(run);
        assert.isTrue(run.isFinished, 'run should finish');
        assert.equals(1, grants.length, 'reward callback must fire exactly once');
        assert.equals(1, ledger.grants.length, 'ledger must record exactly one grant');
        const g = grants[0];
        for (const k of Object.keys(g.attr)) {
            assert.inRange((g.attr as Record<string, number>)[k], 0, 100, 'attr cap 100');
        }
        for (const k of Object.keys(g.specialties)) {
            assert.inRange(g.specialties[k], 0, cfg.specialty.cap, 'specialty cap');
        }
        assert.isTrue(g.grade !== '', 'grade must be set');
    });

    suite.test('連按兩次結算不會重複送獎勵，也不能再走', () => {
        const cfg = loadConfig();
        const ledger = new TrialRewardLedger();
        const grants: TrialRewardSummary[] = [];
        const run = newRun(ledger, cfg, 'child-double', 'civil', grants);
        playOut(run);
        assert.isTrue(run.isFinished, 'run should finish');
        const again = run.chooseEnding(0);
        assert.isFalse(again.ok, 'second ending tap must be rejected');
        const roll = run.roll();
        assert.isFalse(roll.ok, 'no rolls after finish');
        assert.equals(1, grants.length, 'double tap must not double-grant');
        assert.equals(1, ledger.grants.length, 'ledger still one grant');
    });

    suite.test('中途關閉：不送獎勵，之後不能續跑，同一孩子本場不能重來', () => {
        const cfg = loadConfig();
        const ledger = new TrialRewardLedger();
        const grants: TrialRewardSummary[] = [];
        const run = newRun(ledger, cfg, 'child-close', 'leader', grants);
        run.roll();
        run.close();
        assert.isTrue(run.isClosed, 'closed');
        assert.equals(null, run.state, 'state released on close');
        assert.isFalse(run.roll().ok, 'no roll after close');
        assert.isFalse(run.chooseEnding(0).ok, 'no ending after close');
        assert.equals(0, grants.length, 'closing mid-run grants nothing');
        assert.equals(0, ledger.grants.length, 'ledger has no grant');
        const retry = new TenYearTrialRun(ledger, cfg, 'child-close', () => { grants.push({} as TrialRewardSummary); });
        const r = retry.start({ path: 'mentor', seedHex: seedFor('child-close'), childStats: CHILD });
        assert.isFalse(r.ok, 'same child cannot start again this session');
        assert.equals(0, grants.length, 'retry grants nothing');
    });

    suite.test('同一孩子一趟；不同孩子各一趟互不影響', () => {
        const cfg = loadConfig();
        const ledger = new TrialRewardLedger();
        assert.isTrue(ledger.claim('a'), 'first claim');
        assert.isFalse(ledger.claim('a'), 'second claim rejected');
        assert.isTrue(ledger.claim('b'), 'other child claim ok');
        assert.isTrue(ledger.isClaimed('a'), 'a claimed');
        const grants: TrialRewardSummary[] = [];
        for (let i = 0; i < 20; i++) {
            const run = new TenYearTrialRun(ledger, cfg, 'loop-' + i, () => { grants.push({} as TrialRewardSummary); });
            const r = run.start({ path: 'civil', seedHex: seedFor('loop-' + i), childStats: CHILD });
            assert.isTrue(r.ok, 'fresh child can start');
            run.close();
        }
        assert.equals(0, grants.length, 'open and close 20 times grants nothing');
    });

    suite.test('無效的起始輸入（壞種子）不佔用名額', () => {
        const cfg = loadConfig();
        const ledger = new TrialRewardLedger();
        const run = new TenYearTrialRun(ledger, cfg, 'child-bad', () => undefined);
        const r = run.start({ path: 'martial', seedHex: 'not-hex', childStats: CHILD });
        assert.isFalse(r.ok, 'bad seed must fail');
        assert.isFalse(ledger.isClaimed('child-bad'), 'bad start must not use up the child\'s trial');
    });

    return suite;
}

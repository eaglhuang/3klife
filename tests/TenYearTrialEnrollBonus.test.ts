/**
 * TenYearTrialEnrollBonus.test.ts — 十歲歷練 → 學府入學起始加成（規格 §8.2）
 *
 * 涵蓋：換算（×0.3、平分兩條主五維、每項上限 +20、評級加成不計上限）、
 * 帳本 peek／consume 只兌現一次、?trialPath=1 關閉時不接線、
 * 以真實歷練跑到結算後的獎勵換算。
 */
import { TestSuite, assert } from './TestRunner';
import { loadTrialConfig, deriveTrialSeed, TenYearTrialConfig, TrialRouteId } from '../assets/scripts/core/systems/TenYearTrialConfig';
import { TenYearTrialRun, TrialRewardLedger, TrialRewardSummary } from '../assets/scripts/core/systems/TenYearTrialFlow';
import {
    applyTrialEnrollBonus, computeTrialEnrollBonus, makeTrialEnrollHooks, TrialEnrollBonusData,
} from '../assets/scripts/core/systems/TenYearTrialEnrollBonus';
import rawConfig from '../assets/resources/data/ten-year-trial.json';
import rawEnroll from '../assets/resources/data/ten-year-trial-enroll.json';

function loadConfig(): TenYearTrialConfig {
    const r = loadTrialConfig(rawConfig);
    if (!r.ok) throw new Error('ten-year-trial.json 驗證失敗: ' + r.errors.join('; '));
    return r.config;
}

const DATA = rawEnroll as unknown as TrialEnrollBonusData;
const CHILD = { str: 60, int: 40, lea: 50, cha: 30, pol: 20 };

function summary(path: TrialRouteId, points: number, grade: string, childId = 'c1'): TrialRewardSummary {
    const attr: Record<TrialRouteId, number> = { martial: 0, leader: 0, civil: 0, mentor: 0 };
    attr[path] = points;
    return {
        childId, path, grade, routeTitle: false, attr,
        specialties: {}, treasures: [], flags: [],
        childStats: { ...CHILD },
    };
}

export function createTenYearTrialEnrollBonusSuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialEnrollBonus（十歲歷練 → 入學起始加成）');
    const cfg = loadConfig();

    suite.test('換算：武將路 ×0.3 平分武力、統率；評級加成另加在兩條主五維', () => {
        // 100 × 0.3 = 30，平分兩條 = 每條 15；評級絕 +3 → 每條 18
        const b = computeTrialEnrollBonus(cfg, summary('martial', 100, 'S'), DATA);
        assert.equals(b.stats.str, 18);
        assert.equals(b.stats.lea, 18);
        assert.equals(b.stats.int, 0);
        assert.equals(b.stats.pol, 0);
        assert.equals(b.stats.cha, 0);
        assert.equals(b.total, 36);
        assert.equals(b.route, 'martial');
    });

    suite.test('換算：文官路落在智力、政治；領袖路落在魅力、統率', () => {
        const civil = computeTrialEnrollBonus(cfg, summary('civil', 100, 'C'), DATA);
        assert.equals(civil.stats.int, 15);
        assert.equals(civil.stats.pol, 15);
        assert.equals(civil.stats.str, 0);
        const leader = computeTrialEnrollBonus(cfg, summary('leader', 100, 'B'), DATA);
        assert.equals(leader.stats.cha, 16);
        assert.equals(leader.stats.lea, 16);
    });

    suite.test('上限：職業屬性換算每項最多 +20，評級加成不計入上限', () => {
        // 200 × 0.3 = 60，平分 = 30，被夾成 20；絕 +3 後 23
        const b = computeTrialEnrollBonus(cfg, summary('martial', 200, 'S'), DATA);
        assert.equals(b.stats.str, 23);
        assert.equals(b.stats.lea, 23);
        assert.equals(DATA.perStatCap, 20);
    });

    suite.test('取整：小數一律無條件捨去（provisional）', () => {
        // 33 × 0.15 = 4.95 → 4
        const b = computeTrialEnrollBonus(cfg, summary('mentor', 33, 'C'), DATA);
        assert.equals(b.stats.int, 4);
        assert.equals(b.stats.cha, 4);
    });

    suite.test('零分與凡級：沒有加成', () => {
        const zero = computeTrialEnrollBonus(cfg, summary('martial', 0, ''), DATA);
        assert.equals(zero.total, 0);
        const plain = computeTrialEnrollBonus(cfg, summary('martial', 5, 'C'), DATA);
        assert.equals(plain.stats.str, 0);
    });

    suite.test('套用：加在起始五維上，單項不超過 500', () => {
        const base = { str: 495, int: 10, lea: 10, cha: 10, pol: 10 };
        const b = computeTrialEnrollBonus(cfg, summary('martial', 200, 'S'), DATA);
        const out = applyTrialEnrollBonus(base, b);
        assert.equals(out.str, 500);
        assert.equals(out.lea, 33);
        assert.equals(out.int, 10);
    });

    suite.test('換算數據檔標記 provisional，且只有規格給的數值照規格', () => {
        assert.isTrue(DATA.provisional);
        assert.equals(DATA.careerToStat.numerator / DATA.careerToStat.denominator, 0.3);
        assert.equals(DATA.perStatCap, 20);
        assert.equals(DATA.gradeBonus.S, 3);
        assert.equals(DATA.gradeBonus.A, 2);
        assert.equals(DATA.gradeBonus.B, 1);
        assert.equals(DATA.gradeBonus.C, 0);
        assert.equals(DATA.statCap, 500);
        assert.equals(DATA.totalCap, 2000);
    });

    suite.test('帳本：沒有獎勵時 peek 為空；送出後可 peek；consume 只成功一次', () => {
        const ledger = new TrialRewardLedger();
        assert.isTrue(ledger.peekEnrollBonus('c1') === null);
        assert.isFalse(ledger.consumeEnrollBonus('c1'), '沒有獎勵不能消耗');
        assert.isTrue(ledger.grant(summary('martial', 50, 'A', 'c1')));
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null);
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null, 'peek 不改狀態');
        assert.isTrue(ledger.consumeEnrollBonus('c1'));
        assert.isFalse(ledger.consumeEnrollBonus('c1'), '第二次消耗失敗');
        assert.isTrue(ledger.peekEnrollBonus('c1') === null, '消耗後 peek 為空');
        assert.equals(ledger.grants.length, 1, '結算紀錄本身不被刪');
    });

    suite.test('開關：沒開 ?trialPath=1 時不接線（回傳 undefined）；開了才回傳掛鉤', () => {
        const ledger = new TrialRewardLedger();
        ledger.grant(summary('martial', 100, 'S', 'c1'));
        const opts = { ledger, config: cfg, data: DATA };
        assert.isTrue(makeTrialEnrollHooks({ ...opts, search: '' }) === undefined);
        assert.isTrue(makeTrialEnrollHooks({ ...opts, search: '?trialPath=0' }) === undefined);
        assert.isTrue(makeTrialEnrollHooks({ ...opts, search: null }) === undefined);
        const hooks = makeTrialEnrollHooks({ ...opts, search: '?trialPath=1' });
        assert.isTrue(hooks !== undefined);
        assert.equals(hooks!.bonusFor('c1')!.total, 36);
        assert.isTrue(hooks!.bonusFor('c2') === null);
        hooks!.consume('c1');
        assert.isTrue(hooks!.bonusFor('c1') === null, '消耗後不再給');
    });

    suite.test('端到端（資料層）：真實歷練跑到結算 → 帳本 → 入學加成數字', () => {
        const seed = deriveTrialSeed('world-seed-test', 'clan-uuid-test', 'child-e2e', 1);
        const ledger = new TrialRewardLedger();
        const grants: TrialRewardSummary[] = [];
        const run = new TenYearTrialRun(ledger, cfg, 'child-e2e', (s) => { grants.push(s); });
        const started = run.start({ path: 'martial', seedHex: seed, childStats: CHILD });
        assert.isTrue(started.ok, started.ok ? '' : started.reason);
        let guard = 0;
        while (!run.isFinished && guard < 600) {
            guard += 1;
            const st = run.state;
            if (!st) break;
            if (st.phase === 'roll') run.roll();
            else if (st.phase === 'fork') run.chooseFork('safe');
            else if (st.phase === 'event') run.chooseEvent('steady');
            else if (st.phase === 'ending') run.chooseEnding(0);
            else break;
        }
        assert.isTrue(run.isFinished, '歷練應跑完');
        assert.equals(grants.length, 1);
        const hooks = makeTrialEnrollHooks({ search: '?trialPath=1', ledger, config: cfg, data: DATA });
        const bonus = hooks!.bonusFor('child-e2e');
        assert.isTrue(bonus !== null, '跑完的歷練應有入學加成');
        assert.equals(bonus!.route, 'martial');
        assert.equals(bonus!.stats.str, bonus!.stats.lea, '武將路兩條主五維等量');
        assert.isTrue(bonus!.total >= 0);
    });

    return suite;
}

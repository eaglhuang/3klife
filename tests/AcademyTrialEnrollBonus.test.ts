/**
 * AcademyTrialEnrollBonus.test.ts — 十歲歷練的起始加成接進學府入學流程（AcademyFlowController.enroll）
 *
 * 用真實的 AcademyFlowController（AcademyFlowBugRig 接線）；假的是：記錄存檔 port、API（rig.api）、
 * 畫面宿主、Toast、教官卡與扣令。歷練本體是真的 TenYearTrialRun 跑到結算。
 *
 * 涵蓋規格要求的情境：只兌現一次、重複點擊、入學失敗後重試（不消耗）、存檔失敗（不消耗）、
 * 取消後再入學（不消耗）、重新入學（已入學不能再入學）、關閉開關時與原來完全相同。
 * 延後入學與旁聽在程式中沒有對應流程，見回報，不在此測。
 */
import { TestSuite, assert } from './TestRunner';
import { academyFlowBugRig, type AcademyFlowBugRig } from './AcademyFlowBugRig';
import { loadTrialConfig, deriveTrialSeed, TenYearTrialConfig } from '../assets/scripts/core/systems/TenYearTrialConfig';
import { TenYearTrialRun, TrialRewardLedger, TrialRewardSummary } from '../assets/scripts/core/systems/TenYearTrialFlow';
import { makeTrialEnrollHooks, type TrialEnrollBonusData, type TrialEnrollHooks } from '../assets/scripts/core/systems/TenYearTrialEnrollBonus';
import rawConfig from '../assets/resources/data/ten-year-trial.json';
import rawEnroll from '../assets/resources/data/ten-year-trial-enroll.json';

const CHILD_STATS = { str: 60, int: 40, lea: 50, cha: 30, pol: 20 };
const DATA = rawEnroll as unknown as TrialEnrollBonusData;

function loadConfig(): TenYearTrialConfig {
    const r = loadTrialConfig(rawConfig);
    if (!r.ok) throw new Error('ten-year-trial.json 驗證失敗: ' + r.errors.join('; '));
    return r.config;
}

interface SnapHost { _snapshot(): { stats: Record<string, number> } | null; _deps: { api: { saveRecord: (r: unknown) => Promise<void>; acceptTask: (c: string, k: string) => Promise<string> } } }

function statsOf(h: AcademyFlowBugRig): Record<string, number> {
    const snap = (h.ctrl as unknown as SnapHost)._snapshot();
    assert.isTrue(snap !== null, '入學後應有修業快照');
    return { ...snap!.stats };
}

/** 直接用固定策略把一趟歷練跑到結算，獎勵進 ledger（與畫面同一條 TenYearTrialRun 路徑） */
function runTrialToEnd(ledger: TrialRewardLedger, cfg: TenYearTrialConfig, childId: string): TrialRewardSummary[] {
    const grants: TrialRewardSummary[] = [];
    const run = new TenYearTrialRun(ledger, cfg, childId, (s) => { grants.push(s); });
    const seed = deriveTrialSeed('world-seed-test', 'clan-uuid-test', childId, 1);
    const started = run.start({ path: 'martial', seedHex: seed, childStats: CHILD_STATS });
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
    assert.isTrue(run.isFinished, '歷練應跑到結算');
    return grants;
}

/** 計數版掛鉤：包住真正的 hooks，記下 consume 次數 */
function countingHooks(ledger: TrialRewardLedger, cfg: TenYearTrialConfig): TrialEnrollHooks & { consumes: number } {
    const real = makeTrialEnrollHooks({ search: '?trialPath=1', ledger, config: cfg, data: DATA });
    assert.isTrue(real !== undefined);
    const out = {
        consumes: 0,
        bonusFor: (id: string) => real!.bonusFor(id),
        consume: (id: string) => { out.consumes += 1; real!.consume(id); },
    };
    return out;
}

export function createAcademyTrialEnrollBonusSuite(): TestSuite {
    const suite = new TestSuite('AcademyTrialEnrollBonus（十歲歷練 → 學府入學起始加成）');
    const cfg = loadConfig();

    suite.test('端到端：十歲歷練跑完 → 入學 → 起始五維比沒歷練時多出加成，且提示「因為歷練，少主起始 +X」', async () => {
        const baseline = await academyFlowBugRig();
        assert.isTrue(await baseline.ctrl.enroll(), '沒歷練的基準入學應成功');
        const plain = statsOf(baseline);

        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const expected = makeTrialEnrollHooks({ search: '?trialPath=1', ledger, config: cfg, data: DATA })!.bonusFor('c1')!;
        assert.isTrue(expected.total > 0, '前提：武將路歷練應有加成');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        assert.isTrue(await h.ctrl.enroll(), '有歷練的入學應成功');
        const boosted = statsOf(h);
        assert.equals(boosted.str - plain.str, expected.stats.str, '武力應多出換算值');
        assert.equals(boosted.lea - plain.lea, expected.stats.lea, '統率應多出換算值');
        assert.equals(boosted.int, plain.int);
        assert.equals(boosted.pol, plain.pol);
        assert.equals(boosted.cha, plain.cha);
        assert.isTrue(h.toasts.some((m) => m.indexOf(`因為歷練，少主起始 +${expected.total}`) >= 0), h.toasts.join(' | '));
    });

    suite.test('只兌現一次：入學成功後消耗；重新入學（已在修業中）被擋，加成不再給', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        assert.isTrue(await h.ctrl.enroll());
        assert.equals(hooks.consumes, 1);
        assert.isTrue(ledger.peekEnrollBonus('c1') === null, '入學後不再可兌現');
        assert.isFalse(await h.ctrl.enroll(), '已在修業中不能再入學（重新入學）');
        assert.equals(hooks.consumes, 1, '重新入學不再消耗');
    });

    suite.test('重複點擊／連點兩次：只有一次入學成功，只消耗一次', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        const results = await Promise.all([h.ctrl.enroll(), h.ctrl.enroll()]);
        assert.equals(results.filter((r) => r).length, 1, '兩次點擊只能成功一次');
        assert.equals(hooks.consumes, 1);
    });

    suite.test('入學失敗（人被占用）後重試：失敗不消耗，重試成功才兌現', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        const api = (h.ctrl as unknown as SnapHost)._deps.api;
        const realAccept = api.acceptTask;
        api.acceptTask = async () => { throw new Error('E330 x 已被 dispatch（j1）占用，不能指派 academy'); };
        const tokensBefore = h.toasts.length;
        assert.isFalse(await h.ctrl.enroll());
        assert.equals(hooks.consumes, 0, '失敗不消耗');
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null, '失敗後獎勵仍在');
        api.acceptTask = realAccept;
        assert.isTrue(await h.ctrl.enroll(), '重試應成功');
        assert.equals(hooks.consumes, 1);
        assert.isTrue(h.toasts.length > tokensBefore);
    });

    suite.test('存檔失敗後重試：落盤沒成功就不消耗，重試成功才兌現', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        const api = (h.ctrl as unknown as SnapHost)._deps.api;
        const realSave = api.saveRecord;
        api.saveRecord = async () => { throw new Error('save down'); };
        assert.isFalse(await h.ctrl.enroll());
        assert.equals(hooks.consumes, 0, '存檔失敗不消耗');
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null);
        api.saveRecord = realSave;
        assert.isTrue(await h.ctrl.enroll());
        assert.equals(hooks.consumes, 1);
    });

    suite.test('取消（關閉入學頁）不會消耗；之後再入學才兌現', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        h.ctrl.closeAll();
        assert.equals(hooks.consumes, 0, '取消不消耗');
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null, '取消後獎勵仍可用');
        await h.ctrl.openEnroll();
        assert.isTrue(await h.ctrl.enroll());
        assert.equals(hooks.consumes, 1);
    });

    suite.test('延後入學與旁聽：程式沒有對應流程，沒有額外消耗點（以 enroll 次數驗證）', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const hooks = countingHooks(ledger, cfg);
        const h = await academyFlowBugRig({ trialEnroll: hooks });
        // 只有 enroll() 會呼叫 consume；開頁、關頁、重開都不應消耗
        await h.ctrl.openEnroll();
        h.ctrl.closeAll();
        await h.ctrl.openEnroll();
        assert.equals(hooks.consumes, 0);
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null);
    });

    suite.test('開關關閉（沒有 ?trialPath=1）：完全不接線，入學快照與沒有歷練時相同', async () => {
        const ledger = new TrialRewardLedger();
        runTrialToEnd(ledger, cfg, 'c1');
        const off = makeTrialEnrollHooks({ search: '', ledger, config: cfg, data: DATA });
        assert.isTrue(off === undefined, '關閉時沒有掛鉤');
        const a = await academyFlowBugRig();
        const b = await academyFlowBugRig({ trialEnroll: off });
        assert.isTrue(await a.ctrl.enroll());
        assert.isTrue(await b.ctrl.enroll());
        assert.equals(JSON.stringify(statsOf(a)), JSON.stringify(statsOf(b)), '關閉時兩邊起始五維完全相同');
        assert.equals(ledger.grants.length, 1, '關閉時帳本仍只是記錄，沒有被消耗');
        assert.isTrue(ledger.peekEnrollBonus('c1') !== null);
        assert.isFalse(b.toasts.some((m) => m.indexOf('因為歷練') >= 0), '關閉時不出提示');
    });

    return suite;
}

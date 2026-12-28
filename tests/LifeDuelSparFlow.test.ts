/**
 * LifeDuelSparFlow.test.ts — 玩家切磋流程：選模式→選己方→結算→演出→結果（假 view，PROG-2-10231 qduel）
 */
import { TestSuite, assert } from './TestRunner';
import { resetSparSettlements, type SparSettleOutcome } from '../assets/scripts/core/life/duel/DuelSpar';
import { qDuelEnabled, SparFlowRunner, runSparFlow, sparCandidateOf, sparPickPage, type SparFlowDeps, type SparFlowView, type SparPair } from '../assets/scripts/core/life/duel/DuelSparFlow';
import type { DuelMode } from '../assets/scripts/shared/presentation/duel/DuelTypes';

function quotaCounter() {
    const q = {
        used: 0,
        consume(): 'free' {
            q.used += 1;
            return 'free';
        },
    };
    return q;
}

interface FakeLog { modes: number; picks: number; plays: number; texts: string[]; pairs: SparPair[] }

function newLog(): FakeLog {
    return { modes: 0, picks: 0, plays: 0, texts: [], pairs: [] };
}

function fakeView(log: FakeLog, mode: DuelMode | null, ownId: string | null): SparFlowView {
    return {
        pickMode: async () => { log.modes += 1; return mode; },
        pickOwn: async () => { log.picks += 1; return ownId; },
        playStage: (_o: SparSettleOutcome, pair: SparPair, done: () => void) => { log.plays += 1; log.pairs.push(pair); done(); },
        showText: async (text: string) => { log.texts.push(text); },
    };
}

function deps(view: SparFlowView, runner: SparFlowRunner, quota = quotaCounter(), affinity = 100): SparFlowDeps {
    return {
        view,
        runner,
        own: [
            { name: '關羽', general: { id: 'guanyu', force: 97, intellect: 75 } },
            { name: '張飛', general: { id: 'zhangfei', force: 98, intellect: 30 } },
        ],
        opp: { name: '呂布', general: { id: 'lvbu', force: 99, intellect: 20 } },
        quota,
        quarter: 3,
        atArena: false,
        affinityOf: () => affinity,
        seedFor: () => 4242,
        t: (key: string, ...args: string[]) => (args.length ? `${key}:${args.join(',')}` : key),
    };
}

export function createLifeDuelSparFlowSuite(): TestSuite {
    const suite = new TestSuite('LifeDuelSparFlow 玩家切磋流程 (PROG-2-10231)');

    suite.test('全流程：選模式→選己方→結算→播一次演出（帶雙方 id）→顯示一次結果', async () => {
        resetSparSettlements();
        const log = newLog();
        const q = quotaCounter();
        const out = await runSparFlow(deps(fakeView(log, 'serious', 'guanyu'), new SparFlowRunner(), q));
        assert.isTrue(out !== null && out.started, '應開打');
        assert.equals(1, log.modes);
        assert.equals(1, log.picks);
        assert.equals(1, log.plays);
        assert.equals('guanyu', log.pairs[0].ownId);
        assert.equals('lvbu', log.pairs[0].oppId);
        assert.equals(1, q.used, '只扣一次互動');
        assert.equals(1, log.texts.length, '結果只顯示一次');
        assert.isTrue(log.texts[0].includes('life.qduel.result'), '應顯示勝負結果');
    });

    suite.test('連按不重複：流程進行中再呼叫回 null', async () => {
        resetSparSettlements();
        const log = newLog();
        const runner = new SparFlowRunner();
        let release: (m: DuelMode | null) => void = () => undefined;
        const view: SparFlowView = {
            ...fakeView(log, 'serious', 'guanyu'),
            pickMode: () => { log.modes += 1; return new Promise((r) => { release = r; }); },
        };
        const first = runSparFlow(deps(view, runner));
        const second = await runSparFlow(deps(view, runner));
        assert.equals(null, second);
        release('friendly');
        await first;
        assert.equals(1, log.modes, '第二次不應再開模式彈窗');
        assert.isFalse(runner.running, '結束後應可再開');
    });

    suite.test('畫面離開（reset）時：待決的流程以 null 結束、不扣次數、不演出，之後可重開', async () => {
        resetSparSettlements();
        const log = newLog();
        const runner = new SparFlowRunner();
        const q = quotaCounter();
        let release: (m: DuelMode | null) => void = () => undefined;
        const view: SparFlowView = {
            ...fakeView(log, 'serious', 'guanyu'),
            pickMode: () => new Promise((r) => { release = r; }),
        };
        const pending = runSparFlow(deps(view, runner, q));
        runner.reset();
        release(null); // 畫面銷毀時會放掉待決的彈窗
        const out = await pending;
        assert.equals(null, out);
        assert.equals(0, q.used);
        assert.equals(0, log.plays);
        const again = await runSparFlow(deps(fakeView(newLog(), 'serious', 'guanyu'), runner, quotaCounter()));
        assert.isTrue(again !== null, 'reset 後應可重開');
    });

    suite.test('取消模式：不扣次數、不演出', async () => {
        resetSparSettlements();
        const log = newLog();
        const q = quotaCounter();
        const out = await runSparFlow(deps(fakeView(log, null, 'guanyu'), new SparFlowRunner(), q));
        assert.equals(null, out);
        assert.equals(0, q.used);
        assert.equals(0, log.plays);
    });

    suite.test('對方拒絕：顯示拒絕文字、不演出、不扣次數', async () => {
        resetSparSettlements();
        const log = newLog();
        const q = quotaCounter();
        const out = await runSparFlow(deps(fakeView(log, 'serious', 'guanyu'), new SparFlowRunner(), q, 0));
        assert.equals('declined', out?.reason ?? '');
        assert.equals(0, log.plays);
        assert.equals(0, q.used);
        assert.equals('life.qduel.block.declined', log.texts[0]);
    });

    suite.test('名冊武將對應切磋候選：武力＝str、智力＝int、缺值給 50', () => {
        const c = sparCandidateOf({ id: 'g1', name: '甲', str: 80, int: 60, age: 30 }, () => 'adult');
        assert.equals(80, c.general.force);
        assert.equals(60, c.general.intellect);
        const d = sparCandidateOf({ id: 'g2', name: '乙' }, () => 'adult');
        assert.equals(50, d.general.force);
        assert.equals(50, d.general.intellect);
    });

    suite.test('?qduel=1 要同時是預覽才開；預設關', () => {
        assert.isFalse(qDuelEnabled(false, '?qduel=1'), '非預覽不開');
        assert.isFalse(qDuelEnabled(true, ''), '沒有旗標不開');
        assert.isFalse(qDuelEnabled(true, '?qduel=0'), 'qduel=0 不開');
        assert.isTrue(qDuelEnabled(true, '?x=1&qduel=1'), '預覽＋旗標才開');
    });

    suite.test('選將分頁：第 9 位起翻頁選得到；頁數夾在有效範圍', () => {
        const p0 = sparPickPage(10, 0, 8);
        assert.equals(2, p0.pages);
        assert.equals(0, p0.from);
        assert.equals(8, p0.to);
        const p1 = sparPickPage(10, 1, 8);
        assert.equals(8, p1.from);
        assert.equals(10, p1.to);
        assert.equals(1, sparPickPage(10, 9, 8).page);
        assert.equals(1, sparPickPage(0, 0, 8).pages);
    });

    return suite;
}

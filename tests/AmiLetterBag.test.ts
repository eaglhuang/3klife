// 阿米名帖：略過或逐封點開，抽到的結果與順序完全相同；先入帳再演；開關預設關
import { TestSuite, assert } from './TestRunner';
import { AmiLetterBagModel, runAmiBag, type AmiBagEnd } from '../assets/scripts/ui/core/AmiLetterBagModel';
import { amiBagLaterFor, amiBagModeFor } from '../assets/scripts/ui/core/AmiLetterBagGate';

const RESULTS = Array.from({ length: 10 }, (_, i) => Object.freeze({ id: `g${i % 7}`, name: `示意${i}`, rarity: 'R' }));
Object.freeze(RESULTS);

/** 跑一次演出，回傳發生過的事與結果頁拿到的名單 */
async function play(end: AmiBagEnd, act: (model: AmiLetterBagModel) => void, broken = false): Promise<string[]> {
    const log: string[] = [];
    await runAmiBag({
        settle: () => log.push('settle'),
        show: async () => {
            log.push('show');
            if (broken) throw new Error('x');
            act(new AmiLetterBagModel(RESULTS));
            return end;
        },
        present: async () => { log.push(`present:${RESULTS.map((r) => r.id).join(',')}`); },
        later: () => log.push('later'),
    });
    return log;
}

export function createAmiLetterBagSuite(): TestSuite {
    const suite = new TestSuite('AmiLetterBag');

    suite.test('略過、逐封點開、倒著點開：結果頁拿到的名單與順序一樣', async () => {
        const skip = await play('results', () => undefined);
        const each = await play('results', (m) => m.letters.forEach((_, i) => m.open(i)));
        const back = await play('results', (m) => m.letters.map((_, i) => 9 - i).forEach((i) => m.open(i)));
        assert.equals(skip.join('|'), each.join('|'));
        assert.equals(skip.join('|'), back.join('|'));
        assert.equals('present:g0,g1,g2,g3,g4,g5,g6,g0,g1,g2', skip[2]);
    });

    suite.test('先入帳再演；演出壞掉或中途停住都不影響入帳', async () => {
        const log = await play('results', () => undefined, true);
        assert.equals('settle,show', log.slice(0, 2).join());
        assert.isTrue(log[2].startsWith('present:'));
        let settled = false;
        void runAmiBag({ settle: () => { settled = true; }, show: () => new Promise<AmiBagEnd>(() => undefined), present: async () => undefined, later: () => undefined });
        assert.isTrue(settled);
    });

    suite.test('先放著不開結果頁', async () => {
        assert.equals('settle,show,later', (await play('later', () => undefined)).join());
    });

    suite.test('逐封打開：重複點與越界不算', () => {
        const m = new AmiLetterBagModel(RESULTS);
        assert.isTrue(m.open(0));
        assert.isFalse(m.open(0));
        assert.isFalse(m.open(10));
        assert.equals(1, m.openCount);
        assert.isFalse(m.done);
    });

    suite.test('預設關閉；第一次十連沒接流程前不給「先放著」', () => {
        for (const isDestiny of [true, false]) assert.equals(null, amiBagModeFor({ poolId: 'hero-pool', isDestiny, drawCount: 10 }));
        assert.equals(null, amiBagLaterFor('first', () => undefined));
        assert.isTrue(amiBagLaterFor('bag', () => undefined) !== null);
    });

    return suite;
}

// 阿米十封名帖：逐封開、全開、略過拿到的是同一份名單；只有按了確認才算看完；接口沒接上時什麼都不做
import { TestSuite, assert } from './TestRunner';
import { AmiLetterBagModel, runAmiTenLetters, type AmiBagEnd } from '../assets/scripts/ui/core/AmiLetterBagModel';
import { amiTenLettersPending, type AmiTenLetter } from '../assets/scripts/ui/core/AmiLetterBagGate';

const RESULTS: readonly AmiTenLetter[] = Object.freeze(Array.from({ length: 10 }, (_, i) => Object.freeze({ id: `g${i}`, name: `示意${i}`, rarity: 'R', stars: 2, isNew: true })));

async function play(end: AmiBagEnd, kept = true, broken = false): Promise<string> {
    const log: string[] = [];
    await runAmiTenLetters({
        bag: async () => { if (broken) throw new Error('x'); return end; },
        overview: async (replay) => { log.push(replay ? '翻牌' : '總覽'); return kept; },
        finish: async () => { log.push('看完'); },
    });
    return log.join(',');
}

export function createAmiLetterBagSuite(): TestSuite {
    const suite = new TestSuite('AmiLetterBag');

    suite.test('全開接翻牌；看完或略過直接總覽；按確認才記看完', async () => {
        assert.equals('翻牌,看完', await play('all'));
        assert.equals('總覽,看完', await play('results'));
        assert.equals('總覽,看完', await play('results', true, true));
    });

    suite.test('中途關掉（畫面被收）不記看完，下次再演', async () => {
        assert.equals('', await play('gone'));
        assert.equals('總覽', await play('results', false));
    });

    suite.test('逐封打開：重複點與越界不算', () => {
        const m = new AmiLetterBagModel(RESULTS);
        assert.isTrue(m.open(0));
        assert.isFalse(m.open(0));
        assert.isFalse(m.open(10));
        assert.equals(1, m.openCount);
        assert.isFalse(m.done);
    });

    suite.test('接口沒接上、沒有待領、空名單都不出畫面；有十封就原樣給', () => {
        assert.equals(null, amiTenLettersPending({}));
        assert.equals(null, amiTenLettersPending({ pendingAmiLetters: () => null }));
        assert.equals(null, amiTenLettersPending({ pendingAmiLetters: () => [] }));
        assert.equals(RESULTS, amiTenLettersPending({ pendingAmiLetters: () => RESULTS }));
    });

    return suite;
}

// 阿米十封名帖：逐封開、全開、略過拿到的是同一份名單；只有按了確認才算看完；接口沒接上時什麼都不做
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { AmiLetterBagModel, AMI_TEN_LINES, amiBagLines, runAmiTenLetters, type AmiBagEnd } from '../assets/scripts/ui/core/AmiLetterBagModel';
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

    const zh = (_key: string, zhTW: string): string => zhTW;
    const L = AMI_TEN_LINES;

    suite.test('阿米三句與翻譯申請定稿一字不差', () => {
        const rows = JSON.parse(readFileSync(join(__dirname, '..', 'i18n-requests/PROG-ten-after-turban-1228b.json'), 'utf8')).requests as { key: string; zhTW: string }[];
        for (const line of [L.arrive, L.open, L.done]) assert.equals(rows.find((r) => r.key === line.key)?.zhTW, line.zhTW);
    });

    suite.test('登場＋開拆前 → 開拆前 → 拆完', () => {
        assert.equals([L.arrive.zhTW, L.open.zhTW].join('|'), amiBagLines(0, 10, zh).join('|'));
        assert.equals(L.open.zhTW, amiBagLines(1, 10, zh).join('|'));
        assert.equals(L.open.zhTW, amiBagLines(9, 10, zh).join('|'));
        assert.equals(L.done.zhTW, amiBagLines(10, 10, zh).join('|'));
    });

    suite.test('翻不出字的句子不佔行', () => {
        assert.equals(0, amiBagLines(0, 10, () => '').length);
        assert.equals(L.open.zhTW, amiBagLines(0, 10, (key, zhTW) => (key === L.arrive.key ? '' : zhTW)).join('|'));
    });

    return suite;
}

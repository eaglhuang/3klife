import { assert, TestSuite } from './TestRunner';
import { banquetLines, coupleExchange, LineRotator, passerbyLine, seasonTransitionLine, weddingBlessing, type SeasonId } from '../assets/scripts/core/dialogue/AntigravityLines';

function seeded(seed: number): () => number {
    let s = seed;
    return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

export function createAntigravityLinesSuite(): TestSuite {
    const suite = new TestSuite('AntigravityLines（換季、路人、喜酒；PROG-2-12451）');

    suite.test('換季短句：四季都有，同一季不連續出同一句', () => {
        const rot = new LineRotator();
        for (const season of ['spring', 'summer', 'autumn', 'winter'] as SeasonId[]) {
            const rng = seeded(7);
            let last = '';
            for (let i = 0; i < 200; i++) {
                const line = seasonTransitionLine(season, rot, rng);
                assert.isTrue(line.length > 0 && !line.startsWith('ui.'), line);
                assert.isTrue(line !== last, `${season} 連續重複`);
                last = line;
            }
        }
    });

    suite.test('路人：代入武將名與地點；同一位不連續重複，不同人互不影響', () => {
        const rot = new LineRotator();
        const rng = seeded(3);
        let last = '';
        for (let i = 0; i < 100; i++) {
            const line = passerbyLine('recruit_hall', '趙雲', '洛陽', rot, rng);
            assert.isTrue(line.includes('趙雲') && line.includes('洛陽') && !/\{\d\}/.test(line), line);
            assert.isTrue(line !== last);
            last = line;
        }
        assert.isTrue(passerbyLine('teahouse', '關羽', '許昌', rot, rng).includes('關羽'));
    });

    suite.test('四語系有就用四語系，缺譯用中文', () => {
        const rot = new LineRotator();
        const got = seasonTransitionLine('spring', rot, () => 0, (k) => (k.startsWith('ui.season') ? 'EN line' : undefined));
        assert.equals('EN line', got);
        assert.isTrue(passerbyLine('teahouse', 'A', 'B', rot, () => 0, (k) => k).includes('A'));
    });

    suite.test('喜酒：祝福不連續重複；夫妻對話依性格挑，沒有該性格就任挑', () => {
        const rot = new LineRotator();
        const rng = seeded(11);
        let last = '';
        for (let i = 0; i < 100; i++) { const l = weddingBlessing(rot, rng); assert.isTrue(l !== last); last = l; }
        const proud = coupleExchange('couple', rot, '傲嬌', rng);
        assert.equals('傲嬌', proud.personality);
        assert.isTrue(proud.a.text.length > 0 && proud.b.text.length > 0);
        assert.equals('豪爽', coupleExchange('birth', rot, '豪爽', rng).personality);
        assert.isTrue(coupleExchange('birth', rot, '不存在的性格', rng).id.startsWith('birth_'));
        let prev = '';
        for (let i = 0; i < 50; i++) { const e = coupleExchange('couple', rot, undefined, rng); assert.isTrue(e.id !== prev); prev = e.id; }
    });

    suite.test('資料裡不留舊字（辣椒、生猛海鮮、不準）', () => {
        const rot = new LineRotator();
        for (let i = 0; i < 300; i++) {
            const text = weddingBlessing(rot, seeded(i + 1)) + coupleExchange('couple', rot, undefined, seeded(i + 1)).b.text;
            assert.isFalse(/辣椒|生猛海鮮|不準/.test(text));
        }
    });

    suite.test('喜酒一場：祝福與夫妻一組都有字，夫妻角色為夫／妻；同樣亂數結果一致', () => {
        const r = banquetLines(undefined, () => 0.5);
        assert.isTrue(r.blessing.length > 0);
        assert.equals(r.couple.a.speaker, '夫');
        assert.equals(r.couple.b.speaker, '妻');
        assert.isTrue(r.couple.a.text.length > 0 && r.couple.b.text.length > 0);
        const x = banquetLines(undefined, () => 0.0);
        const y = banquetLines(undefined, () => 0.0);
        assert.equals(x.couple.id, y.couple.id);
        assert.equals(x.blessing, y.blessing);
    });

    return suite;
}

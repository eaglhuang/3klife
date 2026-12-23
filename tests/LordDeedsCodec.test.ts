import { assert, TestSuite } from './TestRunner';
import { decodeLordDeeds, encodeLordDeeds, normalizeLordDeedMap } from '../assets/scripts/shared/LordDeedsCodec';

export function createLordDeedsCodecSuite(): TestSuite {
    const suite = new TestSuite('LordDeedsCodec 欄位與空值（PROG-2-12772）');

    suite.test('空紀錄編成空字串，空字串解回空紀錄', () => {
        assert.equals('', encodeLordDeeds(1, []), '空');
        const d = decodeLordDeeds('');
        assert.isTrue(d.readable && d.records.length === 0, '空字串可讀且無紀錄');
    });

    suite.test('舊存檔欄位 normalize：非字串與空字串丟掉，全空回傳 undefined', () => {
        assert.equals(undefined, normalizeLordDeedMap(undefined), '缺欄');
        assert.equals(undefined, normalizeLordDeedMap({ g1: '' , g2: 3 }), '全部無效');
        const m = normalizeLordDeedMap({ g1: '1|1|1|1||', g2: '' });
        assert.equals(1, Object.keys(m ?? {}).length, '只留有效');
    });

    suite.test('同一字串重編碼穩定（冪等）', () => {
        const text = '1|1|1|0|a,b|pe_;gy1M5;w_0D2';
        const d = decodeLordDeeds(text);
        assert.isTrue(d.readable, '合法字串');
        assert.equals(text, encodeLordDeeds(d.firstSeq, d.records), '編回原樣');
    });

    return suite;
}

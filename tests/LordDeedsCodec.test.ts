import { assert, TestSuite } from './TestRunner';
import { decodeLordDeeds, decodeLordDict, encodeLordDeeds, encodeLordDict, normalizeLordDeedMap } from '../assets/scripts/shared/LordDeedsCodec';

export function createLordDeedsCodecSuite(): TestSuite {
    const suite = new TestSuite('LordDeedsCodec 欄位與空值（PROG-2-12772）');

    suite.test('空紀錄編成空字串，空字串解回空紀錄', () => {
        assert.equals('', encodeLordDeeds(1, [], []), '空');
        const d = decodeLordDeeds('');
        assert.isTrue(d.readable && d.records.length === 0, '空字串可讀且無紀錄');
    });

    suite.test('舊存檔欄位 normalize：非字串與空字串丟掉，全空回傳 undefined', () => {
        assert.equals(undefined, normalizeLordDeedMap(undefined), '缺欄');
        assert.equals(undefined, normalizeLordDeedMap({ g1: '' , g2: 3 }), '全部無效');
        const m = normalizeLordDeedMap({ g1: '1|1|1|1|', g2: '' });
        assert.equals(1, Object.keys(m ?? {}).length, '只留有效');
    });

    suite.test('同一字串重編碼穩定（冪等）', () => {
        const dict = ['a', 'b'];
        const text = '1|1|1|0|pe_;gy1M5;w_0D2';
        const d = decodeLordDeeds(text, dict);
        assert.isTrue(d.readable, '合法字串');
        assert.equals(text, encodeLordDeeds(d.firstSeq, d.records, dict), '編回原樣');
    });

    suite.test('字典：編解碼往返，跳脫的 id 原樣，順序即編號', () => {
        const ids = ['a|b,c', '_', '%x;', 'gear-sword-1'];
        const back = decodeLordDict(encodeLordDict(ids));
        assert.isTrue(back.readable, '字典可讀');
        assert.equals(ids.join('\n'), back.ids.join('\n'), '編號順序與內容');
        assert.isTrue(encodeLordDict([]).startsWith('1|'), '空字典格式');
        assert.isTrue(decodeLordDict(undefined).readable && decodeLordDict(undefined).ids.length === 0, '缺字典＝空字典，可讀');
    });

    suite.test('字典：檢查碼不符、版本不認得、亂字、重複 id 都是壞字典', () => {
        const good = encodeLordDict(['a', 'b']);
        assert.isFalse(decodeLordDict(good.replace('|a,b', '|a,c')).readable, '內容被改 → 檢查碼不符');
        assert.isFalse(decodeLordDict('9' + good.slice(1)).readable, '未知版本');
        assert.isFalse(decodeLordDict('not a dict').readable, '亂字');
        assert.isFalse(decodeLordDict(encodeLordDict(['a', 'a'])).readable, '重複 id');
    });

    suite.test('紀錄編號超出字典長度：整串 opaque', () => {
        const d = decodeLordDeeds('1|1|1|0|w5', ['only']);
        assert.isFalse(d.readable, '編號 5 超出字典（長度 1）');
    });

    return suite;
}

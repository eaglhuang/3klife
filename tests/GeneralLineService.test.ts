/**
 * GeneralLineService.test.ts — 武將台詞共用讀取器（PM 裁決 12/17）
 */
import { assert, TestSuite } from './TestRunner';
import { GeneralLineService, pickNested } from '../assets/scripts/core/dialogue/GeneralLineService';

export function createGeneralLineServiceSuite(): TestSuite {
    const suite = new TestSuite('GeneralLineService（武將台詞共用讀取器）');
    const file = { generalId: 'g1', lines: { picked_up: ['拿起來'], place_like: { tavern: ['好酒'] } }, daily: { greet: ['你好'] } };

    suite.test('pickNested 逐層走到葉子，缺鍵回 null', () => {
        assert.equals(pickNested(file, ['lines', 'picked_up'])?.join('|') ?? '', '拿起來', '一層葉子');
        assert.isTrue(pickNested(file, ['lines', 'nope']) === null, '缺鍵');
        assert.isTrue(pickNested(file, ['lines', 'place_like', 'tavern', 'x']) === null, '葉子之後還要走');
        assert.isTrue(pickNested(file, ['lines', 'picked_up', 'x']) === null, '陣列不能再走');
    });

    suite.test('讀到句子，隨機取一句；沒檔、非繁中回 null', () => {
        const svc = new GeneralLineService({ locale: () => 'zh-TW', random: () => 0 });
        svc.setFile('data/grabdrop', 'g1', file);
        assert.equals(svc.line('data/grabdrop', 'g1', ['lines', 'picked_up']) ?? '', '拿起來', '取到句');
        assert.isTrue(svc.line('data/grabdrop', 'nofile', ['lines', 'picked_up']) === null, '沒檔');
        const en = new GeneralLineService({ locale: () => 'en' });
        en.setFile('data/grabdrop', 'g1', file);
        assert.isTrue(en.line('data/grabdrop', 'g1', ['lines', 'picked_up']) === null, '非繁中');
    });

    suite.test('setFile(null) 記為讀不到；clear 後清空', () => {
        const svc = new GeneralLineService({ locale: () => 'zh-TW' });
        svc.setFile('data/daily', 'g2', null);
        assert.isTrue(svc.line('data/daily', 'g2', ['daily', 'greet']) === null, 'null 檔');
        svc.setFile('data/daily', 'g1', file);
        svc.clear();
        assert.isFalse(svc.hasFile('data/daily', 'g1'), 'clear 後沒檔');
    });
    return suite;
}

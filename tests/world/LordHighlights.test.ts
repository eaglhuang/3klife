/** 諸侯亮點查表（PROG-2-12410，派工 1125）：28 句、每位諸侯兩句、key 不重複、查無資料回空。 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { LORD_HIGHLIGHTS, lordHighlights } from '../../assets/scripts/core/world/LordHighlights';

export function createLordHighlightsSuite(): TestSuite {
    const suite = new TestSuite('LordHighlights');

    suite.test('共 28 句，14 位諸侯各兩句，key 不重複', () => {
        assert.equals(28, LORD_HIGHLIGHTS.length);
        const lords = new Set(LORD_HIGHLIGHTS.map((h) => h.lord));
        assert.equals(14, lords.size);
        for (const lord of lords) assert.equals(2, lordHighlights(lord).length);
        assert.equals(28, new Set(LORD_HIGHLIGHTS.map((h) => h.key)).size);
    });

    suite.test('依分類查，查無諸侯回空陣列', () => {
        const cao = lordHighlights('曹操', '城池');
        assert.equals(1, cao.length);
        assert.equals('地圖又要重畫一張了。', cao[0].zhTW);
        assert.equals(0, lordHighlights('不存在的諸侯').length);
    });

    suite.test('每句都寫進 i18n 申請檔（key 與文字一致）', () => {
        const req = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'i18n-requests', 'PROG-2-12410.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        const byKey = new Map(req.requests.map((r) => [r.key, r.zhTW] as const));
        for (const h of LORD_HIGHLIGHTS) assert.equals(h.zhTW, byKey.get(h.key) ?? '');
    });

    return suite;
}

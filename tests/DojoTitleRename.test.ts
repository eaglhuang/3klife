import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

/** 傳承頁／道場標題改名（使用者裁定：世家總覽 → 道場總覽）。只檢查標題字串，不跑 UI。 */
const OLD = '世家總覽';
const NEW = '道場總覽';
const ROOT = path.resolve(__dirname, '..');
const FILES = [
    'assets/scripts/ui/core/SpiritFamilyOverviewRoute.ts',
    'assets/resources/ui-spec/layouts/lobby-hall-screen.json',
    'assets/resources/ui-spec/layouts/lobby-hall-screen.layout.json',
    'assets/resources/ui-spec/layouts/lobby-hall-screen.layout.portrait.json',
];

export function createDojoTitleRenameSuite(): TestSuite {
    const suite = new TestSuite('DojoTitleRename (傳承頁標題改稱道場總覽)');

    suite.test('標題字串已改為道場總覽，舊字樣不再出現在這幾個檔', () => {
        for (const rel of FILES) {
            const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
            assert.isFalse(text.includes(OLD), `${rel} 還有「${OLD}」`);
            // 大廳的道場卡已收進 ☰：版面只要求不出現舊字樣
            if (rel === FILES[0]) assert.isTrue(text.includes(NEW), `${rel} 缺「${NEW}」`);
        }
    });

    suite.test('路由標題欄位是道場總覽', () => {
        const text = fs.readFileSync(path.join(ROOT, FILES[0]), 'utf8');
        assert.isTrue(text.includes(`HeaderTitle: '${NEW}'`));
    });

    return suite;
}

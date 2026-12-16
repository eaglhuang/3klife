/**
 * LayoutPortraitPaths.test.ts — 所有 screen 的 layoutPortrait 都必須指到存在且可解析的版面檔。
 * 路徑寫錯（例如少了 .layout）時載入會失敗、整個畫面空白，這類錯誤在單元測試就該擋下。
 */
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const SPEC_DIR = join(__dirname, '../assets/resources/ui-spec');

export function createLayoutPortraitPathsSuite(): TestSuite {
    const suite = new TestSuite('LayoutPortraitPaths');
    const screensDir = join(SPEC_DIR, 'screens');
    const withPortrait: Array<{ file: string; layoutId: string }> = [];
    for (const f of readdirSync(screensDir)) {
        if (!f.endsWith('.json')) continue;
        const json = JSON.parse(readFileSync(join(screensDir, f), 'utf8')) as { layoutPortrait?: string };
        if (typeof json.layoutPortrait === 'string') withPortrait.push({ file: f, layoutId: json.layoutPortrait });
    }

    suite.test('至少有一個畫面宣告 layoutPortrait', () => {
        assert.isTrue(withPortrait.length > 0);
    });

    for (const { file, layoutId } of withPortrait) {
        suite.test(`${file} 的 layoutPortrait「${layoutId}」指到存在且可解析的版面檔`, () => {
            const path = join(SPEC_DIR, 'layouts', `${layoutId}.json`);
            assert.isTrue(existsSync(path), `找不到 layouts/${layoutId}.json`);
            const layout = JSON.parse(readFileSync(path, 'utf8')) as { root?: unknown };
            assert.isTrue(typeof layout === 'object' && layout !== null);
            assert.isTrue(layout.root !== undefined, `layouts/${layoutId}.json 缺 root`);
        });
    }
    return suite;
}

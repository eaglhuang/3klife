import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

/** 取出某個 private 方法的本體文字（到下一個 private 為止）。 */
function methodBody(src: string, name: string): string {
    const start = src.indexOf(`private ${name}(`);
    if (start < 0) return '';
    const next = src.indexOf('\n    private ', start + 1);
    return src.slice(start, next < 0 ? src.length : next);
}

export function createWorldMapInputStopSuite(): TestSuite {
    const suite = new TestSuite('WorldMapInputStop（大地圖輸入不穿透）');
    const file = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'world', 'WorldMapPanel.ts');
    const src = fs.readFileSync(file, 'utf8');

    suite.test('按下、移動、放開、滾輪四種輸入都會停止冒泡到大廳', () => {
        for (const m of ['_onTouchStart', '_onTouchMove', '_onTouchEnd', '_onWheel']) {
            assert.equals(true, methodBody(src, m).includes('propagationStopped = true'));
        }
    });

    suite.test('移動處理在任何提早返回之前就停止冒泡', () => {
        const body = methodBody(src, '_onTouchMove');
        assert.equals(true, body.indexOf('propagationStopped = true') < body.indexOf('if (!prev) return'));
    });

    return suite;
}

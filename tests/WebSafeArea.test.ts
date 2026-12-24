// Guard: the web shell must keep insetting the whole game from the notch and home indicator.
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const SIDES = ['top', 'right', 'bottom', 'left'];

function read(name: string): string {
    return fs.readFileSync(path.join(__dirname, '..', 'build-templates', 'web-desktop', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
}

export function createWebSafeAreaSuite(): TestSuite {
    const suite = new TestSuite('WebSafeArea');

    suite.test('style.css declares the insets and zeroes the ones the engine reads', () => {
        const css = read('style.css');
        for (const side of SIDES) {
            assert.isTrue(css.includes(`--sai-${side}: env(safe-area-inset-${side}, 0px);`), `missing --sai-${side}`);
            assert.isTrue(css.includes(`--safe-${side}: 0px;`), `--safe-${side} must be 0 or screens inset twice`);
        }
    });

    suite.test('style.css insets #GameDiv', () => {
        const rule = /#GameDiv\s*\{([^}]*)\}/.exec(read('style.css'));
        const body = rule ? rule[1] : '';
        assert.isTrue(body.includes('top: var(--sai-top);'), 'top not inset');
        assert.isTrue(body.includes('left: var(--sai-left);'), 'left not inset');
        assert.isTrue(body.includes('width: calc(100% - var(--sai-left) - var(--sai-right));'), 'width not inset');
        assert.isTrue(body.includes('height: calc(100% - var(--sai-top) - var(--sai-bottom));'), 'height not inset');
    });

    suite.test('responsive-frame.js gives the engine the inset size', () => {
        const js = read('responsive-frame.js');
        for (const side of SIDES) assert.isTrue(js.includes(`read('--sai-${side}')`), `missing --sai-${side}`);
        assert.isTrue(js.includes('source.width - insets.left - insets.right'), 'width not reduced');
        assert.isTrue(js.includes('source.height - insets.top - insets.bottom'), 'height not reduced');
    });

    return suite;
}

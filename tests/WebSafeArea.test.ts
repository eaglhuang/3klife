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
            assert.isTrue(css.includes(`--raw-sai-${side}: env(safe-area-inset-${side}, 0px);`), `missing --raw-sai-${side}`);
            assert.isTrue(css.includes(`--sai-${side}: var(--raw-sai-${side});`), `missing --sai-${side}`);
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
        for (const side of SIDES) assert.isTrue(js.includes(`read('${side}')`), `missing ${side}`);
        assert.isTrue(js.includes('source.width - insets.left - insets.right'), 'width not reduced');
        assert.isTrue(js.includes('source.height - insets.top - insets.bottom'), 'height not reduced');
    });

    suite.test('portrait iPhone without an address bar clears the blurred strip (less in the lobby) and keeps the bottom on screen', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { adjustInsets } = require('../build-templates/web-desktop/responsive-frame');
        const insets = { top: 47, right: 0, bottom: 34, left: 0 };
        const phone = { isIPhone: true, standalone: true, width: 390, height: 797, screenWidth: 390, screenHeight: 844 };
        // 玩家 12/26 截圖：iPhone 13，視窗已少 47px，底部不可再扣一次
        const fixed = adjustInsets(insets, phone);
        assert.equals(fixed.top, 97);
        assert.equals(adjustInsets(insets, { ...phone, lobby: true }).top, 65);
        assert.equals(fixed.bottom, 0);
        assert.equals(adjustInsets(insets, { ...phone, height: 844 }).bottom, 34);
        // 有網址列、橫拿、非 iPhone 都維持原樣
        for (const other of [{ standalone: false, height: 664 }, { width: 844, height: 390 }, { isIPhone: false }]) {
            assert.equals(adjustInsets(insets, { ...phone, ...other }).top, 47);
        }
    });

    suite.test('橫拿背景鋪滿：預設關，本機網址 ?fullbleed=1 才讓引擎拿到整個寬度', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { applyFullBleedSwitch, readWindowSize } = require('../build-templates/web-desktop/responsive-frame');
        const phone = (search: string, hostname = 'localhost'): unknown => {
            const classes = new Set<string>();
            return {
                innerWidth: 844, innerHeight: 390, location: { search, hostname }, navigator: {}, screen: {},
                document: { documentElement: { classList: { add: (c: string) => classes.add(c), contains: (c: string) => classes.has(c) } } },
                getComputedStyle: () => ({ getPropertyValue: (k: string) => ({ '--raw-sai-left': '47px', '--raw-sai-right': '47px', '--raw-sai-bottom': '21px' } as Record<string, string>)[k] ?? '0px' }),
            };
        };
        const size = (search: string, hostname?: string): string => {
            const win = phone(search, hostname);
            applyFullBleedSwitch(win);
            const s = readWindowSize(win);
            return `${s.width}x${s.height}`;
        };
        assert.equals('750x369', size(''));
        assert.equals('750x369', size('?fullbleed=0'));
        assert.equals('844x369', size('?v=2&fullbleed=1'));
        assert.equals('844x369', size('?fullbleed=1', '192.168.1.20'));
        // 公開版網域帶參數＝無效
        for (const host of ['example.github.io', 'localhost.example.com', '8.8.8.8', '']) assert.equals('750x369', size('?fullbleed=1', host));
    });

    suite.test('style.css：開關打開才把左右交給引擎安全區', () => {
        const css = read('style.css');
        const root = /html\.full-bleed\s*\{([^}]*)\}/.exec(css);
        assert.isTrue(!!root && root[1].includes('--safe-left: var(--sai-left);') && root[1].includes('--safe-right: var(--sai-right);'), 'safe sides');
        assert.isTrue(!!root && !root[1].includes('--safe-top') && !root[1].includes('--safe-bottom'), '上下不可扣兩次');
        const div = /html\.full-bleed #GameDiv\s*\{([^}]*)\}/.exec(css);
        assert.isTrue(!!div && div[1].includes('left: 0;') && div[1].includes('width: 100%;'), 'GameDiv');
    });

    return suite;
}

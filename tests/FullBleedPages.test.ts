// 橫拿背景鋪滿開關打開時，手刻畫面左右讓出安全區；關著完全不變（左右 47／59 各一組）
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import themeJson from '../assets/resources/data/hall-map/hall-theme.json';
import { resolveHallLandscapeChrome, type HallLandscapeChromeConfig } from '../assets/scripts/core/systems/HallLandscapeChrome';

// 844×390 的手機：設計高 1080
const UNITS = 1080 / 390;
const VIS = { width: 844 * UNITS, height: 1080 };

/** 暫時裝一支有瀏海的手機（開關可開可關），跑完還原 */
function onPhone<T>(css: number, on: boolean, run: () => T): T {
    const cc = require('cc');
    const g = globalThis as unknown as { document?: unknown };
    const prev = { doc: g.document, vis: cc.view.getVisibleSize, frame: cc.view.getFrameSize, safe: cc.sys.getSafeAreaRect };
    const side = css * UNITS;
    g.document = { documentElement: { classList: { contains: (c: string) => on && c === 'full-bleed' } } };
    cc.view.getVisibleSize = () => VIS;
    cc.view.getFrameSize = () => ({ width: 844, height: 390 });
    cc.sys.getSafeAreaRect = () => ({ x: side, y: 0, width: VIS.width - side * 2, height: VIS.height });
    try {
        return run();
    } finally {
        g.document = prev.doc;
        cc.view.getVisibleSize = prev.vis;
        cc.view.getFrameSize = prev.frame;
        cc.sys.getSafeAreaRect = prev.safe;
    }
}

export function createFullBleedPagesSuite(): TestSuite {
    const suite = new TestSuite('FullBleedPages');
    const cfg = (themeJson as unknown as { landscape: { chrome: HallLandscapeChromeConfig } }).landscape.chrome;
    const { fullBleedSide, fullBleedSideCss } = require('../assets/scripts/ui/core/FullBleedInsets') as { fullBleedSide(): number; fullBleedSideCss(): number };
    const source = (p: string): string => readFileSync(join(__dirname, '../assets/scripts', p), 'utf8');

    for (const css of [47, 59]) {
        suite.test(`左右 ${css}px：開關開才回安全區，關著是 0`, () => {
            assert.equals(0, onPhone(css, false, fullBleedSide));
            assert.equals(0, onPhone(css, false, fullBleedSideCss));
            assert.equals(Math.round(css * UNITS), Math.round(onPhone(css, true, fullBleedSide)));
            assert.equals(css, Math.round(onPhone(css, true, fullBleedSideCss)));
        });

        suite.test(`左右 ${css}px：大廳與大街入口邊距＝max(44, 安全區＋8)`, () => {
            const scale = 390 / 1080;
            assert.equals(Math.round((css + 8) / scale), Math.round(resolveHallLandscapeChrome(cfg, scale, css).sideInset));
            assert.equals(Math.round(44 / scale), Math.round(resolveHallLandscapeChrome(cfg, scale, 0).sideInset));
        });

        suite.test(`左右 ${css}px：單挑跳過鈕右緣讓出安全區`, () => {
            const right = (on: boolean): number => onPhone(css, on, () => {
                const cc = require('cc');
                const { DuelSkipButton } = require('../assets/scripts/battle/views/DuelSkipButton');
                // 補上替身缺的欄位，跑完原本沒有的要刪掉（留下 undefined 會讓別的測試不再補替身）
                const hadType = 'EventType' in cc.Button;
                const hadOrder = 'setSiblingIndex' in cc.Node.prototype;
                const type = cc.Button.EventType;
                cc.Button.EventType = type ?? { CLICK: 'click' }; // 替身沒有事件名
                try {
                    const order = cc.Node.prototype.setSiblingIndex;
                    cc.Node.prototype.setSiblingIndex = order ?? (() => undefined);
                    try {
                        const button = new DuelSkipButton(new cc.Node('host'), () => undefined);
                        return button.node.getComponent(cc.Widget).right as number;
                    } finally {
                        if (hadOrder) cc.Node.prototype.setSiblingIndex = order;
                        else delete cc.Node.prototype.setSiblingIndex;
                    }
                } finally {
                    if (hadType) cc.Button.EventType = type;
                    else delete cc.Button.EventType;
                }
            });
            assert.equals(24, right(false));
            assert.equals(Math.round(24 + css * UNITS), Math.round(right(true)));
        });
    }

    suite.test('沒有瀏海（安全區 0）時開關打開也不動', () => {
        assert.equals(0, onPhone(0, true, fullBleedSide));
        assert.equals(Math.round(44 / 0.5), Math.round(resolveHallLandscapeChrome(cfg, 0.5, 0).sideInset));
    });

    suite.test('任務系列、道場名單、大廳用同一個開關過的安全區', () => {
        assert.contains(source('ui/mission/MissionScreenBase.ts'), 'layoutOf(size.width - side * 2, size.height)');
        assert.contains(source('ui/components/lineage/LineagePagesView.ts'), 'const width = fullWidth - fullBleedSide() * 2;');
        assert.contains(source('ui/core/LobbyHallScreenBinder.ts'), 'resolveHallLandscapeChrome(cfg, scale, fullBleedSideCss())');
    });

    suite.test('分區與全城圖頂列、轉蛋離開鈕與傭兵池：鋪滿時讓出安全區', () => {
        const map = source('ui/life/cocos/LifeCityMapPanel.ts');
        assert.contains(map, 'const side = Math.max(gap, fullBleedSide());');
        assert.contains(map, "chip('PlaceChip', title, side, y, cw);");
        assert.contains(map, 'back.setPosition(w - d / 2 - side, y, 0);');
        const lobby = source('ui/scenes/LobbyScene.ts');
        assert.contains(lobby, 'widget.right = 24 + fullBleedSide();');
        assert.contains(lobby, 'widget.left = 24 + fullBleedSide();');
        // 返回鈕是面板的子節點，面板已讓開瀏海，不再重扣
        assert.contains(lobby, 'backWidget.right = 20;');
    });

    return suite;
}

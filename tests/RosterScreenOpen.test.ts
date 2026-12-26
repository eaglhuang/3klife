/**
 * 名冊畫面真的開得起來：橫拿、直拿各開一次，列表有武將、點一列會把該武將交給詳情回呼。
 * 走真的 GeneralListComposite → CompositePanel → 畫面檔建版；只有引擎（cc）是替身。
 * 起因：畫面檔匯入了不存在的函式，沒有任何測試載入它，tsc 與全測都放行。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any */
const root = path.join(__dirname, '..');
const resources = path.join(root, 'assets/resources');

/** tests/cc.mock 缺的部分只補在本檔：不帶括號的裝飾器、Widget 對齊模式、捲動清單那幾個類別 */
function ccForRoster(): any {
    const cc = require('./cc.mock') as any;
    const deco = (a: unknown) => (typeof a === 'function' ? a : (t: unknown) => t);
    class Widget extends cc.Widget { static AlignMode = { ONCE: 0, ALWAYS: 1, ON_WINDOW_RESIZE: 2 }; updateAlignment(): void {} }
    class Sprite extends cc.Sprite { static SizeMode = { CUSTOM: 0, TRIMMED: 1, RAW: 2 }; static Type = { SIMPLE: 0, SLICED: 1, TILED: 2, FILLED: 3 }; }
    class Layout extends cc.Layout {
        static HorizontalDirection = { LEFT_TO_RIGHT: 0, RIGHT_TO_LEFT: 1 };
        static Constraint = { NONE: 0, FIXED_ROW: 1, FIXED_COL: 2 };
        static AxisDirection = { HORIZONTAL: 0, VERTICAL: 1 };
        updateLayout(): void {}
    }
    class ScrollView { static EventType = { SCROLLING: 'scrolling' }; content: unknown = null; getScrollOffset() { return { x: 0, y: 0 }; } scrollToOffset(): void {} scrollToTop(): void {} stopAutoScroll(): void {} }
    class ScrollBar { static Direction = { HORIZONTAL: 0, VERTICAL: 1 }; setScrollView(): void {} show(): void {} hide(): void {} }
    class Mask { static Type = { RECT: 0, GRAPHICS_RECT: 0, ELLIPSE: 1, GRAPHICS_ELLIPSE: 1, GRAPHICS_STENCIL: 0 }; }
    return Object.assign(
        { View: { EventType: {} }, view: { on: () => undefined, off: () => undefined, getVisibleSize: () => ({ width: 2400, height: 1080 }), getDesignResolutionSize: () => ({ width: 1920, height: 1080 }) } },
        cc,
        { _decorator: { ccclass: deco, property: () => () => undefined, requireComponent: () => (t: unknown) => t, executeInEditMode: deco } },
        { Widget, Sprite, Layout, ScrollView, ScrollBar, Mask: cc.Mask ?? Mask },
        { resources: { load: (...args: any[]) => { args[args.length - 1](new Error('測試環境不載資源')); }, get: () => null } },
    );
}

/** 用自己的一份專案模組載入畫面，不影響其他測試已載入的模組 */
function loadRoster(): { cc: any; services: () => any; orientation: any; GeneralListComposite: any } {
    const Module = require('module');
    const cc = ccForRoster();
    const load = Module._load;
    const ours = (k: string) => /[\\/]assets[\\/]scripts[\\/]/.test(k);
    const cached: Record<string, unknown> = {};
    for (const k of Object.keys(require.cache)) if (ours(k)) { cached[k] = require.cache[k]; delete require.cache[k]; }
    Module._load = function (this: unknown, request: string, ...rest: unknown[]) {
        return request === 'cc' ? cc : load.apply(this, [request, ...rest]);
    };
    try {
        return {
            cc,
            services: require('../assets/scripts/core/managers/ServiceLoader').services,
            orientation: require('../assets/scripts/ui/core/OrientationManager'),
            GeneralListComposite: require('../assets/scripts/ui/components/GeneralListComposite').GeneralListComposite,
        };
    } finally {
        Module._load = load;
        for (const k of Object.keys(require.cache)) if (ours(k)) delete require.cache[k];
        Object.assign(require.cache, cached);
    }
}

async function openAndPick(orientation: 'landscape' | 'portrait', width: number, height: number): Promise<void> {
    const env = loadRoster();
    const s = env.services();
    s.resource.loadJson = async (p: string) => JSON.parse(fs.readFileSync(path.join(resources, `${p}.json`), 'utf8'));
    s.resource.loadSpriteFrame = async () => null;
    env.orientation.peekOrientation = () => orientation;

    const parent = new env.cc.Node('Canvas');
    parent.addComponent(env.cc.UITransform).setContentSize(width, height);
    const node = new env.cc.Node('GeneralList');
    parent.addChild(node);
    const panel = node.addComponent(env.GeneralListComposite);
    const generals = JSON.parse(fs.readFileSync(path.join(resources, 'data/generals.json'), 'utf8')).slice(0, 3);
    let picked = '';
    panel.onSelectGeneral = (g: { id: string }) => { picked = g.id; };

    await panel.show(generals);

    const rows: Map<string, any> = panel._renderedRowsByGeneralId;
    assert.equals(3, rows.size, '列表要有 3 位武將');
    let onScreen = 0;
    node.walk((n: unknown) => { if ([...rows.values()].indexOf(n) >= 0) onScreen++; });
    assert.equals(3, onScreen, '列要掛在畫面節點樹上');
    const [id, row] = [...rows.entries()][1];
    row.__emit(env.cc.Button.EventType.CLICK);
    assert.equals(id, picked, '點列要把該武將交給詳情');
}

export function createRosterScreenOpenSuite(): TestSuite {
    const suite = new TestSuite('RosterScreenOpen（名冊橫拿直拿開得起來）');
    suite.test('橫拿開名冊：有武將、點得進詳情', () => openAndPick('landscape', 2400, 1080));
    suite.test('直拿開名冊：有武將、點得進詳情', () => openAndPick('portrait', 1080, 2340));
    return suite;
}

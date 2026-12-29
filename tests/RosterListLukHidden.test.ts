/**
 * 名冊列表（GeneralListComposite）的「運」欄位：運氣未揭曉（isLukVisible 為 false）時整欄不輸出；揭曉時照舊顯示「運 n」。
 * 判定沿用 core/systems/LuckVisibility.ts 的 isLukVisible（只看 lukVisible === true）。
 * 走真的 GeneralListComposite（與 GeneralListRowReuse.test.ts 同一套 cc mock 載入方式），讀列上 Luk 標籤的字串。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any */
const root = path.join(__dirname, '..');
const resources = path.join(root, 'assets/resources');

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

/** 把 mock Node 的排序與 active 換成真的（只在這個測試期間），與 GeneralListRowReuse 同一做法 */
function patchNodeOrdering(NodeCls: any): () => void {
    const proto = NodeCls.prototype;
    const savedActive = Object.getOwnPropertyDescriptor(proto, 'active');
    const savedSibling = Object.getOwnPropertyDescriptor(proto, 'setSiblingIndex');
    Object.defineProperty(proto, 'active', {
        configurable: true,
        get(this: any) { return this.__active !== false; },
        set(this: any, v: boolean) { this.__active = v; },
    });
    proto.setSiblingIndex = function (this: any, index: number) {
        const list: any[] = this.parent?.children;
        if (!list) return;
        const from = list.indexOf(this);
        list.splice(from, 1);
        list.splice(Math.min(index, list.length), 0, this);
    };
    return () => {
        if (savedActive) Object.defineProperty(proto, 'active', savedActive); else delete proto.active;
        if (savedSibling) Object.defineProperty(proto, 'setSiblingIndex', savedSibling); else delete proto.setSiblingIndex;
    };
}

async function run(body: (ctx: { panel: any; generals: any[] }) => Promise<void>): Promise<void> {
    const env = loadRoster();
    const restore = patchNodeOrdering(env.cc.Node);
    try {
        const s = env.services();
        s.resource.loadJson = async (p: string) => JSON.parse(fs.readFileSync(path.join(resources, `${p}.json`), 'utf8'));
        s.resource.loadSpriteFrame = async () => null;
        env.orientation.peekOrientation = () => 'landscape';

        const parent = new env.cc.Node('Canvas');
        parent.addComponent(env.cc.UITransform).setContentSize(2400, 1080);
        const node = new env.cc.Node('GeneralList');
        parent.addChild(node);
        const panel = node.addComponent(env.GeneralListComposite);

        const raw = JSON.parse(fs.readFileSync(path.join(resources, 'data/generals.json'), 'utf8')).slice(0, 3);
        // 固定 luk 數值，方便斷言「運 80」是否出現
        const generals = raw.map((g: any, i: number) => ({ ...g, luk: 80, faction: 'player', age: 20 + i }));

        await body({ panel, generals });
    } finally {
        restore();
    }
}

/** 取列上「運」標籤的字串（列節點名 Luk） */
function lukLabel(panel: any, generalId: string): string | undefined {
    const row = panel._renderedRowsByGeneralId.get(generalId);
    return panel._getRowLabel(row, 'Luk')?.string;
}

export function createRosterListLukHiddenSuite(): TestSuite {
    const suite = new TestSuite('RosterListLukHidden（名冊列表「運」欄未揭曉不輸出）');

    suite.test('lukVisible 為 false 時，列上「運」欄不輸出任何數值（字串為空，不含「運 n」）', () => run(async ({ panel, generals }) => {
        const hidden = generals.map((g: any) => ({ ...g, lukVisible: false }));
        await panel.show(hidden);
        for (const g of hidden) {
            const s = lukLabel(panel, g.id);
            assert.isFalse(/運\s*\d/.test(String(s ?? '')), `武將 ${g.id} 未揭曉時列上不應有「運 n」，實際：${s}`);
            assert.equals('', s ?? '', `武將 ${g.id} 未揭曉時「運」欄應整欄不輸出（空字串）`);
        }
    }));

    suite.test('lukVisible 缺值（undefined）時，視為未揭曉，同樣不輸出「運 n」', () => run(async ({ panel, generals }) => {
        const missing = generals.map((g: any) => { const { lukVisible: _omit, ...rest } = g; return rest; });
        await panel.show(missing);
        for (const g of missing) {
            const s = lukLabel(panel, g.id);
            assert.isFalse(/運\s*\d/.test(String(s ?? '')), `lukVisible 缺值時列上不應有「運 n」，實際：${s}`);
        }
    }));

    suite.test('lukVisible 為 true 時，列上顯示「運 n」（照舊）', () => run(async ({ panel, generals }) => {
        const shown = generals.map((g: any) => ({ ...g, lukVisible: true }));
        await panel.show(shown);
        for (const g of shown) {
            assert.equals('運 80', lukLabel(panel, g.id), `揭曉時應顯示「運 80」`);
        }
    }));

    suite.test('同一列先揭曉後再隱藏（重用列）：標籤清空，不殘留舊的「運 n」', () => run(async ({ panel, generals }) => {
        await panel.show(generals.map((g: any) => ({ ...g, lukVisible: true })));
        const id = generals[0].id;
        assert.equals('運 80', lukLabel(panel, id), '先揭曉應有數值');
        await panel.show(generals.map((g: any) => ({ ...g, lukVisible: false })));
        assert.equals('', lukLabel(panel, id) ?? '', '重用列改為未揭曉後「運」欄應清空');
    }));

    return suite;
}

/**
 * 名冊列表（GeneralListComposite）橫屏「運氣」欄頭（ColLuk）：名冊內無任何武將運氣揭曉（isLukVisible 皆為 false）時，
 * 欄頭節點 active=false（排序鈕不可按）；有任一武將揭曉時 active=true。
 * 判定純函式：GeneralListComposite.ts 的 export lukHeaderVisible(list)（只看 isLukVisible，不改 GeneralListSort.ts）。
 * 走真的 GeneralListComposite（與 RosterListLukHidden.test.ts 同一套 cc mock 載入方式）。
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

function loadRoster(): { cc: any; services: () => any; orientation: any; GeneralListComposite: any; lukHeaderVisible: (list: any[]) => boolean } {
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
        const comp = require('../assets/scripts/ui/components/GeneralListComposite');
        return {
            cc,
            services: require('../assets/scripts/core/managers/ServiceLoader').services,
            orientation: require('../assets/scripts/ui/core/OrientationManager'),
            GeneralListComposite: comp.GeneralListComposite,
            lukHeaderVisible: comp.lukHeaderVisible,
        };
    } finally {
        Module._load = load;
        for (const k of Object.keys(require.cache)) if (ours(k)) delete require.cache[k];
        Object.assign(require.cache, cached);
    }
}

/** 把 mock Node 的 active 與 setSiblingIndex 換成真的（只在這個測試期間） */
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

async function run(body: (ctx: { panel: any; generals: any[]; env: any }) => Promise<void>): Promise<void> {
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
        const generals = raw.map((g: any, i: number) => ({ ...g, luk: 80, faction: 'player', age: 20 + i }));

        await body({ panel, generals, env });
    } finally {
        restore();
    }
}

/** 依節點名在子樹中找第一個（深度優先） */
function findNodeByName(root: any, name: string): any {
    if (!root) return null;
    if (root.name === name) return root;
    for (const c of root.children ?? []) {
        const hit = findNodeByName(c, name);
        if (hit) return hit;
    }
    return null;
}

function lukHeader(panel: any): any {
    return findNodeByName(panel.node, 'ColLuk');
}

export function createRosterLukHeaderHiddenSuite(): TestSuite {
    const suite = new TestSuite('RosterLukHeaderHidden（名冊橫屏「運氣」欄頭無人揭曉時隱藏）');

    suite.test('lukHeaderVisible 純函式：全無揭曉為 false，任一揭曉為 true，空名單為 false', () => run(async ({ env }) => {
        const f = env.lukHeaderVisible;
        assert.equals(false, f([]), '空名單應為 false');
        assert.equals(false, f([{ lukVisible: false }, {}]), '全未揭曉（含缺值）應為 false');
        assert.equals(true, f([{ lukVisible: false }, { lukVisible: true }]), '有一人揭曉應為 true');
    }));

    suite.test('名冊武將全無 lukVisible 時，ColLuk 欄頭 active 為 false（排序鈕不可按）', () => run(async ({ panel, generals }) => {
        await panel.show(generals.map((g: any) => ({ ...g, lukVisible: false })));
        const hdr = lukHeader(panel);
        assert.isTrue(!!hdr, '橫屏版面應有 ColLuk 欄頭節點');
        assert.isFalse(hdr.active, '無人揭曉時 ColLuk 應 active=false');
    }));

    suite.test('有任一武將 lukVisible 為 true 時，ColLuk 欄頭 active 為 true', () => run(async ({ panel, generals }) => {
        const mixed = generals.map((g: any, i: number) => ({ ...g, lukVisible: i === 0 }));
        await panel.show(mixed);
        const hdr = lukHeader(panel);
        assert.isTrue(!!hdr, '橫屏版面應有 ColLuk 欄頭節點');
        assert.isTrue(hdr.active, '有人揭曉時 ColLuk 應 active=true');
    }));

    suite.test('重用：先有人揭曉（active=true）再全部未揭曉，欄頭改為 active=false', () => run(async ({ panel, generals }) => {
        await panel.show(generals.map((g: any) => ({ ...g, lukVisible: true })));
        assert.isTrue(lukHeader(panel).active, '先揭曉應 active=true');
        await panel.show(generals.map((g: any) => ({ ...g, lukVisible: false })));
        assert.isFalse(lukHeader(panel).active, '改為全未揭曉後應 active=false');
    }));

    return suite;
}

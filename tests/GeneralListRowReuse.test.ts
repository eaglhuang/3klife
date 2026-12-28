/**
 * 名冊列依武將 id 保留（GeneralListComposite._syncRosterRows）：
 * 排序/篩選不重建列、只改順序與顯示；新 id 才建列；消失的 id 才銷毀；重用的列會重綁資料與點擊。
 * 走真的 GeneralListComposite；mock 的 setSiblingIndex / active 是空實作，這裡在本檔內換成真的，測完還原。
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

/** 把 mock Node 的排序與 active 換成真的（只在這個測試期間） */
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

async function run(body: (ctx: { panel: any; built: string[]; generals: any[]; picked: { value: any } }) => Promise<void>): Promise<void> {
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

        const raw = JSON.parse(fs.readFileSync(path.join(resources, 'data/generals.json'), 'utf8')).slice(0, 5);
        const ages = [30, 10, 50, 20, 40];
        const generals = raw.map((g: any, i: number) => ({ ...g, age: ages[i], faction: i % 2 ? 'enemy' : 'player' }));

        const built: string[] = [];
        // 只計 populateList 期間的列：_buildNode 會遞迴建列內子節點，且掛載畫面也會呼叫它，這些都不算列
        let content: unknown = null;
        let inPopulate = false;
        const origPopulate = panel.populateList.bind(panel);
        panel.populateList = async (...args: any[]) => {
            inPopulate = true;
            content = null;
            try { return await origPopulate(...args); } finally { inPopulate = false; }
        };
        const orig = panel._buildNode.bind(panel);
        panel._buildNode = async (...args: any[]) => {
            if (inPopulate) {
                content ??= args[1];
                if (args[1] === content) built.push(args[0].name);
            }
            return orig(...args);
        };

        const picked = { value: null as any };
        panel.onSelectGeneral = (g: any) => { picked.value = g; };

        await body({ panel, built, generals, picked });
    } finally {
        restore();
    }
}

function env(): any { return require('./cc.mock') as any; }

const visibleIds = (panel: any) => panel._avatarRows.map((e: any) => e.generalId).join(',');

export function createGeneralListRowReuseSuite(): TestSuite {
    const suite = new TestSuite('GeneralListRowReuse（名冊列依 id 保留）');

    suite.test('首次開啟建 5 列；同一批資料再刷新（排序）不再建列，列節點沿用', () => run(async ({ panel, built, generals }) => {
        await panel.show(generals);
        assert.equals(5, built.length, '首次開啟應建 5 列');
        const before = new Map<string, unknown>(panel._renderedRowsByGeneralId);

        built.length = 0;
        panel._sortKey = 'age';
        panel._sortAsc = true;
        await panel._repopulate();
        assert.equals(0, built.length, '排序不應新建列');
        for (const [id, row] of before) assert.isTrue(panel._renderedRowsByGeneralId.get(id) === row, `列 ${id} 應沿用同一節點`);
    }));

    suite.test('排序只改順序：可見列依年齡由小到大排，且節點順序與 _avatarRows 一致', () => run(async ({ panel, generals }) => {
        await panel.show(generals);
        panel._sortKey = 'age';
        panel._sortAsc = true;
        await panel._repopulate();
        const ids = generals.slice().sort((a: any, b: any) => a.age - b.age).map((g: any) => g.id);
        assert.equals(ids.join(','), visibleIds(panel), '可見列順序應依年齡升冪');
        const sibs = panel._avatarRows.map((e: any) => e.row.getSiblingIndex());
        assert.equals(sibs.join(','), sibs.slice().sort((a: number, b: number) => a - b).join(','), '節點兄弟順序應與可見順序一致');
    }));

    suite.test('篩選只隱藏：篩掉的列留著但 active=false，列表與 hasRendered 都不含它', () => run(async ({ panel, built, generals }) => {
        await panel.show(generals, 'all');
        const enemy = generals.find((g: any) => g.faction === 'enemy');
        const player = generals.find((g: any) => g.faction === 'player');
        built.length = 0;
        await panel.show(generals, 'player');
        assert.equals(0, built.length, '篩選不應新建列');
        assert.isFalse(panel.hasRenderedGeneralById(enemy.id), '被篩掉的武將不算已渲染');
        assert.isTrue(panel.hasRenderedGeneralById(player.id), '可見武將仍算已渲染');
        assert.isFalse(panel._renderedRowsByGeneralId.get(enemy.id).active, '被篩掉的列應隱藏');
        assert.isTrue(panel._renderedRowsByGeneralId.get(enemy.id).parent !== null, '被篩掉的列不銷毀');
        assert.isFalse(panel._avatarRows.some((e: any) => e.generalId === enemy.id), '隱藏列不在可見列表');
        await panel.show(generals, 'all');
        assert.isTrue(panel._renderedRowsByGeneralId.get(enemy.id).active, '再次全部顯示時列恢復');
    }));

    suite.test('連點刷新：同時觸發三次也不會重複建列', () => run(async ({ panel, built, generals }) => {
        await panel.show(generals.slice(0, 2));
        const before = built.length;
        await Promise.all([panel.show(generals), panel._repopulate(), panel._repopulate()]);
        assert.equals(generals.length - 2, built.length - before, '只建新增的列');
        assert.equals(generals.length, panel._avatarRows.length);
    }));

    suite.test('新 id 才建列：加入一位武將只建 1 列', () => run(async ({ panel, built, generals }) => {
        await panel.show(generals.slice(0, 4));
        built.length = 0;
        await panel.show(generals);
        assert.equals(1, built.length, '只有新 id 建列');
        assert.equals(5, panel._renderedRowsByGeneralId.size, '列數應為 5');
    }));

    suite.test('消失的 id 銷毀：移除一位武將，該列離開節點樹且不再被索引', () => run(async ({ panel, generals }) => {
        await panel.show(generals);
        const gone = panel._renderedRowsByGeneralId.get(generals[1].id);
        await panel.show(generals.filter((_: any, i: number) => i !== 1));
        assert.isTrue(gone.parent === null, '消失的列應已銷毀（離開節點樹）');
        assert.isFalse(panel._renderedRowsByGeneralId.has(generals[1].id), '消失的 id 不應再被索引');
        assert.equals(4, panel._avatarRows.length, '可見列數應為 4');
    }));

    suite.test('重用的列重綁資料與點擊：改名後標籤更新，點擊交給新的武將物件', () => run(async ({ panel, generals, picked }) => {
        await panel.show(generals);
        const row = panel._renderedRowsByGeneralId.get(generals[0].id);
        const updated = { ...generals[0], name: '改名後武將' };
        const next = [updated, ...generals.slice(1)];
        await panel.show(next);
        assert.isTrue(panel._renderedRowsByGeneralId.get(updated.id) === row, '列應沿用');
        assert.equals('改名後武將', panel._getRowLabel(row, 'Name')?.string, '標籤應重綁為新資料');
        row.__emit(env().Button.EventType.CLICK);
        assert.isTrue(picked.value === updated, '點擊應交給新的武將物件');
    }));

    suite.test('重用的列頭像狀態：被篩掉時釋放已請求的頭像，回來時 requested 重置', () => run(async ({ panel, generals }) => {
        await panel.show(generals);
        const enemyEntry = panel._avatarRows.find((e: any) => e.generalId === generals.find((g: any) => g.faction === 'enemy').id);
        enemyEntry.requested = true;
        await panel.show(generals, 'player');
        const hidden = panel._renderedRowsByGeneralId.get(enemyEntry.generalId);
        assert.isFalse(hidden.active, '篩掉的列應隱藏');
        assert.isFalse(enemyEntry.requested, '篩掉的列應釋放頭像請求');
    }));

    return suite;
}

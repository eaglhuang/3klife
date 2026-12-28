/**
 * GeneralRosterChipFilter — 名冊篩選鈕列（旗標預設關）
 *
 * - 純邏輯：計數與篩選只挑列、不改順序；判定借用既有狀態（GeneralRosterFilter.ts）。
 * - 真的 GeneralListComposite：快速連點篩選鈕不產生重複列；切換篩選後排序不變；旗標關閉時不建篩選列。
 * services().session 只在本檔內換成 Object.create(原 session) 加覆寫，測完還原。
 */
import * as fs from 'fs';
import * as path from 'path';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    filterRosterByChip, rosterChipCounts, rosterChipSlots, rosterFactsOf, ROSTER_CHIP_FILTER_DEFAULT_ON,
    type RosterChipFacts, type RosterChipId, type RosterFactsSource,
} from '../assets/scripts/ui/core/GeneralRosterFilter';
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
        // ResourceManager 重試後會走這條；少了它，計時器會在測試結束後丟例外，中斷整組測試
        { assetManager: { loadAny: (...args: any[]) => { args[args.length - 1](new Error('測試環境不載資源')); } } },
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

/** 測試用的既有狀態：每位武將的判定由 id 決定，型別對應 RosterFactsSource */
function fakeSource(table: Record<string, Partial<RosterChipFacts>>): RosterFactsSource {
    const facts = (id: string): RosterChipFacts => ({ sortieEligible: false, academyOrMission: false, payrollBadge: false, tallySlotEmpty: false, ...table[id] });
    return {
        checkSortieDeployable: (id) => ({ eligible: facts(id).sortieEligible }),
        isAcademyStudent: (id) => facts(id).academyOrMission,
        occupiedGeneralIds: () => new Set<string>(),
        hallBusyGeneralIds: () => [],
        payrollPayees: Object.keys(table).filter((id) => facts(id).payrollBadge).map((id) => ({ id, arrears: 2, warned: false, loyalty: 50 })),
        inventoryViews: { talismans: {} } as unknown as RosterFactsSource['inventoryViews'],
    };
}

async function run(body: (ctx: { panel: any; generals: any[]; session: any }) => Promise<void>): Promise<void> {
    const env = loadRoster();
    const restore = patchNodeOrdering(env.cc.Node);
    const s = env.services();
    const savedLoad = s.resource.loadJson;
    const savedSession = s.session;
    try {
        s.resource.loadJson = async (p: string) => JSON.parse(fs.readFileSync(path.join(resources, `${p}.json`), 'utf8'));
        s.resource.loadSpriteFrame = async () => null;
        env.orientation.peekOrientation = () => 'landscape';

        const parent = new env.cc.Node('Canvas');
        parent.addComponent(env.cc.UITransform).setContentSize(2400, 1080);
        const node = new env.cc.Node('GeneralList');
        parent.addChild(node);
        const panel = node.addComponent(env.GeneralListComposite);
        panel.chipFilterEnabled = true;

        const raw = JSON.parse(fs.readFileSync(path.join(resources, 'data/generals.json'), 'utf8')).slice(0, 6);
        const ages = [30, 10, 50, 20, 40, 60];
        const generals = raw.map((g: any, i: number) => ({ ...g, age: ages[i], faction: 'player' }));
        const table: Record<string, Partial<RosterChipFacts>> = {
            [generals[0].id]: { sortieEligible: true },
            [generals[1].id]: { sortieEligible: true, academyOrMission: true },
            [generals[2].id]: { payrollBadge: true },
            [generals[3].id]: { tallySlotEmpty: true, sortieEligible: true },
            [generals[4].id]: { academyOrMission: true },
        };
        // 篩選判定換成測試表；其他 session 成員沿用原本的物件
        const double = Object.create(savedSession);
        for (const [key, value] of Object.entries(fakeSource(table))) {
            Object.defineProperty(double, key, { value, configurable: true, writable: true, enumerable: true });
        }
        s.session = double;

        await body({ panel, generals, session: s.session });
    } finally {
        s.session = savedSession;
        s.resource.loadJson = savedLoad;
        restore();
    }
}

const idsOf = (list: readonly { id: string }[]) => list.map((g) => g.id).join(',');
/** 等點篩選鈕排進的重繪全部做完 */
const redrawn = async (panel: any): Promise<void> => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await panel._repopulateTail;
};
const visibleIds = (panel: any) => panel._avatarRows.map((e: any) => e.generalId).join(',');

export function createGeneralRosterChipFilterSuite(): TestSuite {
    const suite = new TestSuite('GeneralRosterChipFilter（名冊篩選鈕列）');

    suite.test('旗標預設關閉', () => {
        assert.isFalse(ROSTER_CHIP_FILTER_DEFAULT_ON, '篩選鈕列預設應關閉');
    });

    suite.test('計數：每顆鈕只算符合的人，「全部」等於整批人數', () => {
        const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
        const facts: Record<string, RosterChipFacts> = {
            a: { sortieEligible: true, academyOrMission: false, payrollBadge: true, tallySlotEmpty: false },
            b: { sortieEligible: true, academyOrMission: true, payrollBadge: false, tallySlotEmpty: true },
            c: { sortieEligible: false, academyOrMission: false, payrollBadge: false, tallySlotEmpty: false },
        };
        const counts = rosterChipCounts(list, (g) => facts[g.id]);
        assert.equals(3, counts.all, '全部');
        assert.equals(2, counts.sortie, '可出戰');
        assert.equals(1, counts.academyOrMission, '學府中或有任務');
        assert.equals(1, counts.arrearsOrLeaving, '欠薪或快離職');
        assert.equals(1, counts.emptyTally, '有空格沒裝虎符');
    });

    suite.test('篩選只挑列、保留輸入順序（不在這裡重排）', () => {
        const list = [{ id: 'x' }, { id: 'y' }, { id: 'z' }];
        const picked = filterRosterByChip(list, 'sortie', (g) => ({
            sortieEligible: g.id !== 'y', academyOrMission: false, payrollBadge: false, tallySlotEmpty: false,
        }));
        assert.equals('x,z', idsOf(picked), '保留原順序');
        assert.equals('x,y,z', idsOf(filterRosterByChip(list, 'all', () => ({ sortieEligible: false, academyOrMission: false, payrollBadge: false, tallySlotEmpty: false }))));
    });

    suite.test('既有狀態借用：欠薪鈕以 payee 判定；缺設定時不命中', () => {
        const source = fakeSource({ p: { payrollBadge: true } });
        const noRules = rosterFactsOf(source, null);
        assert.isFalse(noRules('p').payrollBadge, '缺設定時欠薪鈕不命中');
        const sortie = rosterFactsOf(source, null)('p');
        assert.isFalse(sortie.sortieEligible, '可出戰沿用 checkSortieDeployable');
        assert.isTrue(rosterFactsOf(fakeSource({ q: { tallySlotEmpty: true } }), null)('q').tallySlotEmpty, '虎符空格沿用 equippedTalismanSlot');
    });

    suite.test('忙碌中：派遣算忙碌；母國開戰只是扣過心情的記號，不算忙碌', () => {
        const kinds: Record<string, string> = { a: 'mercenary', b: 'homeWar' };
        const source = { ...fakeSource({ a: {}, b: {}, c: {} }), occupancyHost: { service: { query: (id: string) => (kinds[id] ? [{ kind: kinds[id] }] : []) } } };
        const facts = rosterFactsOf(source as never, null);
        assert.equals('true,false,false', ['a', 'b', 'c'].map((id) => facts(id).academyOrMission).join(','));
    });

    suite.test('篩選列切分：寬度平均、中心對稱', () => {
        const slots = rosterChipSlots(500, 5, 0);
        assert.equals(5, slots.length, '5 顆');
        assert.equals(100, slots[0].width, '每顆寬度');
        assert.equals(-200, slots[0].x, '第一顆中心');
        assert.equals(200, slots[4].x, '最後一顆中心');
    });

    suite.test('快速連點篩選鈕：沒有重複列，列數等於可見人數', () => run(async ({ panel, generals }) => {
        await panel.show(generals);
        const chips: RosterChipId[] = ['sortie', 'academyOrMission', 'all', 'emptyTally', 'sortie', 'arrearsOrLeaving', 'sortie'];
        for (let round = 0; round < 3; round++) {
            for (const chip of chips) panel._selectRosterChip(chip);
            await redrawn(panel);
        }
        await redrawn(panel);
        const content = panel.node.getChildByPath(panel._mainPath('MainContainer/ListPanel/DataList/view/Content'));
        const nodes: unknown[] = content.children;
        assert.equals(new Set(nodes).size, nodes.length, '內容節點不應有重複節點');
        assert.equals(generals.length, panel._renderedRowsByGeneralId.size, '每位武將只對應一列');
        assert.isTrue(panel._avatarRows.every((e: any) => new Set(panel._avatarRows.map((x: any) => x.generalId)).has(e.generalId)), '可見列不重複');
        const expected = [generals[0], generals[1], generals[3]].map((g: any) => g.id).sort().join(',');
        assert.equals(expected, visibleIds(panel).split(',').sort().join(','), '最後選「可出戰」時只顯示可出戰的人');
    }));

    suite.test('切換篩選後排序不變：依年齡升冪，篩選前後同一順序', () => run(async ({ panel, generals }) => {
        await panel.show(generals);
        panel._sortKey = 'age';
        panel._sortAsc = true;
        await panel._repopulate();
        const sortedAll = generals.slice().sort((a: any, b: any) => a.age - b.age).map((g: any) => g.id);
        assert.equals(sortedAll.join(','), visibleIds(panel), '全部時依年齡升冪');

        panel._selectRosterChip('sortie');
        await redrawn(panel);
        const sortieIds = [generals[0].id, generals[1].id, generals[3].id];
        const sortieExpected = sortedAll.filter((id: string) => sortieIds.includes(id));
        assert.equals(sortieExpected.join(','), visibleIds(panel), `可出戰時仍依年齡升冪 got=${visibleIds(panel)} want=${sortieExpected.join(',')} ages=${generals.map((g: any) => g.age).join(',')}`);

        panel._selectRosterChip('all');
        await redrawn(panel);
        assert.equals(sortedAll.join(','), visibleIds(panel), '切回全部後順序與原先相同');
    }));

    suite.test('重繪失敗一次之後，篩選鈕仍然有反應', () => run(async ({ panel, generals }) => {
        await panel.show(generals);
        const real = panel._repopulateNow;
        panel._repopulateNow = () => Promise.reject(new Error('redraw failed'));
        panel._selectRosterChip('emptyTally');
        await redrawn(panel);
        panel._repopulateNow = real;
        panel._selectRosterChip('sortie');
        await redrawn(panel);
        assert.equals(3, panel._avatarRows.length, '失敗後再點仍會重繪成可出戰的三人');
    }));

    suite.test('旗標關閉：不建篩選列，名冊與原本一樣全部顯示', () => run(async ({ panel, generals }) => {
        panel.chipFilterEnabled = false;
        await panel.show(generals);
        assert.isTrue(panel._rosterChipRow === null, '關閉時不建篩選列');
        assert.equals(generals.length, panel._avatarRows.length, '全部列都可見');
    }));

    return suite;
}

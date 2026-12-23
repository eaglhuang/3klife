/** 季末演出地圖標記（PROG-2 journal-map-marks）：固定螢幕大小、一次一件、不重疊、清單時不留。 */
import { TestSuite, assert } from './TestRunner';
import type { MarkBox, SeasonParadeHost } from '../assets/scripts/ui/world/SeasonParadeLayer';

// 執行期預設的 cc 樁沒有節點生命週期：載入演出層時改用完整的 cc mock，載完還原
/* eslint-disable @typescript-eslint/no-var-requires */
const Module = require('module');
const cc = require('./cc.mock') as typeof import('./cc.mock');
const load = Module._load;
Module._load = function (this: unknown, request: string, ...rest: unknown[]) {
    return request === 'cc' ? cc : load.apply(this, [request, ...rest]);
};
let layerModule: typeof import('../assets/scripts/ui/world/SeasonParadeLayer');
// 整套跑時別的測試可能已用樁載入過同一批模組：先清掉專案模組的快取再載，載完把原快取放回
const cached: Record<string, unknown> = {};
for (const k of Object.keys(require.cache)) {
    if (/[\\/]assets[\\/]scripts[\\/]/.test(k)) { cached[k] = require.cache[k]; delete require.cache[k]; }
}
try { layerModule = require('../assets/scripts/ui/world/SeasonParadeLayer'); } finally {
    Module._load = load;
    for (const k of Object.keys(require.cache)) if (/[\\/]assets[\\/]scripts[\\/]/.test(k)) delete require.cache[k];
    Object.assign(require.cache, cached);
}
const { SeasonParadeLayer, clearY } = layerModule;
const { Node, UIOpacity } = cc;

/** cc mock 的 setScale／setPosition／active 是空的：暫時換成會記值的版本 */
function spy<T>(run: () => T): T {
    const proto = Node.prototype as unknown as Record<string, unknown>;
    const keys = ['setScale', 'setPosition', 'active'];
    const old = keys.map((k) => Object.getOwnPropertyDescriptor(proto, k)!);
    proto.setScale = function (this: { sx: number }, x: number) { this.sx = x; };
    proto.setPosition = function (this: { px: number; py: number }, x: number, y: number) { this.px = x; this.py = y; };
    Object.defineProperty(proto, 'active', {
        configurable: true,
        get(this: { on?: boolean }) { return this.on !== false; },
        set(this: { on?: boolean }, v: boolean) { this.on = v; },
    });
    try { return run(); } finally { keys.forEach((k, i) => Object.defineProperty(proto, k, old[i])); }
}

type N = InstanceType<typeof cc.Node> & { sx: number; px: number; py: number };

function setup(W: number, H: number, upt: number) {
    const view = { scale: 1.5 };
    const content = new Node('content');
    const root = new Node('root');
    const cities: Record<string, { x: number; y: number }> = { a: { x: 0.5, y: 0.3 }, b: { x: 0.505, y: 0.302 }, c: { x: 0.7, y: 0.6 } };
    const host = {
        root, content, mapW: 1280, mapH: 960,
        geo: () => ({ cityPoint: (id: string) => cities[id], cityById: () => null }),
        mapScale: () => view.scale,
        unitsPerPt: () => upt,
        frame: () => ({ W, H, barH: 60, closeX: W / 2 - 30, closeY: H / 2 - 30, closeW: 40 }),
        owners: () => new Map(),
        centerOn: () => {}, panNow: () => ({ x: 0, y: 0 }), setShowing: () => {}, done: () => {}, resetView: () => {},
    } as unknown as SeasonParadeHost;
    const layer = new SeasonParadeLayer(host);
    const item = (eventId: string, from: string | undefined, to: string) => ({ eventId, from, to, type: 'attack', lord: '', tribe: false, text: eventId });
    const inner = layer as unknown as Record<string, any>;
    inner._parade = {
        items: [item('e1', 'a', 'b'), item('e2', undefined, 'c')],
        groups: [{ lord: '', tribe: false, indexes: [0, 1] }], steps: [[0, 1]], stepSec: 4, reveals: [],
    };
    inner._build();
    inner._enterStep(0);
    const world = () => content.children.find((n) => n.name === 'season_parade_world') as N;
    const shown = () => world().children.filter((n) => n.active && /^(event_|city_)/.test(n.name)) as N[];
    return { layer, inner, view, world, shown };
}

export function createSeasonParadeMarksSuite(): TestSuite {
    const s = new TestSuite('SeasonParadeMarks');
    s.test('各畫面與鏡頭倍率：名牌高 ≤5%、字章 ≤7%、淨縮放 1', () => spy(() => {
        for (const [W, H, upt] of [[1280, 720, 1.85], [720, 1560, 1.85], [1280, 720, 8]]) {
            const t = setup(W, H, upt);
            for (const scale of [0.2, 0.5, 1, 1.5, 4]) {
                t.view.scale = scale; // 不重建，只跑一幀
                t.inner._animate();
                const u: number = t.inner._markUnit();
                assert.isTrue((18 * u) / H <= 0.05 + 1e-9, 'tag height');
                assert.isTrue((24 * u) / H <= 0.07, 'seal height');
                const tags = t.shown().filter((n) => n.name.startsWith('city_'));
                const seal = t.shown().find((n) => n.name.startsWith('event_'))!.children.find((n) => n.name === 'mover') as N;
                for (const n of [...tags, seal]) assert.isTrue(Math.abs(n.sx * scale - 1) < 1e-9, 'net scale');
            }
        }
    }));
    s.test('一次一件、淡出、清單不留、重看、關閉', () => spy(() => {
        const t = setup(1280, 720, 1.85);
        const names = () => t.shown().map((n) => n.name).sort().join();
        assert.equals(names(), 'city_a,city_b,event_e1');
        t.layer.update(1.85); // 第一件快結束
        const op = t.shown()[0].getComponent(UIOpacity)!.opacity;
        t.layer.update(0.001);
        assert.isTrue(t.shown()[0].getComponent(UIOpacity)!.opacity < op || op < 255, 'fade out');
        t.layer.update(0.3);
        assert.equals(names(), 'city_c,event_e2');
        t.layer.update(5); // 步驟走完 → 清單
        assert.equals(names(), '');
        t.layer.update(0.1);
        assert.equals(names(), '');
        t.inner._listing = false;
        t.inner._enterStep(0); // 重看按鈕做的事
        assert.equals(names(), 'city_a,city_b,event_e1');
        t.layer.stop();
        assert.isTrue(!t.world(), 'world removed');
    }));
    s.test('說明泡泡與易主通知：各倍率淨縮放 1、互不重疊、清單時收掉', () => spy(() => {
        const t = setup(1280, 720, 1.85);
        const flip = { provinceId: 'p1', from: 'a', to: 'c' } as never;
        const bubbles = () => t.world().children.filter((n) => n.active && n.name === 'bubble') as N[];
        const notes = () => t.world().children.filter((n) => n.active && n.name === 'province_notice') as N[];
        for (const scale of [0.2, 0.5, 1, 4]) {
            t.view.scale = scale;
            t.layer.noteProvinceFlip(flip, 'P', 0, 0);
            t.inner._drawNotices();
            t.inner._animate();
            const b = bubbles();
            const ns = notes();
            assert.equals(b.length, 1, 'bubble shown');
            assert.equals(ns.length, 1, 'notice shown');
            for (const n of [...b, ...ns]) assert.isTrue(Math.abs(n.sx * scale - 1) < 1e-9, 'net scale');
            // 通知不壓到泡泡（內容座標；寬高已乘設計單位，故除以倍率）
            const box = t.inner._bubbleBox;
            const half = t.inner._notices[0].w / (2 * scale);
            const hh = (30 / 2) * t.inner._markUnit() / scale;
            const px = ns[0].px;
            const py = ns[0].py;
            const hit = px + half > box.x0 && px - half < box.x1 && py + hh > box.y0 && py - hh < box.y1;
            assert.isTrue(!hit, 'notice clear of bubble');
            t.inner._clearNotices();
        }
        t.layer.update(0); // 倍率變了：先重建
        t.layer.noteProvinceFlip(flip, 'P', 0, 0);
        t.inner._drawNotices();
        t.layer.update(5); // 步驟走完 → 清單
        assert.isTrue(t.inner._bubble === null && t.inner._bubbleAt === null && t.inner._bubbleBox === null, 'bubble gone on list');
        assert.equals(t.inner._notices.length, 0, 'notice gone on list');
    }));
    s.test('名牌與字章互不重疊', () => spy(() => {
        const t = setup(1280, 720, 1.85);
        const [p, q] = t.shown().filter((n) => n.name.startsWith('city_'));
        const m = t.inner._markUnit() / t.view.scale;
        assert.isTrue(Math.abs(p.py - q.py) >= 18 * m || Math.abs(p.px - q.px) >= 40 * m, 'tags apart');
        const box: MarkBox = { x: 0, y: 0, w: 10, h: 10 };
        const placed = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 11, w: 10, h: 10 }];
        assert.equals(clearY(box, placed, 1, 1), 22);
    }));
    return s;
}

/**
 * LifeMarketMapDispose — 市集地圖離場（返回全城圖、回大廳）時，子節點已先銷毀也不可丟例外
 * 測試樁不支援真的銷毀流程，所以只建立 onDestroy 會用到的欄位；碰到已銷毀的節點就丟例外。
 */
import { TestSuite, assert } from './TestRunner';
import { input } from 'cc';

// cc 型別替身沒有觸控細項（getID、propagationStopped 等），用 require 載入，免得把畫面檔拉進型別檢查
type Disposable = { prototype: object };
const { LifeCityQHeadLayer } = require('../assets/scripts/ui/life/cocos/LifeCityQHeadLayer') as { LifeCityQHeadLayer: Disposable };
const { LifeMarketMapView } = require('../assets/scripts/ui/life/cocos/LifeMarketMapView') as { LifeMarketMapView: Disposable };

/** 已銷毀的節點或元件：除了 isValid，碰什麼都丟例外 */
function dead(): unknown {
    const boom = (): never => { throw new TypeError("Cannot read properties of null (reading 'length')"); };
    return new Proxy({}, { get: (_t, k) => (k === 'isValid' ? false : boom()), set: boom });
}

function counted(): { tex: { decRef(): void }; res: { dispose(): void }; frame: { destroy(): void }; count: { tex: number; frame: number } } {
    const count = { tex: 0, frame: 0 };
    return { tex: { decRef: () => { count.tex++; } }, res: { dispose: () => { count.tex++; } }, frame: { destroy: () => { count.frame++; } }, count };
}

export function createLifeMarketMapDisposeSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketMapDispose（市集地圖離場時節點已銷毀）');

    suite.test('地圖層：圖片節點已銷毀時不碰它、不丟例外，貼圖只還一次', () => {
        const { res, frame, count } = counted();
        const live = { isValid: true, spriteFrame: {} as unknown };
        const view = Object.create(LifeMarketMapView.prototype) as { onDestroy(): void };
        Object.assign(view, { node: dead(), world: dead(), people: dead(), sprites: [dead(), live], frames: [frame], res });
        view.onDestroy();
        assert.equals(null, live.spriteFrame, '還活著的圖要先拆');
        view.onDestroy();
        assert.equals('1,1', `${count.tex},${count.frame}`, '重複呼叫也只還一次');
    });

    suite.test('小人層：頭像節點已銷毀時不碰它、不丟例外，貼圖只還一次，全域觸控監聽全部拆掉', () => {
        const off: string[] = [];
        const bus = input as unknown as { off?: unknown };
        const real = bus.off;
        bus.off = (type: string) => { off.push(String(type)); };
        const { tex, frame, count } = counted();
        try {
            const layer = Object.create(LifeCityQHeadLayer.prototype) as { onDestroy(): void };
            const heads = new Map([['a', { root: dead(), img: dead() }], ['b', { root: dead(), img: null }]]);
            Object.assign(layer, { node: dead(), signNode: dead(), calm: dead(), heads, frames: [frame], textures: [tex] });
            layer.onDestroy();
            assert.equals(3, off.length, '三個全域監聽都要拆');
            layer.onDestroy();
        } finally {
            bus.off = real;
        }
        assert.equals('1,1', `${count.tex},${count.frame}`, '重複呼叫也只還一次');
    });

    return suite;
}

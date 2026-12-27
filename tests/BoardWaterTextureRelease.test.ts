// @spec-source → 資源盤點：水攻水面圖約 16MB 打完一場不放
import { assert, TestSuite } from './TestRunner';

export function createBoardWaterTextureReleaseSuite(): TestSuite {
    const suite = new TestSuite('水攻水面圖借還');

    /** 假範圍＋假 director：AFTER_DRAW 由測試手動推 */
    const rig = () => {
        const cc = require('cc');
        const services = require('../assets/scripts/core/managers/ServiceLoader').services();
        const BoardRenderer = require('../assets/scripts/battle/views/BoardRenderer').BoardRenderer;
        const saved = { resource: Object.getOwnPropertyDescriptor(services, 'resource'), director: cc.director, Director: cc.Director };
        const frames: Array<() => void> = [];
        const log: string[] = [];
        cc.director = { on: (_e: string, f: () => void) => frames.push(f), off: (_e: string, f: () => void) => frames.splice(frames.indexOf(f), 1) };
        cc.Director = { EVENT_AFTER_DRAW: 'after-draw' };
        const scope = { load: async (path: string, kind: string) => { log.push(`load ${path} ${kind}`); return { asset: 'tex' }; }, dispose: () => log.push('dispose') };
        Object.defineProperty(services, 'resource', { configurable: true, value: { scope: () => { log.push('scope'); return scope; } } });
        const board = Object.create(BoardRenderer.prototype) as any;
        board.waterRes = null;
        board.waterResClosed = false;
        return {
            board, log,
            draw: () => frames.slice().forEach((f) => f()),
            done: () => {
                cc.director = saved.director; cc.Director = saved.Director;
                if (saved.resource) Object.defineProperty(services, 'resource', saved.resource); else delete (services as any).resource;
            },
        };
    };

    suite.test('借一次、離場後隔一幀才歸還', async () => {
        const r = rig();
        try {
            assert.equals('tex', await r.board.loadResourceTexture('textures/bg_water'));
            r.board.releaseWaterTexture();
            r.draw();
            assert.equals('scope,load textures/bg_water texture', r.log.join(), '下一幀材質還可能在畫');
            r.draw();
            r.draw();
            assert.equals('scope,load textures/bg_water texture,dispose', r.log.join());
        } finally { r.done(); }
    });

    suite.test('離場後才輪到載圖：不再開範圍', async () => {
        const r = rig();
        try {
            r.board.releaseWaterTexture();
            assert.equals(null, await r.board.loadResourceTexture('textures/bg_water'));
            assert.equals('', r.log.join());
        } finally { r.done(); }
    });

    suite.test('離場：兩個水波材質跟著銷毀，且排在貼圖歸還前面', () => {
        const r = rig();
        try {
            const material = (name: string) => ({ isValid: true, destroy: () => r.log.push(name) });
            Object.assign(r.board, {
                unsubReduceMotion: null, unschedule: () => undefined, clearActiveImpactFx: () => undefined,
                tileBuffFxViews: new Map(), cellNodes: new Map(), boardRoot: null, ownedCellMaterials: new Set(), staleCellMaterials: [], sceneAssets: [],
                floodRippleFillMaterial: material('base'), floodRippleAccentFillMaterial: material('accent'),
                vfxRefs: { close: () => undefined }, waterRes: { dispose: () => r.log.push('dispose') },
            });
            r.board.onDestroy();
            r.draw();
            r.draw();
            assert.equals('base,accent,dispose', r.log.join());
        } finally { r.done(); }
    });

    return suite;
}

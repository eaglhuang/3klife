// @spec-source → 寶頁底圖（約 5.7MB）離開後歸還
import { assert, TestSuite } from './TestRunner';

export function createGearPageSkinReleaseSuite(): TestSuite {
    const suite = new TestSuite('寶頁底圖歸還');

    suite.test('切進寶頁借圖，關頁 20 秒後關掉範圍；20 秒內回來不重借', async () => {
        const cc = require('cc');
        const svc = require('../assets/scripts/core/managers/ServiceLoader').services();
        const { syncGearPageSkin, dropGearPageSkin, GEAR_PAGE_KEEP_MS } = require('../assets/scripts/ui/general-detail/GearPageDs3Skin');
        const keep = { view: cc.view, resource: Object.getOwnPropertyDescriptor(svc, 'resource'), set: global.setTimeout, clear: global.clearTimeout };
        const pending: Array<{ fn: () => void; ms: number }> = [];
        let opened = 0, disposed = 0, loads = 0;
        cc.view = { getVisibleSize: () => ({ width: 2337, height: 1080 }) };
        Object.defineProperty(svc, 'resource', { configurable: true, value: { scope: () => {
            opened++;
            const scope = { disposed: false, load: () => { loads++; return Promise.resolve({ asset: {} }); }, dispose: () => { scope.disposed = true; disposed++; } };
            return scope;
        } } });
        (global as any).setTimeout = (fn: () => void, ms: number) => pending.push({ fn, ms });
        (global as any).clearTimeout = (id: number) => { if (id) pending[id - 1].fn = () => undefined; };
        try {
            const root = { isValid: true, name: 'r', children: [], getComponentInChildren: () => null } as any;
            syncGearPageSkin(root, 'Equip');
            const first = loads;
            assert.isTrue(first >= 2, '底圖與外框要借');
            dropGearPageSkin(root);
            assert.equals(GEAR_PAGE_KEEP_MS, pending[pending.length - 1].ms);
            syncGearPageSkin(root, 'Equip');
            pending.forEach((t) => t.fn());
            assert.equals(0, disposed, '回來了就取消歸還');
            assert.equals(first, loads);
            syncGearPageSkin(root, 'Overview');
            pending.forEach((t) => t.fn());
            assert.equals(1, disposed, '離開寶頁後歸還');
            syncGearPageSkin(root, 'Equip');
            assert.equals(2, opened, '再進來重新借');
            dropGearPageSkin(root);
            pending.forEach((t) => t.fn());
        } finally {
            global.setTimeout = keep.set; global.clearTimeout = keep.clear; cc.view = keep.view;
            if (keep.resource) Object.defineProperty(svc, 'resource', keep.resource); else delete (svc as any).resource;
        }
    });

    return suite;
}

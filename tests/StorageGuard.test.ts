// @spec-source → 存檔失敗要讓玩家知道 ③④（cloud/D-quality save-size-and-quota）
import { sys } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { warnVolatileSaveOnce } from '../assets/scripts/ui/components/VolatileSaveNotice';
import { saveFirstVisitHint } from '../assets/scripts/ui/life/LifeFirstVisitHint';
import { workTutorialRead, workTutorialWrite } from '../assets/scripts/core/api/clientstorage/WorkTutorialStorage';

const fail = (name: string) => (): never => { throw Object.assign(new Error(name), { name }); };
const broken = { getItem: fail('SecurityError'), setItem: fail('QuotaExceededError'), removeItem: fail('SecurityError') };

function withBrokenStorage(run: () => void): void {
    const host = sys as unknown as { localStorage: unknown };
    const before = host.localStorage;
    host.localStorage = broken;
    try { run(); } finally { host.localStorage = before; }
}

export function createStorageGuardSuite(): TestSuite {
    const suite = new TestSuite('StorageGuard 本機儲存壞掉不當機');

    suite.test('初訪提示、打工示範旗標、抽卡開關、裝置代號：丟錯都接住', () => withBrokenStorage(() => {
        saveFirstVisitHint(broken, { seen: true, step: 1 });
        assert.equals(null, workTutorialRead('k'));
        workTutorialWrite('k', '1');
        const { LocalGachaService } = require('../assets/scripts/core/services/LocalGachaService');
        const gacha: any = Object.create(LocalGachaService.prototype);
        assert.equals(false, gacha.isDevAutoTopUpEnabled());
        gacha.setDevAutoTopUpEnabled(true);
        assert.equals(true, gacha._loadSinglePlayerModeEnabled());
        gacha._singlePlayerModeEnabled = false;
        gacha._persistSinglePlayerModeEnabled();
        const { SyncManager } = require('../assets/scripts/core/systems/SyncManager');
        const sync: any = Object.create(SyncManager.prototype);
        sync.DEVICE_KEY = 'd';
        sync.LEGACY_STORAGE_KEY = 'l';
        sync.initDeviceId();
        assert.isTrue(String(sync.deviceId).startsWith('DEV_'));
        assert.equals(0, sync.loadLegacyActions().length);
    }));

    suite.test('名冊讀不到不丟錯', () => withBrokenStorage(() => {
        const path = require.resolve('../assets/scripts/core/services/PlayerRosterService');
        const cached = require.cache[path];
        delete require.cache[path];
        try {
            const { PlayerRosterService } = require(path);
            assert.equals(0, PlayerRosterService.getAll().length);
        } finally { require.cache[path] = cached; }
    }));

    suite.test('沒有可保存的後端：提示一次；QA 暫時狀態不提示', () => {
        const loader = services() as any;
        const before = { volatile: loader._volatileSave, ephemeral: loader.ephemeralStorage };
        let shown = 0;
        const show = (() => { shown += 1; return null; }) as never;
        const host = { isValid: true } as never;
        try {
            loader.ephemeralStorage = false;
            loader._volatileSave = false;
            loader.createSaveStorageAdapter(); // node 沒有 indexedDB
            assert.isTrue(loader.saveNotPersistent);
            loader.ephemeralStorage = true;
            warnVolatileSaveOnce(host, show);
            assert.equals(0, shown);
            loader.ephemeralStorage = false;
            warnVolatileSaveOnce(host, show);
            warnVolatileSaveOnce(host, show);
            assert.equals(1, shown);
        } finally { loader._volatileSave = before.volatile; loader.ephemeralStorage = before.ephemeral; }
    });

    return suite;
}

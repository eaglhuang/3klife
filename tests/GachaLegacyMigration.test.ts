/**
 * GachaLegacyMigration.test.ts — 轉蛋錢包與保底的舊 localStorage 一次性遷移（PROG-2-11173）
 *
 * 覆蓋：舊錢包／舊保底遷入存檔後清除舊鍵；存檔已有資料時不讀舊鍵；遷移後扣款只寫存檔、不再寫 localStorage。
 *
 * Unity 對照：像 PlayerPrefs 舊資料在第一次開檔時搬進 ScriptableObject 存檔，之後只認存檔欄位。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalGachaService, type GachaSaveStore, type LocalGachaWalletSnapshot } from '../assets/scripts/core/services/LocalGachaService';
import { LEGACY_GACHA_PITY_KEY, LEGACY_GACHA_WALLET_KEY } from '../assets/scripts/core/api/clientstorage/GachaLegacyStorage';
import type { GachaPityBook } from '../assets/scripts/core/systems/GachaDraw';
import { sys } from 'cc';

interface MemoryStore {
    store: GachaSaveStore;
    pity: GachaPityBook | null;
    wallet: Partial<LocalGachaWalletSnapshot> | null;
}

function memoryStore(initialPity: GachaPityBook | null, initialWallet: Partial<LocalGachaWalletSnapshot> | null): MemoryStore {
    const state: MemoryStore = { store: null as unknown as GachaSaveStore, pity: initialPity, wallet: initialWallet };
    state.store = {
        readPity: () => state.pity,
        writePity: (book) => { state.pity = JSON.parse(JSON.stringify(book)) as GachaPityBook; },
        readWallet: () => state.wallet,
        writeWallet: (wallet) => { state.wallet = { ...wallet }; },
    };
    return state;
}

function legacyWallet(gems: number): string {
    return JSON.stringify({ gems, gold: 10, tickets: 2, bronze: 0, oracle: 0, mentorTickets: 0, scorePoints: 0 });
}

function resetLocalStorage(): void {
    sys.localStorage.clear();
}

export function createGachaLegacyMigrationSuite(): TestSuite {
    const suite = new TestSuite('GachaLegacyMigration (轉蛋舊 localStorage 遷移 PROG-2-11173)');

    suite.test('舊錢包遷入存檔：讀到的餘額來自舊鍵，寫入存檔後清除舊鍵', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_WALLET_KEY, legacyWallet(777));
        const mem = memoryStore(null, null);
        const svc = new LocalGachaService(mem.store, () => 0.5);

        assert.equals(777, svc.getCurrencyAmount('gems'));
        assert.isTrue(mem.wallet !== null);
        assert.equals(777, mem.wallet?.gems ?? -1);
        assert.isTrue(sys.localStorage.getItem(LEGACY_GACHA_WALLET_KEY) === null, '舊錢包鍵應已清除');
    });

    suite.test('遷移後不再讀舊鍵：舊鍵被改寫，新的服務實例仍只認存檔', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_WALLET_KEY, legacyWallet(777));
        const mem = memoryStore(null, null);
        new LocalGachaService(mem.store, () => 0.5).getCurrencyAmount('gems');

        sys.localStorage.setItem(LEGACY_GACHA_WALLET_KEY, legacyWallet(1));
        const again = new LocalGachaService(mem.store, () => 0.5);
        assert.equals(777, again.getCurrencyAmount('gems'));
    });

    suite.test('存檔已有錢包時忽略舊鍵，且不清除舊鍵', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_WALLET_KEY, legacyWallet(1));
        const mem = memoryStore(null, { gems: 500, gold: 0, tickets: 0, bronze: 0, oracle: 0, mentorTickets: 0, scorePoints: 0 });
        const svc = new LocalGachaService(mem.store, () => 0.5);

        assert.equals(500, svc.getCurrencyAmount('gems'));
        assert.isTrue(sys.localStorage.getItem(LEGACY_GACHA_WALLET_KEY) !== null, '存檔已有資料時不應動舊鍵');
    });

    suite.test('遷移後扣款只寫存檔，不寫 localStorage', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_WALLET_KEY, legacyWallet(777));
        const mem = memoryStore(null, null);
        const svc = new LocalGachaService(mem.store, () => 0.5);

        assert.isTrue(svc.spendCurrency('gems', 100));
        assert.equals(677, mem.wallet?.gems ?? -1);
        assert.isTrue(sys.localStorage.getItem(LEGACY_GACHA_WALLET_KEY) === null, '扣款不應把錢包寫回 localStorage');
    });

    suite.test('舊保底遷入存檔：讀到的保底來自舊鍵，寫入存檔後清除舊鍵', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_PITY_KEY, JSON.stringify({ HERO: { pullCount: 12, lastSsrPull: 3 } }));
        const mem = memoryStore(null, null);
        const svc = new LocalGachaService(mem.store, () => 0.5);

        assert.equals(12, svc.readPityBook().HERO?.pullCount ?? -1);
        assert.equals(12, mem.pity?.HERO?.pullCount ?? -1);
        assert.isTrue(sys.localStorage.getItem(LEGACY_GACHA_PITY_KEY) === null, '舊保底鍵應已清除');
    });

    suite.test('存檔已有保底時忽略舊保底鍵', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_PITY_KEY, JSON.stringify({ HERO: { pullCount: 99, lastSsrPull: 0 } }));
        const mem = memoryStore({ HERO: { pullCount: 4, lastSsrPull: 1 } }, null);
        const svc = new LocalGachaService(mem.store, () => 0.5);

        assert.equals(4, svc.readPityBook().HERO?.pullCount ?? -1);
        assert.isTrue(sys.localStorage.getItem(LEGACY_GACHA_PITY_KEY) !== null, '存檔已有資料時不應動舊保底鍵');
    });

    suite.test('舊鍵壞掉或不存在：回預設值、不寫存檔', () => {
        resetLocalStorage();
        sys.localStorage.setItem(LEGACY_GACHA_WALLET_KEY, '{壞掉');
        const mem = memoryStore(null, null);
        const svc = new LocalGachaService(mem.store, () => 0.5);

        assert.isTrue(svc.getCurrencyAmount('gems') >= 0);
        assert.isTrue(mem.wallet === null, '壞掉的舊鍵不應寫進存檔');
        assert.equals(0, Object.keys(svc.readPityBook()).length);
        assert.isTrue(mem.pity === null, '沒有舊保底時不應寫存檔');
    });

    return suite;
}

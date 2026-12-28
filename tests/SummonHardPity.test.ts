/**
 * 黃金召喚、召喚券 50 抽必出 SSR：走抽卡服務本體，兩種共用一本帳；畫面三處數字同源。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import { buildPoolDetailRows, summonRateRow } from '../assets/scripts/core/gacha/GachaButtonRules';
import { withFreshSingletons } from './CostCrashRig';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const BOOK = 'GENERAL_STANDARD_01';
const NEVER = { rng: () => 0.999 };

function people(): GeneralConfig[] {
    return Array.from({ length: 20 }, (_, i) => ({ id: `g${i}`, name: `n${i}`, faction: 'player', gender: '男', age: 30, rarityTier: i < 2 ? 'legendary' : i < 6 ? 'epic' : 'common' }) as unknown as GeneralConfig);
}

function service(start?: { pullCount: number }, on = true) {
    services().initialize();
    Object.defineProperty(services(), 'sync', { value: { pushAction: () => true }, configurable: true, writable: true });
    let pity: any = start ? { [BOOK]: start } : {};
    let wallet: any;
    let revision = 0;
    const svc = new LocalGachaService({
        readPity: () => pity, writePity: (b) => { pity = b; revision++; },
        readWallet: () => wallet, writeWallet: (w) => { wallet = w; revision++; },
        revision: () => revision, enroll: () => {}, batch: (fn) => fn(),
    }, () => 0.999);
    svc.setLimitedHardPity(on);
    svc.grantCurrency('gold', 1000000);
    svc.grantCurrency('tickets', 1000);
    svc.grantCurrency('bronze', 100000);
    return svc;
}

const ssrAt = (results: ReadonlyArray<{ rarityTier: string }>) => results.map((r, i) => (r.rarityTier === 'legendary' ? i + 1 : 0)).filter(Boolean).join();

export function createSummonHardPitySuite(): TestSuite {
    const suite = new TestSuite('SummonHardPity（黃金召喚、召喚券 50 抽必出 SSR）');

    suite.test('黃金與召喚券共用計數：49 抽沒出，第 50 抽必出，之後重新起算', () => withFreshSingletons(async () => {
        const svc = service();
        for (let i = 0; i < 25; i++) assert.equals('', ssrAt(await svc.performGoldSummon(1, people(), NEVER)));
        for (let i = 0; i < 24; i++) assert.equals('', ssrAt(await svc.performTicketSummon(1, people(), NEVER)));
        assert.equals(49, svc.summonPity()!.sinceSsr);
        assert.equals('1', ssrAt(await svc.performTicketSummon(1, people(), NEVER)));
        assert.equals(0, svc.summonPity()!.sinceSsr);
    }));

    suite.test('十連跨第 50 抽：只有那一張必出', () => withFreshSingletons(async () => {
        const svc = service({ pullCount: 45 });
        assert.equals('5', ssrAt(await svc.performGoldSummon(10, people(), NEVER)));
    }));

    suite.test('舊存檔超過 49 抽沒出：下一抽必出', () => withFreshSingletons(async () => {
        const svc = service({ pullCount: 120 });
        assert.equals('1', ssrAt(await svc.performGoldSummon(1, people(), NEVER)));
    }));

    suite.test('開關關著：不保底', () => withFreshSingletons(async () => {
        const svc = service({ pullCount: 120 }, false);
        assert.equals(null, svc.summonPity());
        assert.equals('', ssrAt(await svc.performGoldSummon(10, people(), NEVER)));
    }));

    suite.test('同一本帳的銅錢單機抽不套這個天井', () => withFreshSingletons(async () => {
        const svc = service({ pullCount: 120 });
        assert.equals('', ssrAt(await svc.performLocalGacha(BOOK, 1, 100, people(), NEVER, 'bronze')));
    }));

    suite.test('詳情列、機率表、進度行用同一組數字', () => withFreshSingletons(async () => {
        const svc = service({ pullCount: 12 });
        const p = svc.summonPity()!;
        const dto = { key: 'general', currencies: ['bronze'], singleCost: 1, tenCost: 10, rates: [], brief: '', pity: { label: 'SSR', current: 0, max: 90, destinyCurrent: 0, destinyMax: 200 }, summonPity: p } as any;
        const row = buildPoolDetailRows(dto, {}).find((r) => r.title === '黃金召喚／召喚券')!;
        assert.equals('第 50 抽必出 SSR，兩種共用、與上面的保底分開算；目前 12 / 50，再抽 38 次必出', row.detail);
        assert.contains(summonRateRow(p).detail, 'SSR 3%（含保底約 3.84%）');
        assert.contains(summonRateRow(p).detail, '第 50 抽必出 SSR');
    }));

    return suite;
}

/**
 * 單機限定池 SSR 天井（開關預設開）：關時逐抽相同；開時第 50 抽必出；舊存檔超過 50 的第一抽必出。
 */
import { assert, TestSuite } from './TestRunner';
import { drawGeneralOnce, type GachaPityState } from '../assets/scripts/core/systems/GachaDraw';
import { limitedHardPityEnabled } from '../assets/scripts/core/gacha/GachaRewardFlag';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import { withFreshSingletons } from './CostCrashRig';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const POOL = { ssrUp: ['u'], ssrOther: ['s1', 's2'], srUp: [], srOther: ['a', 'b'], rOther: ['r1', 'r2', 'r3'] };

function lcg(seed: number): () => number {
    let state = seed >>> 0;
    return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

function run(n: number, hardAt: number | undefined, seed = 7, start: GachaPityState = { pullCount: 0, lastSsrPull: 0 }) {
    const rng = lcg(seed);
    let pity = start; let gap = 0; let maxGap = 0;
    const items: string[] = [];
    for (let i = 0; i < n; i++) {
        const d = drawGeneralOnce(POOL, pity, rng, undefined, undefined, hardAt);
        pity = d.nextPity; items.push(d.item as string); gap++;
        if (d.rarity === 'SSR') { maxGap = Math.max(maxGap, gap); gap = 0; }
    }
    return { items, maxGap, pity };
}

const LIMITED = 'limited-pool';
const OPT = { nowMs: 1500, rng: () => 0.999 };

function people(): GeneralConfig[] {
    return Array.from({ length: 20 }, (_, i) => ({ id: `g${i}`, name: `n${i}`, faction: 'player', gender: '男', age: 30, rarityTier: i < 2 ? 'legendary' : i < 6 ? 'epic' : 'common' }) as unknown as GeneralConfig);
}

function service() {
    services().initialize();
    // 全套一起跑時紀錄佇列是別支測試留下的：這裡只驗抽卡，紀錄一律當寫入成功
    Object.defineProperty(services(), 'sync', { value: { pushAction: () => true }, configurable: true, writable: true });
    let pity: any = {};
    let wallet: any;
    let revision = 0;
    const svc = new LocalGachaService({
        readPity: () => pity, writePity: (b) => { pity = b; revision++; },
        readWallet: () => wallet, writeWallet: (w) => { wallet = w; revision++; },
        revision: () => revision, enroll: () => {}, batch: (fn) => fn(),
    }, () => 0.999);
    svc.setLimitedPoolWindows([{ poolId: LIMITED, startMs: 1000, endMs: 2000, featuredGeneralIds: ['g0'] }]);
    svc.setLimitedHardPity(limitedHardPityEnabled(false, ''));
    svc.grantCurrency('gems', 1000000);
    return { svc, book: (): GachaPityState => pity[LIMITED] };
}

const ssr = (results: ReadonlyArray<{ rarityTier: string }>) => results.filter((r) => r.rarityTier === 'legendary').length;

async function gems(svc: LocalGachaService, count: number, times: number, rng = OPT.rng) {
    const out: Array<{ rarityTier: string }> = [];
    for (let i = 0; i < times; i++) out.push(...await svc.performLocalGacha(LIMITED, count, count * 150, people(), { ...OPT, rng }));
    return out as any[];
}

export function createLimitedHardPitySuite(): TestSuite {
    const suite = new TestSuite('LimitedHardPity（單機限定池天井，預設開）');
    suite.test('旗標預設開；預覽模式 limitedPity=0 才關', () => {
        for (const x of [undefined, '', '?gachaReward=1', '?limitedPity=1', '?limitedPity=00']) assert.isTrue(limitedHardPityEnabled(true, x), String(x));
        assert.isFalse(limitedHardPityEnabled(true, '?limitedPity=0'));
    });
    suite.test('公開版（非預覽）網址帶什麼都是開的', () => {
        for (const x of [undefined, '?limitedPity=0', '?previewMode=1&limitedPity=0']) assert.isTrue(limitedHardPityEnabled(false, x), String(x));
    });
    suite.test('關：同亂數種子逐抽與原呼叫完全相同', () => {
        const rngA = lcg(11); const rngB = lcg(11);
        let a: GachaPityState = { pullCount: 0, lastSsrPull: 0 }; let b = a;
        for (let i = 0; i < 2000; i++) {
            const x = drawGeneralOnce(POOL, a, rngA);
            const y = drawGeneralOnce(POOL, b, rngB, undefined, undefined, undefined);
            assert.equals(x.item, y.item, `第 ${i + 1} 抽`);
            a = x.nextPity; b = y.nextPity;
        }
    });
    suite.test('開：任兩張 SSR 之間最多 50 抽', () => {
        assert.isTrue(run(100000, 50).maxGap <= 50);
        assert.isTrue(run(100000, undefined).maxGap > 50);
    });
    suite.test('舊存檔已 120 抽沒出：開了之後第一抽必出 SSR，之後重新起算', () => {
        const r = run(1, 50, 3, { pullCount: 120, lastSsrPull: 0 });
        assert.isTrue(['u', 's1', 's2'].includes(r.items[0]));
        assert.equals(121, r.pity.lastSsrPull);
    });
    suite.test('抽卡服務：49 抽沒出，第 50 抽必出；畫面保底數同步', () => withFreshSingletons(async () => {
        const { svc, book } = service();
        const first = await gems(svc, 10, 4);
        first.push(...await gems(svc, 1, 9));
        assert.equals(49, first.length);
        assert.equals(0, ssr(first));
        assert.equals(49, book().pullCount - (book().lastSsrPull ?? 0));
        assert.equals(1, ssr(await gems(svc, 1, 1)));
        assert.equals(50, book().lastSsrPull);
    }));
    suite.test('抽卡服務：提早出了 SSR 就重新起算', () => withFreshSingletons(async () => {
        const { svc, book } = service();
        await gems(svc, 10, 2);
        assert.equals(1, ssr(await gems(svc, 1, 1, () => 0)));
        assert.equals(21, book().lastSsrPull);
        const after = await gems(svc, 1, 49);
        assert.equals(0, ssr(after));
        assert.equals(1, ssr(await gems(svc, 1, 1)));
        assert.equals(71, book().lastSsrPull);
    }));
    suite.test('抽卡服務：十連跨過第 50 抽，只有第 50 抽那一張必出', () => withFreshSingletons(async () => {
        const { svc, book } = service();
        await gems(svc, 10, 4);
        await gems(svc, 1, 5);
        const ten = await gems(svc, 10, 1);
        assert.equals(1, ssr(ten));
        assert.equals('legendary', ten[4].rarityTier);
        assert.equals(50, book().lastSsrPull);
        assert.equals(55, book().pullCount);
    }));
    suite.test('抽卡服務：券、靈玉、券＋靈玉混抽共用同一個計數', () => withFreshSingletons(async () => {
        const { svc, book } = service();
        svc.grantCurrency('tickets', 40);
        for (let i = 0; i < 2; i++) await svc.performPoolTicketSummon(LIMITED, 10, people(), OPT);
        await gems(svc, 10, 2);
        await svc.performMixedPoolGacha(LIMITED, 9, { tickets: 3, gems: 900 }, people(), OPT);
        assert.equals(49, book().pullCount - (book().lastSsrPull ?? 0));
        const last = await svc.performPoolTicketSummon(LIMITED, 1, people(), OPT);
        assert.equals('legendary', last[0].rarityTier);
    }));
    return suite;
}

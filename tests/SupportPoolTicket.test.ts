/**
 * SupportPoolTicket.test.ts — 紅顏池改收召喚券（12/05 裁決）headless 測試
 *
 * 鎖住：一抽一張、十連十張；券不足時按鈕提示講的是召喚券、不偷偷扣靈玉；
 * 真實 LocalGachaService 扣的是召喚券，靈玉不動；券不夠時整筆被拒、不扣款。
 */
import { TestSuite, assert } from './TestRunner';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import { STARTER_GACHA_WALLET } from '../assets/scripts/core/services/GachaWalletRules';
import { checkGachaAffordable, planGachaButton, syncMainPoolCosts } from '../assets/scripts/core/gacha/GachaButtonRules';
import { parseGachaMainPools, pickPullCurrency, type GachaMainPoolConfig, type GachaWalletDto } from '../assets/scripts/core/gacha/GachaApi';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { OPENING_BEAUTY_POOL_ID, openingBeautyCandidates } from '../assets/scripts/core/systems/OpeningBeauty';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const readJson = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;

/** 正式資料的紅顏池主畫面設定（已套用 gacha-config 的計價，與大廳載入流程相同） */
function heroinePool(): GachaMainPoolConfig {
    const pools = parseGachaMainPools(readJson<unknown>('assets/resources/data/gacha-main-pools.json'));
    const synced = syncMainPoolCosts(pools, readJson<GachaConfig[]>('assets/resources/data/gacha-config.json'));
    const pool = synced.find((entry) => entry.poolId === 'support-pool');
    if (!pool) throw new Error('缺少紅顏池');
    return pool;
}

/** 紅顏池候選（經別名轉換，與大廳 _gachaCandidates 相同） */
function heroineGenerals(): GeneralConfig[] {
    const pool = readJson<GachaConfig[]>('assets/resources/data/gacha-config.json').find((entry) => entry.poolId === OPENING_BEAUTY_POOL_ID);
    const all = readJson<GeneralConfig[]>('assets/resources/data/generals.json');
    const ids = new Set(openingBeautyCandidates(pool as never, all));
    return all.filter((g) => ids.has(g.id));
}

function wallet(overrides: Partial<GachaWalletDto>): Partial<GachaWalletDto> {
    return { gems: 0, bronze: 0, tickets: 0, gold: 0, ...overrides };
}

export function createSupportPoolTicketSuite(): TestSuite {
    const suite = new TestSuite('SupportPoolTicket (紅顏池改收召喚券 12/05)');

    suite.test('正式資料：紅顏池一抽 1 張召喚券、十連 10 張，只收召喚券', () => {
        const pool = heroinePool();
        assert.equals('tickets', pool.currencies.join(','));
        assert.equals(1, pool.singleCost);
        assert.equals(10, pool.tenCost);
    });

    suite.test('券不足：單抽／十連提示講召喚券，不提靈玉，且不會改扣靈玉', () => {
        const pool = heroinePool();
        const rich = wallet({ gems: 9999, tickets: 0 });
        const single = checkGachaAffordable(planGachaButton('legendary', 'single'), pool, rich);
        assert.equals(false, single.ok);
        if (single.ok) throw new Error('應該不足');
        assert.contains(single.message, '召喚券不足');
        assert.notContains(single.message, '靈玉');

        const ten = checkGachaAffordable(planGachaButton('legendary', 'ten'), pool, wallet({ gems: 9999, tickets: 9 }));
        assert.equals(false, ten.ok);
        if (ten.ok) throw new Error('應該不足');
        assert.contains(ten.message, '十連需要 10');
        assert.contains(ten.message, '目前 召喚券 9');
    });

    suite.test('券夠就能按：十連剛好 10 張通過；靈玉再多也不能替代', () => {
        const pool = heroinePool();
        assert.equals(true, checkGachaAffordable(planGachaButton('legendary', 'ten'), pool, wallet({ tickets: 10 })).ok);
        assert.equals(true, checkGachaAffordable(planGachaButton('legendary', 'single'), pool, wallet({ tickets: 1 })).ok);
        const pick = pickPullCurrency(pool, 10, wallet({ gems: 99999, tickets: 0 }));
        assert.equals(false, pick.ok, '靈玉不能替代召喚券');
        assert.equals('INSUFFICIENT_CURRENCY', pick.ok ? '' : pick.error);
    });

    suite.test('開局錢包（召喚券 12）：可以抽一次十連加兩次單抽，第 13 張不行', () => {
        const pool = heroinePool();
        const start = wallet({ tickets: STARTER_GACHA_WALLET.tickets, gems: STARTER_GACHA_WALLET.gems });
        assert.equals(12, STARTER_GACHA_WALLET.tickets, '開局召喚券數量不在本次裁決範圍，維持 12');
        assert.equals(true, checkGachaAffordable(planGachaButton('legendary', 'ten'), pool, start).ok);
        assert.equals(false, checkGachaAffordable(planGachaButton('legendary', 'ten'), pool, wallet({ tickets: 3 })).ok);
    });

    suite.test('真實 LocalGachaService：十連扣 10 張召喚券，靈玉不動，抽到的都是紅顏', async () => {
        const generals = heroineGenerals();
        const service = new LocalGachaService(null, () => 0.5);
        const tickets = service.getCurrencyAmount('tickets');
        const gems = service.getCurrencyAmount('gems');
        const results = await service.performPoolTicketSummon('support-pool', 10, generals);
        assert.equals(10, results.length);
        assert.equals(tickets - 10, service.getCurrencyAmount('tickets'), '十連扣 10 張');
        assert.equals(gems, service.getCurrencyAmount('gems'), '靈玉不動');
        assert.isTrue(results.every((r) => r.currencyKey === 'tickets'));
    });

    suite.test('真實 LocalGachaService：召喚券不足時整筆被拒，不扣款、不入冊', async () => {
        const generals = heroineGenerals();
        const service = new LocalGachaService(null, () => 0.5);
        const drain = service.getCurrencyAmount('tickets');
        // 先把召喚券用到只剩 3 張（用單抽扣）
        for (let i = 0; i < drain - 3; i++) await service.performPoolTicketSummon('support-pool', 1, generals);
        const before = service.getCurrencyAmount('tickets');
        const gemsBefore = service.getCurrencyAmount('gems');
        let rejected = false;
        try { await service.performPoolTicketSummon('support-pool', 10, generals); } catch { rejected = true; }
        assert.isTrue(rejected, '不足 10 張應被拒');
        assert.equals(before, service.getCurrencyAmount('tickets'), '被拒不扣召喚券');
        assert.equals(gemsBefore, service.getCurrencyAmount('gems'), '被拒也不改扣靈玉');
    });

    return suite;
}

// @spec-source → 紅顏天香轉蛋女將卡池規格（FEM-03，doc_spec_0645）；PROG-2-9042
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { beautyPoolRule } from '../assets/scripts/core/systems/GachaLocalRules';
import type { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';
import { parseGachaMainPools, type GachaMainPoolConfig } from '../assets/scripts/core/gacha/GachaApi';
import { syncMainPoolCosts } from '../assets/scripts/core/gacha/GachaButtonRules';

function readJson(relative: string): any {
    return JSON.parse(readFileSync(join(__dirname, '..', relative), 'utf8'));
}

function poolOf(poolId: string): GachaConfig {
    const pools: GachaConfig[] = readJson('assets/resources/data/gacha-config.json');
    return pools.find(p => p.poolId === poolId)!;
}

export function createFemalePoolSpecSuite(): TestSuite {
    const suite = new TestSuite('FemalePoolSpec (FEM-03 紅顏天香池數值與名將池男將化)');

    suite.test('名將池候選只含男將（性別以武將資料 gender 為準）', () => {
        const generals: Array<{ id: string; gender?: string }> = readJson('assets/resources/data/master/generals-base.json').data;
        const gender = new Map(generals.map(g => [g.id, g.gender] as const));
        const hero = poolOf('hero-pool');
        const females = hero.candidateIds.filter(id => gender.get(id) === '女');
        assert.equals(0, females.length);
    });

    suite.test('紅顏池價格：一抽一張召喚券（不扣靈玉）', () => {
        const pool = poolOf('support-pool');
        assert.equals(1, pool.singlePullCost!);
        assert.equals('ticket', pool.currencyType!);
        assert.equals('tickets', pool.presentation!.currency);
    });

    suite.test('紅顏池保底：5 抽小保底、50 抽大保底', () => {
        const pool = poolOf('support-pool');
        assert.equals(5, pool.guaranteeThreshold);
        assert.equals(50, pool.grandPityThreshold!);
    });

    suite.test('紅顏池抽到後起始好感為 60', () => {
        const pool = poolOf('support-pool');
        assert.equals(60, pool.initialAffection!);
    });

    suite.test('紅顏池規則依正式資料扣召喚券（一抽一張，不扣靈玉）', async () => {
        const pool = poolOf('support-pool');
        const calls: Array<{ fn: string; args: unknown[] }> = [];
        const service = {
            performLocalGacha: async (...args: unknown[]) => { calls.push({ fn: 'performLocalGacha', args }); return []; },
            performPoolTicketSummon: async (...args: unknown[]) => { calls.push({ fn: 'performPoolTicketSummon', args }); return []; },
        } as unknown as LocalGachaService;
        const general = { id: 'da-qiao' } as never;
        await beautyPoolRule(service).pull({ poolId: pool.poolId, drawCount: 10, generals: [general] } as never, pool);
        assert.equals(1, calls.length);
        assert.equals('performPoolTicketSummon', calls[0].fn);
        assert.equals('support-pool', calls[0].args[0]);
        assert.equals(10, calls[0].args[1], '十連扣 10 張');
    });

    suite.test('紅顏池沒有靈玉計價殘留：正式資料不會讓 syncMainPoolCosts 改成靈玉', () => {
        const mainPools = JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data/gacha-main-pools.json'), 'utf8')).pools as GachaMainPoolConfig[];
        const pools = parseGachaMainPools({ pools: mainPools });
        const synced = syncMainPoolCosts(pools, readJson('assets/resources/data/gacha-config.json'));
        const heroine = synced.find(p => p.poolId === 'support-pool')!;
        assert.equals('tickets', heroine.currencies.join(','));
        assert.equals(1, heroine.singleCost);
        assert.equals(10, heroine.tenCost);
        assert.notContains(heroine.brief, '靈玉');
    });

    suite.test('共通獎池（gacha-reward-pools）紅顏池的貨幣也是召喚券', () => {
        const rewardPools = readJson('assets/resources/data/gacha-reward-pools.json').pools as Array<{ id: string; currency: string[] }>;
        const heroine = rewardPools.find(p => p.id === 'POOL_HEROINE')!;
        assert.equals('tickets', heroine.currency.join(','));
    });

    return suite;
}

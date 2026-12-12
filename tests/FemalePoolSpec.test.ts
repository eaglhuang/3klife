// @spec-source → 紅顏天香轉蛋女將卡池規格（FEM-03，doc_spec_0645）；PROG-2-9042
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { beautyPoolRule } from '../assets/scripts/core/systems/GachaLocalRules';
import type { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';
import type { GachaConfig } from '../assets/scripts/core/models/GachaConfig';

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

    suite.test('紅顏池價格：召喚券或靈玉都可抽，單抽靈玉 150（使用者 12/09 裁定，比照名將池）', () => {
        const pool = poolOf('support-pool');
        assert.equals(150, pool.singlePullCost!);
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

    suite.test('紅顏池有券先扣券；券不足的抽數用靈玉補（PM 裁定：3 券＋7 抽靈玉 1050）', async () => {
        const pool = poolOf('support-pool');
        const run = async (tickets: number, gems: number, drawCount: number) => {
            const calls: Array<{ fn: string; args: unknown[] }> = [];
            const wallet: Record<string, number> = { tickets, gems };
            const service = {
                getCurrencyAmount: (key: string) => wallet[key] ?? 0,
                performLocalGacha: async (...args: unknown[]) => { calls.push({ fn: 'performLocalGacha', args }); return []; },
                performPoolTicketSummon: async (...args: unknown[]) => { calls.push({ fn: 'performPoolTicketSummon', args }); return []; },
                performMixedPoolGacha: async (...args: unknown[]) => { calls.push({ fn: 'performMixedPoolGacha', args }); return []; },
            } as unknown as LocalGachaService;
            const general = { id: 'da-qiao' } as never;
            await beautyPoolRule(service).pull({ poolId: pool.poolId, drawCount, generals: [general] } as never, pool);
            return calls;
        };
        const ticketCalls = await run(2, 0, 2);
        assert.equals(1, ticketCalls.length);
        assert.equals('performPoolTicketSummon', ticketCalls[0].fn);
        assert.equals(2, ticketCalls[0].args[1]);
        const gemCalls = await run(0, 300, 2);
        assert.equals('performLocalGacha', gemCalls[0].fn);
        assert.equals(300, gemCalls[0].args[2]);
        const mixed = await run(3, 1050, 10);
        assert.equals('performMixedPoolGacha', mixed[0].fn);
        assert.equals(10, mixed[0].args[1]);
        assert.equals(JSON.stringify({ tickets: 3, gems: 1050 }), JSON.stringify(mixed[0].args[2]));
        let threw = false;
        try { await run(3, 1049, 10); } catch { threw = true; }
        assert.isTrue(threw, '靈玉差 1 時應拒絕');
    });

    return suite;
}

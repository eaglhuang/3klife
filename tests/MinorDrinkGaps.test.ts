// @spec-source → docs/reports/first-year-text-gate-1228b.md（第 1、5、6 項漏掉的部分）
import { TestSuite, assert } from './TestRunner';
import { isNpcLineBlocked, setActualAgeSource, setHouseholdAdultSource, teaLineFor } from '../assets/scripts/core/systems/AdultGate';
import { PasserbyLineService } from '../assets/scripts/core/dialogue/PasserbyLineService';
import { ShopkeeperGeneralLines } from '../assets/scripts/core/dialogue/ShopkeeperLines';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { withRegionCards } from '../assets/scripts/core/outing/OutingRegionEvents';
import { OfflineMissionService } from '../assets/scripts/core/mission/service/OfflineMissionService';
import { FakeMissionHost, mkGeneral, realBundle } from './mission/missionTestKit';
import outingCards from '../assets/resources/data/outing-cards.json';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const AGES: Record<string, number> = { adult: 18, teen: 17 };

async function withAges<T>(household: boolean, run: () => Promise<T>): Promise<T> {
    setHouseholdAdultSource(() => household);
    setActualAgeSource((id) => AGES[id]);
    try {
        return await run();
    } finally {
        setHouseholdAdultSource(null);
        setActualAgeSource(null);
    }
}

const shopFile = (id: string): string[] => (JSON.parse(fs.readFileSync(`assets/resources/data/shopkeeper-1217/${id}.json`, 'utf8')) as { lines: { tavern: string[] } }).lines.tavern;

/** 酒館店主對 listener 講 line；回傳實際講出口的句子 */
function shopSays(line: string, listener: string): Promise<string | null> {
    return new ShopkeeperGeneralLines({
        loader: { load: async () => ({ lines: { tavern: [line] } }), release: () => undefined },
        blocked: (text, id) => isNpcLineBlocked(text, undefined, id),
    }).line(listener, 'mkt_tavern');
}

/** 跑很多種子，收齊「諸侯會盟」結算出的敘事 */
async function summitNarratives(adult: boolean): Promise<string> {
    const seen: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
        const host = new FakeMissionHost();
        host.roster = [mkGeneral({ adult, stats: { str: 95, int: 95, lea: 95, pol: 95, cha: 95 } })];
        const svc = new OfflineMissionService(realBundle(), host, null, seed);
        svc.ensureBoards();
        const board = svc.getBoard();
        const card = board.ok ? board.value.missions.find((m) => m.defId === 'DIP_RIVAL_SUMMIT') : undefined;
        if (!card) continue;
        // 直接給高情報、密會版本，才走得到斟酒那個結果
        const snap = svc.getSnapshot();
        for (const m of snap.missions) if (m.id === card.id) Object.assign(m, { intel: 100, variant: 'SECRET' });
        svc.loadSnapshot(snap);
        const sent = await svc.dispatch({ requestId: `d${seed}`, missionId: card.id, generalIds: ['G1'] });
        if (!sent.ok) continue;
        for (let season = 2; season <= 8 && host.settled.length === 0; season++) {
            host.seasonNow = season;
            await svc.advanceSeason({ requestId: `s${seed}-${season}` });
        }
        for (const info of host.settled) seen.push(...(info.narratives ?? []));
    }
    return seen.join('\n');
}

export function createMinorDrinkGapsSuite(): TestSuite {
    const suite = new TestSuite('MinorDrinkGaps（未成年酒類清單補漏）');

    suite.test('酒館店主不對 17 歲或年齡不明的武將勸酒；18 歲照講', async () => {
        const lines = [...shopFile('zhao-yun').filter((l) => l.includes('酒')), '這碗溫過的，您先潤潤喉，別急著開口。', '老規矩，先溫一壺，您看哪桌熱鬧就往哪坐。'];
        assert.equals(3, lines.length);
        await withAges(true, async () => {
            for (const line of lines) {
                assert.equals(null, await shopSays(line, 'teen'), line);
                assert.equals(null, await shopSays(line, 'unknown'), line);
                assert.equals(line, await shopSays(line, 'adult'), line);
            }
        });
        await withAges(false, async () => assert.equals(null, await shopSays(lines[0], 'adult')));
    });

    suite.test('店主退回路人句時，聽的人未成年改請茶', async () => {
        const [before, after] = ['這位客官面善，坐下喝一杯？', '這位客官面善，坐下喝杯茶？'];
        const say = async (listenerId?: string): Promise<string | null> => {
            const service = new PasserbyLineService({
                loader: { load: async () => ({ p: { normal: { greet: [before] } } }), release: () => undefined },
                locale: () => 'en', random: () => 0, blocked: isNpcLineBlocked, substitute: teaLineFor,
            });
            service.open();
            return service.line({ id: 'x', occupation: 'tavern_owner', seed: 0, listenerId }, 'greet', 'normal');
        };
        await withAges(true, async () => {
            assert.equals(after, await say('teen'));
            assert.equals(after, await say('unknown'));
            assert.equals(before, await say('adult'));
            assert.equals(before, await say());
        });
    });

    suite.test('冀州出巡：未成年不抽「豐收宴上誤喝烈酒」，前段比試照舊', () => {
        const pool = OutingCardPool.fromJson(outingCards);
        const minor = withRegionCards(pool, '冀州', false);
        const adult = withRegionCards(pool, '冀州', true);
        assert.isTrue(!!adult.get('RG-jz-e04'));
        assert.isTrue(!minor.get('RG-jz-e04'));
        assert.isTrue(!!minor.get('RG-jz-e03'));
    });

    suite.test('諸侯會盟：未成年的結算敘事沒有斟酒', async () => {
        assert.isTrue((await summitNarratives(true)).includes('斟酒'), '樣本要抽到斟酒句');
        const minor = await summitNarratives(false);
        assert.isTrue(minor.length > 0 && !minor.includes('斟酒'));
    });

    return suite;
}

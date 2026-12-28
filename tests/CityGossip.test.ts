import { GOSSIP_ITEM_ALIAS, gossipForCity, gossipLineCount, gossipLinesOf, itemIdOfGossipKey } from '../assets/scripts/core/systems/CityGossip';
import gossipData from '../assets/resources/data/city-stat-gossip.provisional.json';
import { assert, TestSuite } from './TestRunner';

interface GossipFileShape { stats: { key: string; high: string[]; low: string[] }[] }
const file = gossipData as unknown as GossipFileShape;

export function createCityGossipSuite(): TestSuite {
    const suite = new TestSuite('CityGossip (城市街談巷議，純函式)');

    suite.test('檔內 54 句：9 個 stat，每個 high 3 句、low 3 句，句子皆非空', () => {
        assert.equals(9, file.stats.length);
        assert.equals(54, gossipLineCount());
        for (const s of file.stats) {
            assert.equals(3, s.high.length, `${s.key} high`);
            assert.equals(3, s.low.length, `${s.key} low`);
            for (const line of s.high.concat(s.low)) assert.isTrue(line.length > 0, `${s.key} empty line`);
        }
    });

    suite.test('挑句確定性：同 seed 同句；seed mod 3 決定是哪一句，負數與小數也固定', () => {
        const a = gossipLinesOf('commerce', 'high', 4);
        const b = gossipLinesOf('commerce', 'high', 4);
        assert.equals(a, b);
        assert.equals(file.stats[0].high[1], a);
        assert.equals(gossipLinesOf('commerce', 'high', 1), gossipLinesOf('commerce', 'high', 4));
        assert.equals(gossipLinesOf('commerce', 'high', 2), gossipLinesOf('commerce', 'high', -1));
        assert.equals(gossipLinesOf('commerce', 'low', 7.9), gossipLinesOf('commerce', 'low', 7));
    });

    suite.test('門檻 40 / 60：>=60 取 high，<=40 取 low，41～59 不出話', () => {
        const key = 'commerce';
        const pick = (v: number) => gossipForCity([{ id: key, value: v }], 0);
        assert.equals(gossipLinesOf(key, 'high', 0), pick(60)[0]);
        assert.equals(gossipLinesOf(key, 'high', 0), pick(100)[0]);
        assert.equals(gossipLinesOf(key, 'low', 0), pick(40)[0]);
        assert.equals(gossipLinesOf(key, 'low', 0), pick(0)[0]);
        assert.equals(0, pick(59).length);
        assert.equals(0, pick(41).length);
        assert.equals(0, pick(50).length);
    });

    suite.test('未知 key 回空字串，不丟例外', () => {
        assert.equals('', gossipLinesOf('no-such-stat', 'high', 0));
        assert.equals('', gossipLinesOf('no-such-stat', 'low', 5));
        assert.equals(0, gossipForCity([{ id: 'no-such-stat', value: 90 }], 0).length);
    });

    suite.test('別名表：每個 gossip key 都對到一個 CityItemId；同名者對自己；population 無台詞', () => {
        const want: Record<string, string> = {
            commerce: 'commerce', dining: 'catering', education: 'education', tooling: 'tool', fishery: 'fishing',
            agriculture: 'soil', livestock: 'herding', security: 'security', construction: 'construction',
        };
        for (const s of file.stats) {
            assert.equals(want[s.key], itemIdOfGossipKey(s.key), `${s.key} 別名`);
        }
        assert.equals(9, Object.keys(GOSSIP_ITEM_ALIAS).length);
        assert.equals(undefined, itemIdOfGossipKey('population'));
        assert.equals(undefined, itemIdOfGossipKey('no-such-stat'));
    });

    suite.test('別名表：每個對到的 item 都能出話（high 與 low 各一句，與該 gossip key 的台詞相同）', () => {
        for (const s of file.stats) {
            const itemId = itemIdOfGossipKey(s.key);
            assert.isTrue(itemId !== undefined, `${s.key} 應有對應`);
            const hi = gossipForCity([{ id: itemId as string, value: 90 }], 1);
            const lo = gossipForCity([{ id: itemId as string, value: 10 }], 1);
            assert.equals(1, hi.length, `${itemId} high 應出話`);
            assert.equals(1, lo.length, `${itemId} low 應出話`);
            assert.equals(gossipLinesOf(s.key, 'high', 1), hi[0]);
            assert.equals(gossipLinesOf(s.key, 'low', 1), lo[0]);
        }
    });

    suite.test('population 不出話：無論高低都回空陣列', () => {
        assert.equals(0, gossipForCity([{ id: 'population', value: 99 }], 0).length);
        assert.equals(0, gossipForCity([{ id: 'population', value: 0 }], 0).length);
    });

    suite.test('gossipForCity 至多 3 句，依 gossip key 排序；別名 soil（agriculture）也參與排序；population 略過', () => {
        const items = [
            { id: 'construction', value: 90 },
            { id: 'security', value: 10 },
            { id: 'commerce', value: 80 },
            { id: 'education', value: 85 },
            { id: 'population', value: 99 },
            { id: 'soil', value: 99 },
        ];
        const lines = gossipForCity(items, 2);
        assert.equals(3, lines.length);
        // gossip key 排序：agriculture(soil), commerce, construction, education, ...；取前 3 個會出話者
        assert.equals(gossipLinesOf('agriculture', 'high', 2), lines[0]);
        assert.equals(gossipLinesOf('commerce', 'high', 2), lines[1]);
        assert.equals(gossipLinesOf('construction', 'high', 2), lines[2]);
    });

    suite.test('同一 item 不會因別名重複出話：一個 gossip key 只對一個 item', () => {
        const lines = gossipForCity([{ id: 'catering', value: 90 }, { id: 'catering', value: 10 }], 0);
        assert.equals(1, lines.length);
        assert.equals(gossipLinesOf('dining', 'high', 0), lines[0]);
    });

    suite.test('gossipForCity 純函式：同輸入同輸出，不改傳入的陣列', () => {
        const items = [{ id: 'security', value: 20 }, { id: 'commerce', value: 70 }];
        const snapshot = JSON.stringify(items);
        const x = gossipForCity(items, 5);
        const y = gossipForCity(items, 5);
        assert.equals(JSON.stringify(x), JSON.stringify(y));
        assert.equals(snapshot, JSON.stringify(items));
    });

    return suite;
}

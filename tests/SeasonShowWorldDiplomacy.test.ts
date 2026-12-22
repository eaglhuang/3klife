import { TestSuite, assert } from './TestRunner';
import { diplomacyShowEvents } from '../assets/scripts/core/world/SeasonShowWorldDiplomacy';
import { buildParade, PARADE_TEXTS } from '../assets/scripts/core/world/SeasonParade';

export function createSeasonShowWorldDiplomacySuite(): TestSuite {
    const suite = new TestSuite('SeasonShowWorldDiplomacy');
    const events = [
        { seq: 1, season: 1, kind: 'trade', nationId: 'wei', targetNationId: 'shu' },
        { seq: 2, season: 1, kind: 'gift', nationId: 'wu', targetNationId: 'player' },
        { seq: 3, season: 1, kind: 'war', nationId: 'wei', targetNationId: 'shu' },
        { seq: 4, season: 1, kind: 'trade', nationId: 'wei' },
    ];
    const out = diplomacyShowEvents(events, (n) => (n === 'shu' ? 'chengdu' : null), 'home');

    suite.test('只收交易／送禮／外交，城取對象首府或玩家根據地', () => {
        assert.equals(out.map((g) => `${g.event.kind}:${g.event.cityId}`).join(','), 'trade:chengdu,gift:home');
    });

    suite.test('演出排成有起點的商隊與使節', () => {
        const parade = buildParade({
            events: out,
            pos: () => ({ x: 0, y: 0 }),
            cityOwner: new Map([['xuchang', 'wei'], ['jianye', 'wu']]),
            cityName: (id) => id,
            lordName: (l) => l,
            text: (k) => PARADE_TEXTS[k] ?? k,
        }, {});
        const got = parade.items.map((i) => `${i.type}:${i.from}>${i.to}`).sort().join(',');
        assert.equals(got, 'envoy:jianye>home,trade:xuchang>chengdu');
    });

    return suite;
}

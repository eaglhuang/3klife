import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { hegemonNewsLines, NO_HEGEMON_NEWS } from '../assets/scripts/core/systems/HegemonNews';
import { ERA_RESCUE_TUNING } from '../assets/scripts/core/systems/EraRescue';
import { runWorldLordSeason } from '../assets/scripts/core/world/WorldLordSeason';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { assert, TestSuite } from './TestRunner';
import geo from '../assets/resources/data/world-geo.v1.json';

/** 魏占 share 成的城，其餘分給吳、蜀 */
function saved(share: number) {
    const ids = (geo as unknown as { cities: { id: string }[] }).cities.map((c) => c.id);
    const n = Math.round(ids.length * share);
    return { worldCities: Object.fromEntries(ids.map((id, i) => [id, { ownerId: i < n ? 'wei' : i % 2 ? 'wu' : 'shu', garrison: 100 }])) };
}

export function createAntiHegemonSuite(): TestSuite {
    const suite = new TestSuite('AntiHegemon');
    const run = (share: number, on?: boolean) => runWorldLordSeason(createRivalWorld(), saved(share), 'sili', 8, 'k', undefined, undefined, undefined, on);

    suite.test('沒開不結盟；過半成立一次；門檻讀資料檔', () => {
        setWorldTableOnForTest(true);
        try {
            assert.equals(0.5, ERA_RESCUE_TUNING.antiHegemonRatio);
            assert.isTrue(run(0.6).antiHegemonId === undefined);
            assert.isTrue(run(0.3, true).antiHegemonId === undefined);
            const out = run(0.6, true);
            assert.equals('wei', out.antiHegemonId);
            const pact = (out.saved.worldPacts ?? []).find((p) => p.a === 'shu' && p.b === 'wu');
            assert.isTrue((pact?.alliedUntil ?? 0) > 8);
            const again = runWorldLordSeason(out.world, out.saved, 'sili', 9, 'k', undefined, undefined, undefined, true);
            assert.isTrue(again.antiHegemonId === undefined);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('季報寫一行', () => {
        const lines = hegemonNewsLines({ ...NO_HEGEMON_NEWS, alliance: 'wei' }, 'player', (_k, zh, ...a) => zh.replace('{0}', String(a[0])));
        assert.equals(1, lines.length);
        assert.isTrue(lines[0].startsWith('群雄聯手對抗'));
    });

    return suite;
}

import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { hegemonNewsLines, NO_HEGEMON_NEWS } from '../assets/scripts/core/systems/HegemonNews';
import { hegemonCandidate, RIVAL_GROWTH_TUNING, tendencyOf } from '../assets/scripts/core/systems/RivalGrowth';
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

    suite.test('選項預設關；開了之後結盟成員只打霸主', () => {
        assert.isTrue(!ERA_RESCUE_TUNING.allianceAttacks);
        assert.isTrue(!RIVAL_GROWTH_TUNING.tendency.drawEachGame && !RIVAL_GROWTH_TUNING.tendency.strength);
        setWorldTableOnForTest(true);
        const tuning = ERA_RESCUE_TUNING as { allianceAttacks?: boolean };
        try {
            tuning.allianceAttacks = true;
            const rich = createRivalWorld().nations.map((n) => ({ ...n, troops: 60000, resources: { ...(n.resources ?? {}), gold: 5000, food: 90000 } }));
            const out = runWorldLordSeason({ nations: rich } as ReturnType<typeof createRivalWorld>, saved(0.6), 'sili', 8, 'k', undefined, undefined, undefined, true);
            const wars = out.saved.worldWars ?? [];
            assert.isTrue(wars.length > 0, '有人出兵');
            assert.isTrue(wars.every((w) => w.defenderId === 'wei' || w.attackerId === 'wei'), wars.map((w) => `${w.attackerId}>${w.defenderId}`).join());
        } finally { tuning.allianceAttacks = false; setWorldTableOnForTest(null); }
    });

    suite.test('每局抽一家：依家族代號挑，換代號會換人；三檔強度覆寫霸主係數', () => {
        const lords = Object.fromEntries(['wei', 'wu', 'shu'].map((id) => [id, { id }]));
        const state = { lords } as unknown as Parameters<typeof hegemonCandidate>[0];
        const draw = { ...RIVAL_GROWTH_TUNING.tendency, drawEachGame: true };
        const picked = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((k) => hegemonCandidate(state, k, draw)));
        assert.isTrue(picked.size > 1 && !picked.has(undefined));
        assert.isTrue(hegemonCandidate(state, 'a') === undefined);
        const of = (strength: string) => tendencyOf({ ...RIVAL_GROWTH_TUNING, tendency: { ...RIVAL_GROWTH_TUNING.tendency, strength } });
        assert.equals(RIVAL_GROWTH_TUNING.tendency.troopsPerCity, of('').troopsPerCity);
        assert.equals(RIVAL_GROWTH_TUNING.tendency.troopsPerCity, of('medium').troopsPerCity);
        assert.isTrue(of('weak').troopsPerCity < of('strong').troopsPerCity);
    });

    return suite;
}

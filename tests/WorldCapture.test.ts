/**
 * WorldCapture.test.ts — 玩家打下領地：改一座城的主人並記戰事；命令單戳記
 */
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { backfillWorldCities, captureForPlayer, captureTargetCity, markFallenByCities, syncWorldTerritories, worldSeed } from '../assets/scripts/core/world/WorldLordSeason';
import { lordBucketKey, lordSheetSeed } from '../assets/scripts/shared/lords/LordStamp';

export function createWorldCaptureSuite(): TestSuite {
    const suite = new TestSuite('WorldCapture');

    suite.test('每打下一次剛好多一座城；戰事帶 cityId；打到沒城就不改', () => {
        const world = createRivalWorld();
        let saved = {} as ReturnType<typeof captureForPlayer>['saved'];
        const base = backfillWorldCities('sili', world.nations);
        const count = (id: string, cities = base) => Object.values(cities).filter((c) => c.ownerId === id).length;
        const total = count('wei');
        assert.isTrue(total > 0);
        for (let i = 1; i <= total; i++) {
            const out = captureForPlayer(world, saved, 'sili', i, 'wei');
            saved = out.saved;
            assert.equals(count('player') + i, count('player', saved.worldCities!));
            const war = saved.worldWars!.find((w) => w.cityId === out.cityId && w.outcome === 'captured');
            assert.isTrue(!!war && war.attackerId === 'player' && war.defenderId === 'wei');
        }
        assert.isTrue(captureForPlayer(world, saved, 'sili', 99, 'wei').cityId === undefined);
    });

    suite.test('最後一座城被玩家打下：勢力表判滅亡；還有城的不動', () => {
        const world = createRivalWorld();
        let saved = {} as ReturnType<typeof captureForPlayer>['saved'];
        const total = Object.values(backfillWorldCities('sili', world.nations)).filter((c) => c.ownerId === 'wei').length;
        for (let i = 1; i < total; i++) saved = captureForPlayer(world, saved, 'sili', i, 'wei').saved;
        assert.isTrue(markFallenByCities(world, saved) === world);
        saved = captureForPlayer(world, saved, 'sili', total, 'wei').saved;
        assert.isTrue(markFallenByCities(world, { worldWars: saved.worldWars }) === world);
        const wei = markFallenByCities(world, saved).nations.find((n) => n.id === 'wei')!;
        assert.isTrue(wei.fallen === true && wei.territories === 0 && wei.troops === 0);
    });

    suite.test('領地數以城表為準：呂布六城打得完，打完判滅亡', () => {
        let world = createRivalWorld();
        let saved = {} as ReturnType<typeof captureForPlayer>['saved'];
        const lvbu = () => world.nations.find((n) => n.id === 'lvbu')!;
        world = syncWorldTerritories(world, saved, 'sili');
        assert.equals(6, lvbu().territories);
        assert.isTrue(syncWorldTerritories(world, saved, 'sili') === world);
        for (let i = 1; i <= 6; i++) {
            assert.isTrue(lvbu().territories > 0);
            saved = captureForPlayer(world, saved, 'sili', i, 'lvbu').saved;
            world = syncWorldTerritories(markFallenByCities(world, saved), saved, 'sili');
        }
        assert.isTrue(lvbu().fallen === true && lvbu().territories === 0);
    });

    suite.test('挑城：相鄰玩家的優先', () => {
        const cities = { luoyang: { ownerId: 'player', garrison: 0 }, chengdu: { ownerId: 'wei', garrison: 1 }, xuchang: { ownerId: 'wei', garrison: 1 } };
        assert.equals('xuchang', captureTargetCity(cities, 'wei')!);
    });

    suite.test('分級鍵帶版本號；種子隨存檔、季、諸侯改變', () => {
        assert.equals('b1:12-A', lordBucketKey([1], [2], false, true));
        assert.isTrue(worldSeed('a', 1) !== worldSeed('b', 1));
        assert.isTrue(lordSheetSeed(1, 1, 'wei') !== lordSheetSeed(1, 1, 'wu'));
    });

    return suite;
}

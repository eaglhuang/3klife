/**
 * WorldCityOwnerCode.test.ts — 勢力範圍壓縮存檔（worldCityOwners="W1:"＋61 字元）：往返、舊存檔、壞資料、城數增加、開關關著只記城主
 */
import { assert, TestSuite } from './TestRunner';
import table from '../assets/resources/data/world-city-start-owner.v1.json';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import {
    CITY_ORDER, OWNER_CODE, captureOwnerOnly, cityOwnersForSave, decodeCityOwners, encodeCityOwners, materializeCityOwners,
    ownersOfWorldCities, resolveCityOwnersOnLoad, startCityOwners, worldCityOwnersField,
} from '../assets/scripts/core/world/WorldCityOwnerCode';

const SILI_STRING = 'W1:PaaPaPbbbbccccdeefggghhhhiiiiijjjjjjkkkkkllllllmmmmmfbfffnnnn';

function startOrder(): string[] {
    const t = table as unknown as { cities: Record<string, Record<string, string>> };
    return Object.values(t.cities).flatMap((cs) => Object.keys(cs));
}

export function createWorldCityOwnerCodeSuite(): TestSuite {
    const suite = new TestSuite('WorldCityOwnerCode (勢力範圍壓縮存檔)');

    suite.test('城順序固定表 = 開局表展開順序（61 座、不重複）；只能往後加', () => {
        assert.equals(61, CITY_ORDER.length);
        assert.equals(CITY_ORDER.length, new Set(CITY_ORDER).size);
        assert.equals(startOrder().join(','), CITY_ORDER.join(','));
    });

    suite.test('勢力代碼表涵蓋開局表與天下勢力的全部 id（缺代碼會失敗）', () => {
        const t = table as unknown as { cities: Record<string, Record<string, string>> };
        const starts = new Set(Object.values(t.cities).flatMap((cs) => Object.values(cs)));
        const worldIds = createRivalWorld().nations.map((n) => n.id);
        for (const id of [...starts, ...worldIds]) assert.isTrue(OWNER_CODE[id] !== undefined, `缺勢力代碼：${id}`);
        assert.equals('P', OWNER_CODE.player);
        const codes = Object.values(OWNER_CODE);
        assert.equals(codes.length, new Set(codes).size);
    });

    suite.test('sili 座實跑 61 城：字串與範例逐字相同，長 64', () => {
        const owners = startCityOwners('sili');
        const s = encodeCityOwners(owners);
        assert.equals(SILI_STRING, s ?? '');
        assert.equals(64, (s ?? '').length);
    });

    suite.test('往返一致：encode → decode 得回原城主表', () => {
        for (const seat of ['sili', 'xu', 'jing']) {
            const owners = startCityOwners(seat);
            const s = encodeCityOwners(owners);
            assert.isTrue(s !== null, `編碼失敗：${seat}`);
            const back = decodeCityOwners(s, startCityOwners('none'));
            assert.equals(JSON.stringify(owners), JSON.stringify(back));
        }
    });

    suite.test('短字串：尾端城用開局表；長度過長或版本碼不符整欄當沒有', () => {
        const base = startCityOwners('sili');
        const short = decodeCityOwners('W1:Pa', base);
        assert.equals('player', short!.luoyang);
        assert.equals('dongzhuo', short!.changan);
        assert.equals(base.cangwu, short!.cangwu);
        assert.isTrue(decodeCityOwners('W2:' + SILI_STRING.slice(3), base) === null, '版本碼不符應回 null');
        assert.isTrue(decodeCityOwners(SILI_STRING + 'a', base) === null, '過長應回 null');
    });

    suite.test('壞資料不丟例外：非字串、空本體、壞字元都回 null', () => {
        const base = startCityOwners('sili');
        assert.isTrue(decodeCityOwners(undefined, base) === null);
        assert.isTrue(decodeCityOwners(42, base) === null);
        assert.isTrue(decodeCityOwners('W1:', base) === null);
        assert.isTrue(decodeCityOwners('W1:Pz', base) === null, '未知代碼 z 應整欄作廢');
        assert.isTrue(decodeCityOwners('W1:P\u00e9', base) === null);
    });

    suite.test('城數增加：舊字串（61 字）照舊讀，新加的城用開局表', () => {
        const base: Record<string, string> = { ...startCityOwners('sili'), newcity: 'wei' };
        const grown = [...CITY_ORDER, 'newcity'];
        const decoded = decodeCityOwners(SILI_STRING, base, grown);
        assert.equals('wei', decoded!.newcity);
        assert.equals(base.luoyang, decoded!.luoyang);
    });

    suite.test('存檔當下 worldCities 與字串同一份：兩者城主必相同', () => {
        const world = createRivalWorld();
        const cities = backfillWorldCities('sili', world.nations);
        const owners = cityOwnersForSave(cities, startCityOwners('sili'));
        assert.equals(JSON.stringify(ownersOfWorldCities(cities)), JSON.stringify(owners));
        const s = worldCityOwnersField(cities, 'sili', null);
        const back = decodeCityOwners(s, startCityOwners('sili'));
        assert.equals(JSON.stringify(ownersOfWorldCities(cities)), JSON.stringify(back));
    });

    suite.test('開關關著只記城主：玩家打下一城只改字串的城主，不產生 worldCities', () => {
        const out = captureOwnerOnly(startCityOwners('sili'), 'wei');
        assert.isTrue(out.cityId !== undefined);
        const before = Object.values(startCityOwners('sili')).filter((o) => o === 'player').length;
        const after = Object.values(out.owners).filter((o) => o === 'player').length;
        assert.equals(before + 1, after);
        const load = resolveCityOwnersOnLoad({}, out.owners, () => ({}), false);
        assert.isTrue(load.worldCities === undefined, '關著時不得讀出 worldCities');
        assert.isTrue(load.ownerCode !== null);
        assert.equals(JSON.stringify(out.owners), JSON.stringify(load.ownerCode));
    });

    suite.test('讀取順序：worldCities 有城時優先；沒有就用字串；開關開著用字串發城', () => {
        const world = createRivalWorld();
        const cities = backfillWorldCities('sili', world.nations);
        const owners = startCityOwners('sili');
        const fromCities = resolveCityOwnersOnLoad({ worldCities: cities }, owners, () => ({}), true);
        assert.isTrue(fromCities.worldCities === cities);
        const captured = captureOwnerOnly(owners, 'wei').owners;
        const fromString = resolveCityOwnersOnLoad({}, captured, (o) => materializeCityOwners('sili', world.nations, o), true);
        const ownersAfter = ownersOfWorldCities(fromString.worldCities!);
        assert.equals(JSON.stringify(captured), JSON.stringify(ownersAfter));
    });

    suite.test('舊存檔（沒有字串欄）：不改任何東西', () => {
        const load = resolveCityOwnersOnLoad({}, null, () => ({}), true);
        assert.isTrue(load.worldCities === undefined && load.ownerCode === null);
    });

    suite.test('重開不改守軍：開關開著、已有 worldCities，讀檔原樣保留（守軍不被重新分配）', () => {
        const world = createRivalWorld();
        const cities: Record<string, { ownerId: string; garrison: number }> = {};
        for (const c of CITY_ORDER) cities[c] = { ownerId: '', garrison: 0 };
        cities.luoyang = { ownerId: 'player', garrison: 7 };
        cities.ye = { ownerId: 'wei', garrison: 3 };
        const load = resolveCityOwnersOnLoad({ worldCities: cities }, null, () => ({}), true);
        assert.equals(JSON.stringify(cities), JSON.stringify(load.worldCities));
        assert.isTrue(world.nations.length > 0);
    });

    return suite;
}

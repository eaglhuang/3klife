/**
 * 大地圖逐城歸屬測試（飛地、多數持有者、勢力滅亡不生效、真實資料可解析）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { parseCityOwnerOverrides, resolveCityOwners } from '../../assets/scripts/ui/world/anim/WorldMapCityOwners';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');

export function createWorldMapCityOwnersSuite(): TestSuite {
    const suite = new TestSuite('WorldMapCityOwners');
    const cities = [
        { id: 'a1', province: 'p1' }, { id: 'a2', province: 'p1' }, { id: 'a3', province: 'p1' },
        { id: 'b1', province: 'p2' }, { id: 'b2', province: 'p2' },
    ];
    const colors = { wei: '#111111', shu: '#222222', wu: '#333333' };

    suite.test('預設城跟所在州；飛地改屬另一勢力，州底色取多數', () => {
        const r = resolveCityOwners(cities, { p1: 'wei', p2: 'shu' }, colors, { a1: 'shu' });
        assert.equals('shu', r.cityNation.a1);
        assert.equals('wei', r.cityNation.a2);
        assert.equals('#111111', r.provinceColors.p1);
        assert.equals('#222222', r.provinceColors.p2);
    });

    suite.test('飛地多數時州底色改飛地勢力；平手取州本身持有者', () => {
        const r = resolveCityOwners(cities, { p1: 'wei', p2: 'shu' }, colors, { b1: 'wei', b2: 'wei' });
        assert.equals('#111111', r.provinceColors.p2);
        const t = resolveCityOwners(cities, { p1: 'wei', p2: 'shu' }, colors, { b1: 'wei' });
        assert.equals('#222222', t.provinceColors.p2);
    });

    suite.test('飛地勢力沒有任何州時不生效；無主州維持無色', () => {
        const r = resolveCityOwners(cities, { p1: 'wei' }, colors, { a1: 'wu' });
        assert.equals('wei', r.cityNation.a1);
        assert.equals(undefined, r.cityNation.b1);
        assert.equals(undefined, r.provinceColors.p2);
    });

    suite.test('真實 world-city-owner.v1.json 的城 id 都存在於 world-geo', () => {
        const geo = JSON.parse(fs.readFileSync(path.join(DATA, 'world-geo.v1.json'), 'utf8'));
        const ov = parseCityOwnerOverrides(JSON.parse(fs.readFileSync(path.join(DATA, 'world-city-owner.v1.json'), 'utf8')));
        const ids = new Set((geo.cities as { id: string }[]).map((c) => c.id));
        assert.isTrue(Object.keys(ov).length > 0);
        for (const id of Object.keys(ov)) assert.isTrue(ids.has(id));
    });

    suite.test('壞資料回空表', () => {
        assert.equals(0, Object.keys(parseCityOwnerOverrides(null)).length);
        assert.equals(0, Object.keys(parseCityOwnerOverrides({ overrides: [1] })).length);
    });
    return suite;
}

/**
 * 大地圖逐城歸屬測試（飛地、多數持有者、勢力滅亡不生效、真實資料可解析）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { applyCityOwnerChange, nationOfActor, parseCityOwnerOverrides, resolveCityOwners } from '../../assets/scripts/ui/world/anim/WorldMapCityOwners';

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

    suite.test('城池易主：改色、州底色依多數換人、provisional 數值不影響其他州', () => {
        const base = { cities, provinceNation: { p1: 'wei', p2: 'shu' }, nationColors: colors, overrides: {}, forced: {} };
        const c1 = applyCityOwnerChange(base, 'a1', 'shu')!;
        assert.equals('wei', c1.fromNation);
        assert.equals('shu', c1.cityNation.a1);
        assert.equals('wei', c1.cityNation.a2);
        assert.isFalse(c1.provinceColorChanged, '3 城中 1 城易主，州底色仍是 wei');
        assert.equals('#111111', c1.provinceColors.p1);
        assert.equals('#222222', c1.provinceColors.p2);
        // 再拿下第二城：多數換人，州底色變 shu
        const c2 = applyCityOwnerChange({ ...base, forced: c1.forced }, 'a2', 'shu')!;
        assert.isTrue(c2.provinceColorChanged);
        assert.equals('#222222', c2.provinceColors.p1);
        assert.equals('#111111', applyCityOwnerChange({ ...base, forced: c2.forced }, 'a1', 'wei')!.provinceColors.p1, '搶回一城後平手，取州本身持有者');
    });

    suite.test('城池易主：勢力沒有州也生效；沒變、未知城、未知勢力回 null；改回原主會清掉即時歸屬', () => {
        const base = { cities, provinceNation: { p1: 'wei', p2: 'shu' }, nationColors: colors, overrides: {}, forced: {} };
        const w = applyCityOwnerChange(base, 'b1', 'wu')!;
        assert.equals('wu', w.cityNation.b1);
        assert.equals('#333333', w.toColor);
        assert.equals('#222222', w.fromColor);
        assert.equals(null, applyCityOwnerChange(base, 'a1', 'wei'));
        assert.equals(null, applyCityOwnerChange(base, 'zz', 'wei'));
        assert.equals(null, applyCityOwnerChange(base, 'a1', 'nobody'));
        const back = applyCityOwnerChange({ ...base, forced: w.forced }, 'b1', 'shu')!;
        assert.equals(undefined, back.forced.b1);
        assert.equals('shu', back.cityNation.b1);
    });

    suite.test('君主 id 轉勢力 id：勢力 id 直通、別名轉換、認不得 null', () => {
        assert.equals('wei', nationOfActor('wei', colors));
        assert.equals('wei', nationOfActor('cao_cao', colors));
        assert.equals(null, nationOfActor('sun_quan', { wei: '#111111' }), '別名指到的勢力沒有顏色就不認');
        assert.equals(null, nationOfActor(null, colors));
        assert.equals(null, nationOfActor('xx', colors));
    });

    suite.test('壞資料回空表', () => {
        assert.equals(0, Object.keys(parseCityOwnerOverrides(null)).length);
        assert.equals(0, Object.keys(parseCityOwnerOverrides({ overrides: [1] })).length);
    });
    return suite;
}

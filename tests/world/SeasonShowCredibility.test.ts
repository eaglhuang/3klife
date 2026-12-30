/**
 * SeasonShowCredibility 單元測試（PROG-2-12208）
 * 公式、地板、S 固定 1.0、不通不計、多耳目疊加、檔位邊界、WorldGeo 距離轉接、方案 B 耳目推導、壞資料
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { bandOf, computeCredibility, deriveEarsPlanB, hopsFromWorldGeo, HopsFinder, parseCredibilityParams } from '../../assets/scripts/core/world/SeasonShowCredibility';
import { createWorldGeo } from '../../assets/scripts/core/world/WorldGeo';
import type { Ear } from '../../assets/scripts/core/world/SeasonShowTypes';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-grading.json');
const GEO = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'world-geo.v1.json');
const params = () => parseCredibilityParams(JSON.parse(fs.readFileSync(DATA, 'utf8')));

/** 直線 a-b-c-d-e，其餘不通 */
const line: HopsFinder = (f, t) => {
    const order = ['a', 'b', 'c', 'd', 'e'];
    const i = order.indexOf(f), j = order.indexOf(t);
    return i < 0 || j < 0 ? null : Math.abs(i - j);
};
const near = (x: number, y: number) => assert.isTrue(Math.abs(x - y) < 1e-9, `${x} ≠ ${y}`);

export function createSeasonShowCredibilitySuite(): TestSuite {
    const suite = new TestSuite('SeasonShowCredibility');

    suite.test('公式：同城 s、隔 3 城 s×0.7^3，地板與 S 級', () => {
        const p = params();
        const ear: Ear[] = [{ id: 'r', kind: 'retainer', cityId: 'a' }];
        near(computeCredibility({ id: 'e', kind: 'war', cityId: 'a' }, 'B', ear, p, line).credibility, 0.85);
        near(computeCredibility({ id: 'e', kind: 'war', cityId: 'd' }, 'B', ear, p, line).credibility, 0.85 * 0.343);
        // 無耳目、非公開：地板 0.05；公開大事 0.30
        near(computeCredibility({ id: 'e', kind: 'raid', cityId: 'e' }, 'C', [], p, line).credibility, 0.05);
        near(computeCredibility({ id: 'e', kind: 'raid', cityId: 'e', isPublic: true }, 'C', [], p, line).credibility, 0.3);
        near(computeCredibility({ id: 'e', kind: 'great_war', cityId: 'e' }, 'B', [], p, line).credibility, 0.3);
        // S 級固定 1.0
        const s = computeCredibility({ id: 'e', kind: 'war', cityId: 'e' }, 'S', [], p, line);
        near(s.credibility, 1);
        assert.equals('detailed', s.band);
    });

    suite.test('多耳目機率或疊加；不通的耳目不計；無事發城只剩地板', () => {
        const p = params();
        const ears: Ear[] = [
            { id: 'r', kind: 'retainer', cityId: 'a' },
            { id: 's', kind: 'sworn', cityId: 'c' },
            { id: 'x', kind: 'kin', cityId: 'zzz' },
        ];
        const res = computeCredibility({ id: 'e', kind: 'war', cityId: 'b' }, 'B', ears, p, line);
        near(res.credibility, 1 - (1 - 0.85 * 0.7) * (1 - 0.9 * 0.7));
        assert.equals(2, res.earIds.length);
        assert.isFalse(res.earIds.includes('x'));
        near(computeCredibility({ id: 'e', kind: 'war' }, 'B', ears, p, line).credibility, 0.05);
    });

    suite.test('耳目 strength 覆寫與上限夾在 0..1', () => {
        const p = params();
        const r = computeCredibility({ id: 'e', kind: 'war', cityId: 'a' }, 'B', [{ id: 'i', kind: 'intel', cityId: 'a', strength: 1.7 }], p, line);
        near(r.credibility, 1);
    });

    suite.test('檔位邊界：0.80／0.50／0.20', () => {
        const p = params();
        assert.equals('detailed', bandOf(0.8, p));
        assert.equals('reliable', bandOf(0.7999, p));
        assert.equals('reliable', bandOf(0.5, p));
        assert.equals('rumor', bandOf(0.4999, p));
        assert.equals('rumor', bandOf(0.2, p));
        assert.equals('whisper', bandOf(0.1999, p));
    });

    suite.test('hopsFromWorldGeo：同城 0、相鄰 1、未知城 null，與 findPath 一致', () => {
        const geo = createWorldGeo(JSON.parse(fs.readFileSync(GEO, 'utf8')));
        const hops = hopsFromWorldGeo(geo);
        assert.equals(0, hops('luoyang', 'luoyang'));
        assert.equals(null, hops('luoyang', 'no-such-city'));
        const road = geo.roads[0];
        assert.equals(1, hops(road.from, road.to));
        const far = geo.cities[geo.cities.length - 1].id;
        const path2 = geo.findPath('luoyang', far);
        assert.equals(path2 ? path2.cityIds.length - 1 : null, hops('luoyang', far));
    });

    suite.test('方案 B 耳目推導：領地、家臣在玩家城、結義／盟友在根據城、驛站加成、買情報檔位、去重', () => {
        const p = params();
        const seat: Record<string, string> = { liu: 'chengdu', sun: 'jianye' };
        const ears = deriveEarsPlanB({
            playerCityId: 'luoyang',
            ownedCityIds: ['luoyang', 'xuchang'],
            hasRetainers: true,
            swornNationIds: ['liu', 'nowhere'],
            shopCityIds: ['chengdu', 'chengdu'],
            allyNationIds: ['sun'],
            courierCities: [{ cityId: 'a', upgraded: true }, { cityId: 'b' }],
            intelPurchases: [{ nationId: 'sun', tier: 2 }, { nationId: 'liu', tier: 99 }],
            studentCityIds: ['xuchang'],
            seatCityOf: (n) => seat[n] ?? null,
        }, p);
        const by = (id: string) => ears.find((e) => e.id === id)!;
        assert.equals('luoyang', by('retainer:player').cityId);
        assert.equals('chengdu', by('sworn:liu').cityId);
        assert.isTrue(!ears.some((e) => e.id === 'sworn:nowhere'));
        assert.equals(1, ears.filter((e) => e.kind === 'shop').length);
        near(by('courier:a').strength as number, 0.6);
        near(by('courier:b').strength as number, 0.4);
        near(by('intel:sun').strength as number, 1.0);
        near(by('intel:liu').strength as number, 1.0);
        assert.equals('jianye', by('ally:sun').cityId);
        assert.equals(2, ears.filter((e) => e.kind === 'ownCity').length);
    });

    suite.test('壞參數丟明確錯誤', () => {
        assert.throws(() => parseCredibilityParams(null));
        assert.throws(() => parseCredibilityParams({ credibility: { decay: 0 } }));
        const good = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        good.credibility.bands = { detailed: 0.4, reliable: 0.5, rumor: 0.2 };
        assert.throws(() => parseCredibilityParams(good));
    });

    return suite;
}

/**
 * WorldGeo 單元測試：天下大地圖共用地理資料讀取層（PROG-2-12193）
 * 1. 真實 world-geo.v1.json 可載入；城市 id 唯一、lifeMap 缺省＝同 id、luoyang／xuchang／jianye 可玩
 * 2. 投影：經緯度 → 0..1，四角正確；城市座標可查
 * 3. findPath：可達、端點正確、路徑點包含道路折點且依行進方向排列；同城、未知城、不連通
 * 4. capitalOf／seatCityOf 查詢
 * 5. 壞資料（schema、重複 id、端點不存在、未知 kind）一律丟明確錯誤
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { createWorldGeo, WorldGeo } from '../../assets/scripts/core/world/WorldGeo';

const GEO_PATH = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'world-geo.v1.json');

function loadRealGeo(): WorldGeo {
    return createWorldGeo(JSON.parse(fs.readFileSync(GEO_PATH, 'utf8')));
}

/** 最小合成資料：A—B（帶兩個折點）—C */
function syntheticDoc(extra?: (doc: Record<string, unknown>) => void): Record<string, unknown> {
    const doc: Record<string, unknown> = {
        schema: 'world-geo.v1',
        cities: [
            { id: 'a', nameKey: 'k.a', province: 'sili', lon: 100, lat: 30, tier: 'mid', playable: false },
            { id: 'b', nameKey: 'k.b', province: 'sili', lon: 104, lat: 30, tier: 'mid', playable: false, capital: true, seatOf: 'xiongnu' },
            { id: 'c', nameKey: 'k.c', province: 'yi', lon: 104, lat: 34, tier: 'small', playable: false },
        ],
        roads: [
            { id: 'ab', from: 'a', to: 'b', kind: 'road', points: [[101, 31], [102.5, 30.5]] },
            { id: 'bc', from: 'b', to: 'c', kind: 'pass' },
        ],
    };
    if (extra) extra(doc);
    return doc;
}

export function createWorldGeoSuite(): TestSuite {
    const suite = new TestSuite('WorldGeo');

    suite.test('真實資料可載入，城市 id 唯一，lifeMap 缺省同 id，三座範本城可玩', () => {
        const geo = loadRealGeo();
        assert.greaterOrEqual(50, geo.cities.length);
        const ids = geo.cities.map((c) => c.id);
        assert.equals(ids.length, new Set(ids).size);
        for (const c of geo.cities) assert.isTrue(typeof c.lifeMap === 'string' && c.lifeMap.length > 0);
        for (const id of ['luoyang', 'xuchang', 'jianye']) {
            const c = geo.cityById(id);
            assert.isDefined(c);
            assert.isTrue(c!.playable);
            assert.equals(id, c!.lifeMap);
        }
        assert.isFalse(geo.cityById('changan')!.playable);
    });

    suite.test('真實資料每城至少連兩條道路，全圖連通', () => {
        const geo = loadRealGeo();
        for (const c of geo.cities) {
            const deg = geo.roads.filter((r) => r.from === c.id || r.to === c.id).length;
            assert.greaterOrEqual(2, deg, `${c.id} 連線數不足`);
        }
        const first = geo.cities[0].id;
        for (const c of geo.cities) {
            assert.isTrue(geo.findPath(first, c.id) !== null, `${c.id} 無法從 ${first} 到達`);
        }
    });

    suite.test('投影：經緯度範圍四角與中心正確', () => {
        const geo = loadRealGeo();
        const nw = geo.project(92, 42);
        const se = geo.project(128, 18);
        assert.equals(0, nw.x);
        assert.equals(0, nw.y);
        assert.equals(1, se.x);
        assert.equals(1, se.y);
        const mid = geo.project(110, 30);
        assert.inRange(mid.x, 0.49, 0.51);
        assert.inRange(mid.y, 0.49, 0.51);
    });

    suite.test('cityPoint：已知城回傳投影點，未知城回傳 null；cityById 未知回 undefined', () => {
        const geo = loadRealGeo();
        const p = geo.cityPoint('luoyang');
        assert.isDefined(p);
        const luo = geo.cityById('luoyang')!;
        const expect = geo.project(luo.lon, luo.lat);
        assert.equals(expect.x, p!.x);
        assert.equals(expect.y, p!.y);
        assert.equals(null, geo.cityPoint('no-such-city'));
        assert.equals(undefined, geo.cityById('no-such-city'));
    });

    suite.test('findPath：同城回傳單點；端點正確；路徑點串起城市序列', () => {
        const geo = loadRealGeo();
        const same = geo.findPath('luoyang', 'luoyang');
        assert.isDefined(same);
        assert.equals('luoyang', same!.cityIds[0]);
        assert.lengthEquals(1, same!.cityIds);

        const r = geo.findPath('luoyang', 'jianye');
        assert.isDefined(r);
        assert.equals('luoyang', r!.cityIds[0]);
        assert.equals('jianye', r!.cityIds[r!.cityIds.length - 1]);
        assert.isTrue(r!.points.length >= r!.cityIds.length);
        const last = r!.points[r!.points.length - 1];
        const jy = geo.cityPoint('jianye')!;
        assert.equals(jy.x, last.x);
        assert.equals(jy.y, last.y);
    });

    suite.test('findPath：未知城與不連通回傳 null', () => {
        const geo = loadRealGeo();
        assert.equals(null, geo.findPath('luoyang', 'no-such-city'));
        assert.equals(null, geo.findPath('no-such-city', 'luoyang'));
        // 城市 z 沒有任何道路，與其他城市不連通
        const isolated = createWorldGeo(syntheticDoc((doc) => {
            (doc.cities as unknown[]).push({ id: 'z', nameKey: 'k.z', province: 'jiao', lon: 110, lat: 22, tier: 'small', playable: false });
        }));
        assert.equals(null, isolated.findPath('a', 'z'));
    });

    suite.test('findPath：路徑點包含道路折點，依行進方向排列', () => {
        const geo = createWorldGeo(syntheticDoc());
        const forward = geo.findPath('a', 'c');
        assert.isDefined(forward);
        assert.equals('a', forward!.cityIds[0]);
        assert.equals('b', forward!.cityIds[1]);
        assert.equals('c', forward!.cityIds[2]);
        // 起點、a→b 兩折點、b、c（bc 無折點）
        assert.lengthEquals(5, forward!.points);
        const p1 = geo.project(101, 31);
        const p2 = geo.project(102.5, 30.5);
        assert.equals(p1.x, forward!.points[1].x);
        assert.equals(p1.y, forward!.points[1].y);
        assert.equals(p2.x, forward!.points[2].x);
        assert.equals(p2.y, forward!.points[2].y);

        const backward = geo.findPath('c', 'a');
        assert.isDefined(backward);
        assert.equals('c', backward!.cityIds[0]);
        assert.equals('a', backward!.cityIds[2]);
        // 反向：折點順序顛倒
        assert.equals(p2.x, backward!.points[2].x);
        assert.equals(p1.x, backward!.points[3].x);
    });

    suite.test('capitalOf／seatCityOf：查到州治與勢力據點，查不到回 null', () => {
        const real = loadRealGeo();
        assert.equals('luoyang', real.capitalOf('sili'));
        assert.equals('xuchang', real.capitalOf('yu'));
        assert.equals('meixi', real.seatCityOf('xiongnu'));
        assert.equals(null, real.seatCityOf('no-such-nation'));

        const syn = createWorldGeo(syntheticDoc());
        assert.equals('b', syn.capitalOf('sili'));
        assert.equals(null, syn.capitalOf('yi'));
        assert.equals('b', syn.seatCityOf('xiongnu'));
    });

    suite.test('壞資料丟明確錯誤：schema、重複城市 id、端點不存在、未知 kind、座標非數字', () => {
        assert.throws(() => createWorldGeo({ schema: 'x', cities: [], roads: [] }));
        assert.throws(() => createWorldGeo(null));
        assert.throws(() => createWorldGeo(syntheticDoc((doc) => {
            (doc.cities as unknown[]).push({ id: 'a', nameKey: 'k', province: 'sili', lon: 1, lat: 1, tier: 'mid', playable: false });
        })));
        assert.throws(() => createWorldGeo(syntheticDoc((doc) => {
            (doc.roads as unknown[]).push({ id: 'bad', from: 'a', to: 'nowhere', kind: 'road' });
        })));
        assert.throws(() => createWorldGeo(syntheticDoc((doc) => {
            (doc.roads as unknown[]).push({ id: 'bad', from: 'a', to: 'c', kind: 'teleport' });
        })));
        assert.throws(() => createWorldGeo(syntheticDoc((doc) => {
            (doc.cities as unknown[]).push({ id: 'd', nameKey: 'k', province: 'sili', lon: 'x', lat: 1, tier: 'mid', playable: false });
        })));
    });

    return suite;
}

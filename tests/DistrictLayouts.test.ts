// 排列資料：積木都查得到、不超出畫面、店與城市地圖的景點一致、建築不互相蓋住、只用兩張圖集
import { TestSuite, assert } from './TestRunner';
import { composeDistrict, districtAtlases, type DistrictCatalog, type DistrictLayout } from '../assets/scripts/ui/life/DistrictAssembly';
import piecesJson from '../assets/resources/data/district/pieces.json';
import military from '../assets/resources/data/district/luoyang-military.json';
import residence from '../assets/resources/data/district/luoyang-residence.json';
import { districtSceneOf } from '../assets/scripts/ui/life/DistrictScenes';
import { districtOnRoad, districtOverlaps, districtShops } from '../assets/scripts/ui/life/DistrictAssembly';
import districtsJson from '../assets/resources/data/life-districts.json';
import streetJson from '../assets/resources/data/life-market-street.json';
import cityMap from '../assets/resources/data/life-city-map.luoyang.json';

const CATALOG = (piecesJson as unknown as { pieces: DistrictCatalog }).pieces;

export function createDistrictLayoutsSuite(): TestSuite {
    const suite = new TestSuite('DistrictLayouts');
    for (const [layout, spots] of [[military, 9], [residence, 4]] as unknown as [DistrictLayout, number][]) {
        suite.test(`${layout.id}：拼得起來、不出界、圖集兩張`, () => {
            const d = composeDistrict(layout, CATALOG, 'winter');
            for (const x of d.filter((i) => i.kind === 'piece')) {
                assert.isTrue(x.x >= 0 && x.y >= 0 && x.x + x.w <= layout.width && x.y + x.h <= layout.height, `${x.piece} 超出畫面`);
            }
            assert.equals('common,han', districtAtlases(layout, CATALOG).join());
        });
        suite.test(`${layout.id}：可點的店都是城市地圖上的景點、彼此不重疊`, () => {
            const ids = (cityMap as unknown as { spots: { id: string }[] }).spots.map((s) => s.id);
            assert.equals(spots, layout.spots.length);
            for (const a of layout.spots) {
                assert.isTrue(ids.includes(a.spot), `沒有景點 ${a.spot}`);
                for (const b of layout.spots) {
                    const apart = a === b || Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || a.base >= b.base + b.h || b.base >= a.base + a.h;
                    assert.isTrue(apart, `${a.spot} 與 ${b.spot} 重疊`);
                }
            }
        });
    }
    suite.test('市井區走同一套：兩張大圖當地面、每家有景點的店都可點', () => {
        const scene = districtSceneOf('mkt')!;
        const d = composeDistrict(scene.layout, scene.catalog, 'summer');
        assert.equals(streetJson.art.join(), d.map((x) => x.art).join());
        assert.equals(streetJson.shops.filter((s) => s.spot !== null).length, districtShops(scene.layout).length);
        assert.equals('common', districtAtlases(scene.layout, scene.catalog).join());
    });

    suite.test('開放的區都有排列資料；人數不超過 12', () => {
        for (const d of (districtsJson as unknown as { districts: { ready: boolean; zoneId?: string }[] }).districts.filter((x) => x.ready)) {
            const scene = districtSceneOf(d.zoneId!);
            assert.isTrue(!!scene, `${d.zoneId} 沒有排列資料`);
            assert.isTrue(scene!.layout.roads.count <= 12);
        }
    });

    suite.test('積木不可重疊過半；寫錯要抓得到', () => {
        for (const layout of [military, residence] as unknown as DistrictLayout[]) {
            assert.equals('', districtOverlaps(layout, CATALOG).join());
        }
        const bad = { ...(residence as unknown as DistrictLayout), items: [{ piece: 'bush', x: 100, base: 100 }, { piece: 'crate', x: 104, base: 100 }] };
        assert.equals(1, districtOverlaps(bad, CATALOG).length);
    });

    suite.test('軍營旗、兵器架、柵欄比樹多；住宅區有井、晾衣、菜圃', () => {
        const count = (l: unknown, ...ids: string[]): number => (l as DistrictLayout).items.filter((i) => ids.includes(i.piece)).length;
        assert.isTrue(count(military, 'flag', 'rack', 'fence') > count(military, 'tree', 'pine') * 4);
        for (const id of ['well', 'laundry', 'plot']) assert.isTrue(count(residence, id) > 0, id);
    });

    suite.test('擺設、建築與店名都不壓在路上；寫錯要抓得到', () => {
        for (const layout of [military, residence] as unknown as DistrictLayout[]) {
            assert.equals('', districtOnRoad(layout, CATALOG).join());
            for (const s of layout.spots) assert.isTrue(s.label[1] >= s.base + s.h, `${s.spot} 店名壓在建築上`);
        }
        const l = residence as unknown as DistrictLayout;
        const [x, y] = l.roads.nodes.b1;
        const bad = { ...l, spots: [], items: [{ piece: 'well', x: x * l.width, base: y * l.height - 6 }] };
        assert.equals(1, districtOnRoad(bad, CATALOG).length);
    });

    return suite;
}

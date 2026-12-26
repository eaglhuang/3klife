// 排列資料：積木都查得到、不超出畫面、店與城市地圖的景點一致、建築不互相蓋住、只用兩張圖集
import { TestSuite, assert } from './TestRunner';
import { composeDistrict, districtAtlases, type DistrictCatalog, type DistrictLayout } from '../assets/scripts/ui/life/DistrictAssembly';
import piecesJson from '../assets/resources/data/district/pieces.json';
import military from '../assets/resources/data/district/luoyang-military.json';
import residence from '../assets/resources/data/district/luoyang-residence.json';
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
    return suite;
}

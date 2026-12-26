// 第二層積木拼裝：順序、影子、翻面、染色、圖集上限
import { TestSuite, assert } from './TestRunner';
import { composeDistrict, districtAtlases, multiplyTint, type DistrictCatalog, type DistrictLayout } from '../assets/scripts/ui/life/DistrictAssembly';

const CATALOG: DistrictCatalog = {
    dirt: { layer: 'ground', w: 512, h: 512, atlas: 'common' },
    tree: { layer: 'nature', w: 100, h: 140, atlas: 'common', seasonal: true },
    house: { layer: 'shell', w: 200, h: 180, atlas: 'han' },
    sign: { layer: 'deco', w: 40, h: 40, atlas: 'common' },
    yurt: { layer: 'shell', w: 100, h: 80, atlas: 'steppe' },
};
const LAYOUT: DistrictLayout = {
    id: 't', culture: 'han', width: 1024, height: 768, spots: [], roads: { headW: 0.04, count: 0, nodes: {}, edges: [], buildings: [] },
    ground: [{ piece: 'dirt', x: 0, y: 0, w: 1024, h: 768 }],
    items: [
        { piece: 'sign', x: 300, base: 200, lift: 90 },
        { piece: 'house', x: 300, base: 200, flip: true },
        { piece: 'tree', x: 100, base: 500 },
    ],
};

export function createDistrictAssemblySuite(): TestSuite {
    const suite = new TestSuite('DistrictAssembly');

    suite.test('地面最先，影子次之，遠的先畫、招牌蓋在外殼上', () => {
        const d = composeDistrict(LAYOUT, CATALOG, 'summer');
        assert.equals('ground:dirt,shadow:tree,shadow:house,piece:tree,piece:house,piece:sign', d.map((x) => `${x.kind}:${x.piece}`).join());
        const house = d.filter((x) => x.kind === 'piece' && x.piece === 'house')[0];
        assert.equals('200,200,200,180,true', [house.x, house.y, house.w, house.h, house.flip].join());
        assert.equals(290, d[d.length - 1].y);
    });

    suite.test('季節只染有標 seasonal 的；手動色調與季節色相乘', () => {
        const d = composeDistrict(LAYOUT, CATALOG, 'autumn');
        assert.equals('#ffd9a0', d.filter((x) => x.kind === 'piece' && x.piece === 'tree')[0].tint);
        assert.equals(null, d.filter((x) => x.kind === 'piece' && x.piece === 'house')[0].tint);
        assert.equals('#800000', multiplyTint('#808080', '#ff0000'));
    });

    suite.test('只載共用＋當地文化兩張；混到別的文化或沒這塊就擋下', () => {
        assert.equals('common,han', districtAtlases(LAYOUT, CATALOG).join());
        const bad = (item: string): DistrictLayout => ({ ...LAYOUT, items: [{ piece: item, x: 0, base: 0 }] });
        assert.throws(() => districtAtlases(bad('yurt'), CATALOG));
        assert.throws(() => composeDistrict(bad('nothing'), CATALOG, 'summer'));
    });

    return suite;
}

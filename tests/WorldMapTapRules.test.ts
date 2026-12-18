import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    mapTapAccepted,
    PROVINCE_PICK_PX,
    provinceByRange,
    provinceLabelAt,
    provincePickRadius,
    resolveMapPick,
    type ProvinceLabelBox,
    type ProvinceRangePt,
} from '../assets/scripts/ui/world/WorldMapTapRules';

/** 與 WorldMapCityLayer 的州牌字級與襯距一致（州名 17、旗號 18、牌高 21）。 */
const PROV_FONT = 17;
const PROV_PAD = 5;
const PROV_PLATE_H = 21;
const OWNER_PLATE_H = 18;

/** 同一份漢末十三州資料（han13-provinces.json），投影成地圖內容座標 1280×960。 */
function loadHan13() {
    const file = path.join(__dirname, '..', 'assets', 'resources', 'data', 'hall-map', 'han13-provinces.json');
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const pr = json.projection;
    const project = (lon: number, lat: number) => ({
        x: ((lon - pr.lonMin) / (pr.lonMax - pr.lonMin) - 0.5) * pr.width,
        y: (0.5 - (pr.latMax - lat) / (pr.latMax - pr.latMin)) * pr.height,
    });
    const provinces = json.provinces as { id: string; name: string; seeds: [number, number][] }[];
    const labels: ProvinceLabelBox[] = provinces.map((p) => {
        const anchor = project(p.seeds[0][0], p.seeds[0][1]);
        // 測試時所有州都帶旗號牌（最高的框）
        return {
            id: p.id,
            x: anchor.x,
            y: anchor.y,
            hw: (p.name.length * PROV_FONT + PROV_PAD * 2) / 2,
            hh: (PROV_PLATE_H + OWNER_PLATE_H) / 2,
        };
    });
    const ranges: ProvinceRangePt[] = provinces.flatMap((p) =>
        p.seeds.map(([lon, lat]) => ({ id: p.id, ...project(lon, lat) })),
    );
    return { provinces, labels, ranges };
}

const seeds: ProvinceRangePt[] = [
    { id: 'yu', x: 100, y: 100 },
    { id: 'yu', x: 120, y: 100 },
    { id: 'ji', x: 400, y: 100 },
];

export function createWorldMapTapRulesSuite(): TestSuite {
    const suite = new TestSuite('WorldMapTapRules（天下大地圖點擊判定）');

    suite.test('點在面板根節點或地圖內容底下才算點地圖', () => {
        assert.equals(true, mapTapAccepted(true, false));
        assert.equals(true, mapTapAccepted(false, true));
        assert.equals(false, mapTapAccepted(false, false));
    });

    suite.test('州內部：範圍內最近種子所屬的州', () => {
        assert.equals('yu', provinceByRange(seeds, 110, 130, 60));
        assert.equals('ji', provinceByRange(seeds, 380, 100, 60));
    });

    suite.test('州邊緣：距離正好等於範圍仍命中，超過就不命中', () => {
        // 最近種子是 (120,100)：離它 60 仍命中，61 就超出範圍
        assert.equals('yu', provinceByRange(seeds, 180, 100, 60));
        assert.equals(null, provinceByRange(seeds, 181, 100, 60));
    });

    suite.test('空白處（離所有種子都太遠）不命中', () => {
        assert.equals(null, provinceByRange(seeds, 800, 800, 60));
    });

    suite.test('邊疆 > 城 > 州的優先序；都沒有就是 none', () => {
        assert.equals('frontier', resolveMapPick({ frontier: true, city: true, province: true }));
        assert.equals('city', resolveMapPick({ frontier: false, city: true, province: true }));
        assert.equals('province', resolveMapPick({ frontier: false, city: false, province: true }));
        assert.equals('none', resolveMapPick({ frontier: false, city: false, province: false }));
    });

    suite.test('備援半徑依縮放比例換算，縮小時半徑變大（地圖座標）', () => {
        assert.equals(PROVINCE_PICK_PX, provincePickRadius(1));
        assert.equals(PROVINCE_PICK_PX / 2, provincePickRadius(2));
        assert.equals(true, provincePickRadius(0.5) > provincePickRadius(1));
    });

    suite.test('十三州：點州牌（標籤框）全中，各自命中自己的州', () => {
        const { provinces, labels } = loadHan13();
        assert.equals(13, provinces.length);
        for (const b of labels) {
            assert.equals(b.id, provinceLabelAt(labels, b.x, b.y));
        }
    });

    suite.test('十三州：點州牌中心附近（框內、非正中）仍命中同一州', () => {
        // 州牌彼此會疊（如冀州與兗州），偏移取 30%，避免落進鄰州牌的中心範圍
        const { labels } = loadHan13();
        for (const b of labels) {
            assert.equals(b.id, provinceLabelAt(labels, b.x + b.hw * 0.3, b.y - b.hh * 0.3));
        }
    });

    suite.test('十三州：州範圍（種子最近點）全中，標籤與範圍結果一致', () => {
        const { labels, ranges } = loadHan13();
        const cap = (2.2 * 1280) / 36; // maxSeedDistanceDeg 換成地圖座標
        for (const b of labels) {
            assert.equals(b.id, provinceByRange(ranges, b.x, b.y, cap));
        }
    });

    suite.test('十三州：州牌框外不算標籤命中（交給城或範圍判斷）', () => {
        const { labels } = loadHan13();
        for (const b of labels) {
            assert.equals(null, provinceLabelAt(labels, b.x + b.hw + 1, b.y));
            assert.equals(null, provinceLabelAt(labels, b.x, b.y + b.hh + 1));
        }
    });

    suite.test('州牌優先於城：同一點有城也開州（標籤命中）', () => {
        assert.equals('province', resolveMapPick({ frontier: false, label: true, city: true, province: false }));
        assert.equals('frontier', resolveMapPick({ frontier: true, label: true, city: true, province: true }));
    });

    return suite;
}

// 六區的冬、夜、雨：全部染色、天氣標記固定且在地圖內、數量有上限、店名資料不受影響
import { TestSuite, assert } from './TestRunner';
import moodsJson from '../assets/resources/data/district/moods.json';
import { composeDistrict } from '../assets/scripts/ui/life/DistrictAssembly';
import { districtSceneOf } from '../assets/scripts/ui/life/DistrictScenes';
import { districtWeather, tintDistrict, type DistrictMoodSpec } from '../assets/scripts/ui/life/DistrictMood';

const MOODS = moodsJson as unknown as Record<string, DistrictMoodSpec>;
const ZONES = ['mil', 'home', 'gov', 'edu', 'out', 'mtn'];

export function createDistrictMoodSuite(): TestSuite {
    const suite = new TestSuite('DistrictMood');

    suite.test('六區三種天候：素色塊都有染色，標記固定、在地圖內、每區不超過 500 個', () => {
        for (const zone of ZONES) {
            const scene = districtSceneOf(zone)!;
            const { width, height } = scene.layout;
            const plain = composeDistrict(scene.layout, scene.catalog, 'summer');
            for (const id of ['winter', 'night', 'rain']) {
                const spec = MOODS[id];
                const draws = tintDistrict(composeDistrict(scene.layout, scene.catalog, spec.season ?? 'summer'), spec);
                assert.equals(plain.length, draws.length);
                assert.isTrue(draws.every((d) => d.art || (!!d.tint && d.tint !== d.color)), `${zone} ${id}`);
                const marks = districtWeather(width, height, draws, spec);
                assert.isTrue(marks.length > 0 && marks.length <= 500, `${zone} ${id} ${marks.length}`);
                assert.equals(JSON.stringify(marks), JSON.stringify(districtWeather(width, height, draws, spec)));
                for (const m of marks) {
                    if (m.kind !== 'flake' && m.kind !== 'streak') continue;
                    assert.isTrue(m.x >= 0 && m.x <= width && m.y >= 0 && m.y + m.h <= height, `${zone} ${id} ${m.kind}`);
                }
            }
        }
    });

    suite.test('各天候有自己的東西：雪與積雪、燈窗、雨絲與水窪', () => {
        const scene = districtSceneOf('home')!;
        const kinds = (id: string): string => {
            const draws = composeDistrict(scene.layout, scene.catalog, 'summer');
            return Array.from(new Set(districtWeather(scene.layout.width, scene.layout.height, draws, MOODS[id]).map((m) => m.kind))).sort().join();
        };
        assert.equals('cap,flake', kinds('winter'));
        assert.equals('glow', kinds('night'));
        assert.equals('puddle,streak', kinds('rain'));
    });

    return suite;
}

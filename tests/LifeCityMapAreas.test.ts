import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

type Area = { id: string; x: number; y: number; w: number; h: number };
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', f), 'utf8'));

export function createLifeCityMapAreasSuite(): TestSuite {
    const suite = new TestSuite('LifeCityMapAreas');

    suite.test('橫直兩張都有七區、不出框、互不重疊、手機上夠大', () => {
        const ids = (read('life-area-maps.json').areas as { id: string }[]).map((a) => a.id).sort().join();
        const data = read('life-city-map-areas.json');
        // 手機橫放約 844×390、直拿約 390×844（邏輯像素）
        for (const [key, vw, vh] of [['landscape', 780, 390], ['portrait', 390, 720]] as const) {
            const areas = data[key].areas as Area[];
            assert.equals(areas.map((a) => a.id).sort().join(), ids, key);
            for (const a of areas) {
                assert.isTrue(a.x >= 0 && a.y >= 0 && a.x + a.w <= 1 && a.y + a.h <= 1, `${key} ${a.id} 出框`);
                assert.isTrue(a.w * vw >= 44 && a.h * vh >= 44, `${key} ${a.id} 太小`);
                for (const b of areas) {
                    if (a !== b) assert.isTrue(a.x + a.w <= b.x + 1e-3 || b.x + b.w <= a.x + 1e-3 || a.y + a.h <= b.y + 1e-3 || b.y + b.h <= a.y + 1e-3, `${key} ${a.id} 疊到 ${b.id}`);
                }
            }
        }
    });

    return suite;
}

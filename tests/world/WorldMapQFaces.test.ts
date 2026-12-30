/**
 * 大地圖君主 Q 頭面孔對應測試：勢力 id／君主 id 都對得到面孔、未知鍵走代替臉、nation-ruler-map 的君主全涵蓋。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { LORD_FACE_IDS, STAND_IN_FACE_IDS, faceIdFor, otherStandIn } from '../../assets/scripts/ui/world/anim/WorldMapQFaces';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');

export function createWorldMapQFacesSuite(): TestSuite {
    const suite = new TestSuite('WorldMapQFaces');

    suite.test('勢力 id 與君主 id 對到同一張臉', () => {
        assert.equals('sun_quan', faceIdFor('wu'));
        assert.equals('sun_quan', faceIdFor('sun_quan'));
        assert.equals('gong_sun_zan', faceIdFor('gongsunzan'));
        assert.equals('gong_sun_zan', faceIdFor('gongsun_zan'));
        assert.equals('cao_cao', faceIdFor('wei'));
    });

    suite.test('nation-ruler-map 的每位君主與勢力都有專屬面孔（不走代替臉）', () => {
        const map = JSON.parse(fs.readFileSync(path.join(DATA, 'world-stage', 'nation-ruler-map.json'), 'utf8')).nations as Record<string, string>;
        const all = new Set<string>([...STAND_IN_FACE_IDS, ...LORD_FACE_IDS]);
        for (const [nation, ruler] of Object.entries(map)) {
            assert.isTrue(all.has(faceIdFor(nation)));
            assert.equals(faceIdFor(nation), faceIdFor(ruler));
        }
    });

    suite.test('未知鍵（旗色、測試 id）走代替臉；代替臉可互換', () => {
        const id = faceIdFor('#c0392b');
        assert.isTrue((STAND_IN_FACE_IDS as readonly string[]).includes(id));
        assert.isTrue(otherStandIn(id) !== id);
    });
    return suite;
}

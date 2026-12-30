/**
 * 邊疆部族剪影純資料測試（PROG-2-12213）：frontier 段解析、推到地圖邊緣、AnimJob 組裝、六族資料與事件目錄對得上。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { buildFrontierJob, edgePoint, parseFrontier, tribeColorHex } from '../../assets/scripts/ui/world/anim/FrontierGeometry';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');

export function createFrontierGeometrySuite(): TestSuite {
    const suite = new TestSuite('FrontierGeometry');

    suite.test('真實 frontier 段解析出六族，且都有部族色', () => {
        const geo = JSON.parse(fs.readFileSync(path.join(DATA, 'world-geo.v1.json'), 'utf8'));
        const defs = parseFrontier(geo.frontier);
        assert.equals(6, defs.length);
        const tribes = defs.map((d) => d.tribeId).sort().join(',');
        assert.equals('nanman,qiang,shanyue,wuhuan,xianbei,xiongnu', tribes);
        for (const d of defs) assert.isTrue(tribeColorHex(d.tribeId) !== '#6b5a48');
    });

    suite.test('壞條目略過，非陣列回空', () => {
        assert.equals(0, parseFrontier(null).length);
        assert.equals(1, parseFrontier([{ id: 'a', tribeId: 'x', homeLon: 1, homeLat: 2 }, { id: 'b' }, 7]).length);
    });

    suite.test('邊緣剪影：指定邊與最近邊', () => {
        const n = edgePoint({ x: 0.5, y: 0.3 }, 'north');
        assert.isTrue(n.y < 0.05 && n.x === 0.5);
        const w = edgePoint({ x: 0.2, y: 0.5 }, 'west');
        assert.isTrue(w.x < 0.05 && w.y === 0.5);
        const s = edgePoint({ x: 0.4, y: 0.9 });
        assert.isTrue(s.y > 0.95);
        const e = edgePoint({ x: 0.93, y: 0.5 });
        assert.isTrue(e.x > 0.95);
    });

    suite.test('buildFrontierJob：入侵由邊到城，叛亂反向', () => {
        const edge = { x: 0.5, y: 0.03 };
        const city = { x: 0.5, y: 0.3 };
        const inv = buildFrontierJob('j1', 'xiongnu', 'invade', edge, city);
        assert.equals('frontier', inv.kind);
        assert.equals(0.03, inv.path[0].y);
        const rev = buildFrontierJob('j2', 'shanyue', 'revolt', edge, city);
        assert.equals(0.3, rev.path[0].y);
    });

    suite.test('資料：XIONGNU 在 tribeNations；新增六件邊疆事件的 tribeId 都有對應', () => {
        const tuning = JSON.parse(fs.readFileSync(path.join(DATA, 'world-stage', 'world-stage-tuning.json'), 'utf8'));
        assert.equals('bing,yuan', tuning.tribeNations.XIONGNU.join(','));
        const cat = JSON.parse(fs.readFileSync(path.join(DATA, 'world-stage', 'world-event-catalog.json'), 'utf8'));
        const ids = new Set<string>(cat.events.map((e: { id: string }) => e.id));
        assert.equals(cat.events.length, ids.size);
        for (const id of ['barbarian_xiongnu_invasion', 'barbarian_xiongnu_tribute', 'barbarian_xianbei_plunder', 'barbarian_qiang_peace_talks', 'barbarian_shanyue_uprising', 'barbarian_nanman_seven_captures']) {
            const e = cat.events.find((x: { id: string }) => x.id === id);
            assert.isDefined(e);
            assert.isTrue(typeof tuning.tribeNations[e.tribeId] !== 'undefined');
        }
    });

    return suite;
}

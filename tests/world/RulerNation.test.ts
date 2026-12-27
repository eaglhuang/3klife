/**
 * 君主 id → 勢力 id 測試：nation-ruler-map.json 全部君主都找得到勢力、勢力有色、變體與未知 id 不丟例外。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { nationIdOfRuler, normalizeActorKey } from '../../assets/scripts/core/world/RulerNation';
import { nationOfActor } from '../../assets/scripts/ui/world/anim/WorldMapCityOwners';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');
const rulerMap = JSON.parse(fs.readFileSync(path.join(DATA, 'world-stage', 'nation-ruler-map.json'), 'utf8')) as { nations: Record<string, string> };
const nationColors = (JSON.parse(fs.readFileSync(path.join(DATA, 'hall-map', 'hall-map-events.json'), 'utf8')) as { worldMapColors: Record<string, string> }).worldMapColors;

export function createRulerNationSuite(): TestSuite {
    const suite = new TestSuite('RulerNation');

    suite.test('nation-ruler-map 每位君主與每個勢力 id 都對得上勢力，且勢力有顏色', () => {
        const ids = Object.keys(rulerMap.nations);
        assert.isTrue(ids.length >= 14, '至少 14 勢力');
        ids.forEach((nationId) => {
            const ruler = rulerMap.nations[nationId];
            assert.equals(nationId, nationIdOfRuler(ruler), `君主 ${ruler}`);
            assert.equals(nationId, nationIdOfRuler(nationId), `勢力 ${nationId}`);
            assert.isTrue(!!nationColors[nationId], `勢力 ${nationId} 在 worldMapColors 有色`);
            assert.equals(nationId, nationOfActor(ruler, nationColors), `nationOfActor ${ruler}`);
        });
    });

    suite.test('拼音變體與武將檔連字號寫法都認得', () => {
        assert.equals('gongsunzan', nationIdOfRuler('gongsun_zan'));
        assert.equals('gongsunzan', nationIdOfRuler('gongsun-zan'));
        assert.equals('gongsunzan', nationIdOfRuler('GongsunZan'));
        assert.equals('gongsunzan', nationIdOfRuler('gong_sun_zan'));
        assert.equals('lvbu', nationIdOfRuler('lu_bu'));
        assert.equals('lvbu', nationIdOfRuler('lu-bu'));
        assert.equals('nanman', nationIdOfRuler('meng-huo'));
        assert.equals('wei', nationIdOfRuler('cao-cao'));
        assert.equals('kongrong', nationIdOfRuler('kong-rong'));
        assert.equals('gongsun_zan'.replace('_', ''), normalizeActorKey('gongsun_zan'));
    });

    suite.test('武將檔君主 id（generals.json）能對上勢力', () => {
        const generals = JSON.parse(fs.readFileSync(path.join(DATA, 'generals.json'), 'utf8')) as Array<{ id: string }> | { generals: Array<{ id: string }> };
        const list = Array.isArray(generals) ? generals : generals.generals;
        const byId: Record<string, boolean> = {};
        list.forEach((g) => { byId[g.id] = true; });
        Object.keys(rulerMap.nations).forEach((nationId) => {
            const ruler = rulerMap.nations[nationId].replace(/_/g, '-');
            if (byId[ruler]) assert.equals(nationId, nationIdOfRuler(ruler), `generals.json ${ruler}`);
        });
    });

    suite.test('認不得的 id 回 null，不丟例外', () => {
        assert.equals(null, nationIdOfRuler('yuan-shu'));
        assert.equals(null, nationIdOfRuler(''));
        assert.equals(null, nationIdOfRuler(null));
        assert.equals(null, nationIdOfRuler(undefined));
        assert.equals(null, nationIdOfRuler('???'));
        assert.equals(null, nationOfActor('zhang_lu', nationColors));
    });

    return suite;
}

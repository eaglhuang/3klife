/**
 * 受擊火花（總 PM 12/15 B）：6～8 片尖刺、散開直徑約單位寬 0.6 倍、約 0.2 秒淡出
 */
import { assert, TestSuite } from './TestRunner';
import { getBattleJuice, sparkReachScale, sparkSpecFor } from '../assets/scripts/battle/shared/BattleJuice';

export function createBattleSparkShapeSuite(): TestSuite {
    const suite = new TestSuite('BattleSparkShape（受擊火花）');

    suite.test('一般／爆擊／重擊：6～8 片、0.2 秒淡出', () => {
        for (const kind of ['normal', 'crit', 'heavy'] as const) {
            const spec = sparkSpecFor(kind);
            assert.isTrue(spec.count >= 6 && spec.count <= 8, `${kind} 片數 ${spec.count} 應在 6～8`);
            assert.isTrue(Math.abs(spec.sec - 0.2) < 1e-9, `${kind} 淡出秒數 ${spec.sec} 應為 0.2`);
            assert.isTrue(spec.lenPx > spec.widthPx * 4, `${kind} 要是細長尖刺（長 > 4 倍寬）`);
        }
    });

    suite.test('散開直徑約單位寬 0.6 倍：最遠飛行距離不超過半徑', () => {
        const cfg = getBattleJuice().sparks;
        const radius = cfg.unitWidthPx * cfg.diameterUnitMul * 0.5;
        for (const kind of ['normal', 'crit', 'heavy'] as const) {
            const spec = sparkSpecFor(kind);
            const k = sparkReachScale(kind, spec, cfg);
            assert.isTrue(k > 0 && k <= 1, `${kind} 係數 ${k} 應在 (0,1]`);
            assert.isTrue(spec.speedPx * 1.2 * spec.sec * k <= radius + 1e-6, `${kind} 最遠距離超過半徑 ${radius}`);
        }
    });

    suite.test('奧義與擋下不縮放（係數為 1）', () => {
        const cfg = getBattleJuice().sparks;
        assert.equals(1, sparkReachScale('ultimate', sparkSpecFor('ultimate'), cfg));
        assert.equals(1, sparkReachScale('guard', sparkSpecFor('guard'), cfg));
    });

    return suite;
}

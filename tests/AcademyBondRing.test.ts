/**
 * AcademyBondRing — 教官羈絆圈分級（PROG-2-12614）
 *
 * 1. 門檻邊界：39 無圈、40 單圈、59 單圈、60 雙圈、79 雙圈、80 彩圈。
 * 2. 設定檔 academy-bond-rings.json 載入後門檻與色碼正確。
 * 3. 設定缺失或格式錯誤時退回預設值（逐欄位退回）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_BOND_RING_CONFIG,
    DEFAULT_BOND_RING_CONFIG,
    bondRingTier,
    parseBondRingConfig,
} from '../assets/scripts/core/systems/nurture/AcademyBondRing';

export function createAcademyBondRingSuite(): TestSuite {
    const suite = new TestSuite('AcademyBondRing (教官羈絆圈分級 PROG-2-12614)');

    suite.test('門檻邊界：39 無圈、40 單圈、59 單圈、60 雙圈、79 雙圈、80 彩圈', () => {
        assert.equals('none', bondRingTier(39));
        assert.equals('single', bondRingTier(40));
        assert.equals('single', bondRingTier(59));
        assert.equals('double', bondRingTier(60));
        assert.equals('double', bondRingTier(79));
        assert.equals('rainbow', bondRingTier(80));
        assert.equals('rainbow', bondRingTier(100));
        assert.equals('none', bondRingTier(0));
    });

    suite.test('非有限數字視為無圈', () => {
        assert.equals('none', bondRingTier(Number.NaN));
        assert.equals('none', bondRingTier(Number.POSITIVE_INFINITY));
    });

    suite.test('執行期設定與設定檔一致：門檻 40/60/80，彩圈五色', () => {
        assert.equals(40, ACADEMY_BOND_RING_CONFIG.thresholds.single);
        assert.equals(60, ACADEMY_BOND_RING_CONFIG.thresholds.double);
        assert.equals(80, ACADEMY_BOND_RING_CONFIG.thresholds.rainbow);
        assert.equals('#BA7517', ACADEMY_BOND_RING_CONFIG.double.inner);
        assert.equals('#EF9F27', ACADEMY_BOND_RING_CONFIG.double.outer);
        assert.equals(5, ACADEMY_BOND_RING_CONFIG.rainbow.colors.length);
        assert.equals('#E24B4A', ACADEMY_BOND_RING_CONFIG.rainbow.colors[0]);
        assert.equals('#7F77DD', ACADEMY_BOND_RING_CONFIG.rainbow.colors[4]);
    });

    suite.test('缺設定（null／undefined／非物件）回預設值', () => {
        assert.equals(JSON.stringify(DEFAULT_BOND_RING_CONFIG), JSON.stringify(parseBondRingConfig(undefined)));
        assert.equals(JSON.stringify(DEFAULT_BOND_RING_CONFIG), JSON.stringify(parseBondRingConfig(null)));
        assert.equals(JSON.stringify(DEFAULT_BOND_RING_CONFIG), JSON.stringify(parseBondRingConfig('bad')));
    });

    suite.test('門檻壞掉（非數字或順序顛倒）整組退回預設門檻', () => {
        const bad = parseBondRingConfig({ thresholds: { single: 70, double: 60, rainbow: 80 } });
        assert.equals(40, bad.thresholds.single);
        const text = parseBondRingConfig({ thresholds: { single: '40', double: 60, rainbow: 80 } });
        assert.equals(60, text.thresholds.double);
    });

    suite.test('色碼不合法的欄位退回預設，合法欄位保留', () => {
        const cfg = parseBondRingConfig({
            thresholds: { single: 30, double: 50, rainbow: 90 },
            single: { color: 'silver' },
            double: { inner: '#123456', outer: 'red' },
            rainbow: { colors: ['#E24B4A', 'nope'] },
        });
        assert.equals(30, cfg.thresholds.single);
        assert.equals(90, cfg.thresholds.rainbow);
        assert.equals(DEFAULT_BOND_RING_CONFIG.single.color, cfg.single.color);
        assert.equals('#123456', cfg.double.inner);
        assert.equals(DEFAULT_BOND_RING_CONFIG.double.outer, cfg.double.outer);
        assert.equals(DEFAULT_BOND_RING_CONFIG.rainbow.colors.length, cfg.rainbow.colors.length);
    });

    suite.test('自訂門檻生效：bondRingTier 依傳入設定判定', () => {
        const cfg = parseBondRingConfig({ thresholds: { single: 10, double: 20, rainbow: 30 } });
        assert.equals('single', bondRingTier(10, cfg));
        assert.equals('double', bondRingTier(20, cfg));
        assert.equals('rainbow', bondRingTier(30, cfg));
    });

    return suite;
}

/**
 * LifeChibiBodyScale — Q 版全身圖身高修正測試
 *
 * 驗證：資料合法；修正後每人身體一樣高；帶長兵器的人放大；路徑各種寫法結果相同；沒列到的圖不修正。
 */
import { assert, TestSuite } from './TestRunner';
import { chibiBodyFit, type ChibiBodyFile } from '../assets/scripts/ui/life/LifeChibiBodyScale';
import bodyJson from '../assets/resources/data/life-chibi-body-scale.json';

const file = bodyJson as unknown as ChibiBodyFile;

export function createLifeChibiBodyScaleSuite(): TestSuite {
    const suite = new TestSuite('LifeChibiBodyScale');

    suite.test('資料合法，修正後身體一樣高', () => {
        for (const [name, b] of Object.entries(file.bodies)) {
            assert.isTrue(b.head >= 0 && b.head < 0.4 && b.foot > 0.9 && b.foot <= 1, `${name} 頭腳位置`);
            assert.isTrue(b.centerX > 0.3 && b.centerX < 0.7, `${name} 中線`);
            const fit = chibiBodyFit(file, name);
            assert.isTrue(Math.abs((b.foot - b.head) * fit.scale - file.refBody) < 1e-9, `${name} 身高不一致`);
            assert.isTrue(fit.scale > 0.85 && fit.scale < 1.35, `${name} 倍數過大或過小`);
        }
    });

    suite.test('長矛、高翎的人要放大', () => {
        for (const n of ['yu_jin', 'zhang_he', 'xiahou_dun', 'zhang_liao', 'lu_bu']) {
            assert.isTrue(chibiBodyFit(file, n).scale > 1.05, n);
        }
    });

    suite.test('路徑寫法不同結果相同；沒列到的不修正', () => {
        const a = chibiBodyFit(file, 'yu_jin').scale;
        assert.equals(a, chibiBodyFit(file, 'sprites/generals/chibi/yu_jin_chibi').scale);
        assert.equals(a, chibiBodyFit(file, 'sprites/generals/chibi/yu_jin_chibi/texture').scale);
        for (const n of ['no_such_person', 'constructor']) {
            const f = chibiBodyFit(file, n);
            assert.equals('1,0,0.5', [f.scale, f.footDrop, f.centerX].join(','));
        }
    });

    return suite;
}

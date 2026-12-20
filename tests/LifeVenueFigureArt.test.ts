/**
 * LifeVenueFigureArt — 店內小人圖路徑與缺圖退回測試（PROG-2-12532）
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { GENERIC_CHIBI_PATH, chibiPathOf, missingChibiIds, pickVenueFigurePath } from '../assets/scripts/ui/life/LifeVenueFigureArt';

export function createLifeVenueFigureArtSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueFigureArt (店內小人圖 PROG-2-12532)');

    suite.test('路徑：連字號轉底線並加 _chibi', () => {
        assert.equals('sprites/generals/chibi/guan_yu_chibi', chibiPathOf('guan-yu'));
        assert.equals('sprites/generals/chibi/liu_bei_chibi', chibiPathOf('liu-bei'));
    });

    suite.test('缺圖退回：自己的圖優先；沒有預設回 null；明確允許才用共用替身', () => {
        const have = new Set(['sprites/generals/chibi/guan_yu_chibi', GENERIC_CHIBI_PATH]);
        const exists = (p: string): boolean => have.has(p);
        assert.equals('sprites/generals/chibi/guan_yu_chibi', pickVenueFigurePath('guan-yu', exists));
        assert.equals(null, pickVenueFigurePath('cao-cao', exists));
        assert.equals(GENERIC_CHIBI_PATH, pickVenueFigurePath('cao-cao', exists, true));
        assert.equals(null, pickVenueFigurePath('cao-cao', () => false, true));
    });

    suite.test('缺圖清單：只列沒有對應圖檔的武將', () => {
        const miss = missingChibiIds(['guan-yu', 'cao-cao', 'liu-bei'], ['guan_yu_chibi', 'liu_bei_chibi', 'generic_chibi']);
        assert.equals('cao-cao', miss.join(','));
    });

    return suite;
}

/**
 * OrientationDesignSize.test.ts — 設計解析度純函式與方向解析的邊界（戰鬥進場依視窗方向重算）
 */
import { assert, TestSuite } from './TestRunner';
import { designSizeFor, LANDSCAPE_DESIGN, PORTRAIT_DESIGN } from '../assets/scripts/ui/core/OrientationDesignSize';
import { resolveOrientation } from '../assets/scripts/ui/core/OrientationCore';

export function createOrientationDesignSizeSuite(): TestSuite {
    const suite = new TestSuite('OrientationDesignSize (設計解析度依方向)');

    suite.test('直式 → 1080×1920', () => {
        const d = designSizeFor(true);
        assert.equals(1080, d.width);
        assert.equals(1920, d.height);
    });

    suite.test('橫式 → 1920×1080', () => {
        const d = designSizeFor(false);
        assert.equals(1920, d.width);
        assert.equals(1080, d.height);
    });

    suite.test('直式與橫式寬高互換，且回傳新物件不共用常數參照', () => {
        const p = designSizeFor(true);
        const l = designSizeFor(false);
        assert.equals(PORTRAIT_DESIGN.width, p.width);
        assert.equals(LANDSCAPE_DESIGN.width, l.width);
        assert.equals(p.height, l.width);
        assert.equals(l.height, p.width);
        p.width = 1;
        assert.equals(1080, designSizeFor(true).width);
    });

    suite.test('邊界正方形視窗（寬＝高）解析為橫式，設計解析度不會退成直式', () => {
        const o = resolveOrientation('auto', 1024, 1024, [], null);
        assert.equals('landscape', o);
        assert.equals(1920, designSizeFor(o === 'portrait').width);
    });

    return suite;
}

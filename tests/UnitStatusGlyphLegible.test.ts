/**
 * UnitStatusGlyphLegible — 頭頂 buff 圖示字級視覺開關（預設關，開時字級 ≥ 24px 有效可讀）
 */
import { statusGlyphFontSize, STATUS_GLYPH_FONT_SIZE, STATUS_GLYPH_FONT_SIZE_LEGIBLE } from '../assets/scripts/battle/shared/UnitStatusIcons';
import { TestSuite, assert } from './TestRunner';

const NAME_PLATE_SCALE = 0.7;

export function createUnitStatusGlyphLegibleSuite(): TestSuite {
    const suite = new TestSuite('UnitStatusGlyphLegible (buff 圖示字級可讀性)');

    suite.test('預設（開關關）字級維持 32，行為與現況相同', () => {
        assert.equals(statusGlyphFontSize(false), 32);
        assert.equals(statusGlyphFontSize(false), STATUS_GLYPH_FONT_SIZE);
    });

    suite.test('開關開時字級為 36', () => {
        assert.equals(statusGlyphFontSize(true), 36);
        assert.equals(statusGlyphFontSize(true), STATUS_GLYPH_FONT_SIZE_LEGIBLE);
    });

    suite.test('開關開時有效字級 ≥ 24px，且比現況大', () => {
        const effective = statusGlyphFontSize(true) * NAME_PLATE_SCALE;
        assert.isTrue(effective >= 24, `effective=${effective}`);
        assert.isTrue(statusGlyphFontSize(true) > statusGlyphFontSize(false));
    });

    return suite;
}

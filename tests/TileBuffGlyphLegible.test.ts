// 格子 buff 字可讀性：「命」等圖示字與數量字有效字級 ≥24px（棋盤世界縮放 1），字級不得回退到 20
import { TILE_BUFF_AMOUNT_FONT_SIZE, TILE_BUFF_GLYPH_FONT_SIZE } from '../assets/scripts/battle/shared/TileBuffVfxMath';
import { TestSuite, assert } from './TestRunner';

export function createTileBuffGlyphLegibleSuite(): TestSuite {
    const suite = new TestSuite('TileBuffGlyphLegible (格子 buff 字可讀性)');

    suite.test('圖示字字級 ≥ 24px', () => {
        assert.isTrue(TILE_BUFF_GLYPH_FONT_SIZE >= 24, `glyph=${TILE_BUFF_GLYPH_FONT_SIZE}`);
    });

    suite.test('數量字字級 ≥ 24px', () => {
        assert.isTrue(TILE_BUFF_AMOUNT_FONT_SIZE >= 24, `amount=${TILE_BUFF_AMOUNT_FONT_SIZE}`);
    });

    suite.test('圖示字不超過圖示圓（36）的高度，不溢出', () => {
        assert.isTrue(TILE_BUFF_GLYPH_FONT_SIZE + 2 <= 36, 'line height fits the 36px icon box');
    });

    return suite;
}

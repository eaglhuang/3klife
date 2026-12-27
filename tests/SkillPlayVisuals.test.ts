/** 練習小遊戲畫面算式：棋盤格線、刻章字形、角力位移、玩法區高度與台詞字級接線 */
import { TestSuite, assert } from './TestRunner';
import { chessGridLines } from '../assets/scripts/core/life/skillplay/games/ChessPlay';
import { SEAL_GLYPHS, SEAL_SIZE, sealGlyphCells, sealLinks } from '../assets/scripts/core/life/skillplay/games/SealCarvingPlay';
import { wrestlePose } from '../assets/scripts/core/life/skillplay/games/WrestlingPlay';
import { practiceChromeRects, practicePlayRect, practicePlayShrink } from '../assets/scripts/ui/life/LifeSkillPracticeFit';

const suite = new TestSuite('SkillPlayVisuals');

suite.test('棋盤格線畫在各格中心', () => {
    const lines = chessGridLines(500, 250);
    assert.equals(lines.length, 10);
    assert.equals(lines[0].join(), [50, 25, 50, 225].join());
    assert.equals(lines[1].join(), [50, 25, 450, 25].join());
});

suite.test('每個印文字形剛好 10 格且筆畫相連關係對稱', () => {
    for (const glyph of SEAL_GLYPHS) {
        const cells = new Set(sealGlyphCells(glyph));
        assert.equals(cells.size, 10);
        for (const i of cells) {
            const m = sealLinks((j) => cells.has(j), i);
            if (m & 1) assert.isTrue((sealLinks((j) => cells.has(j), i + SEAL_SIZE) & 4) !== 0);
            if (m & 2) assert.isTrue((sealLinks((j) => cells.has(j), i + 1) & 8) !== 0);
        }
    }
});

suite.test('角力：佔上風兩人一起往對手側移，出力前頂、爆發後仰', () => {
    assert.isTrue(wrestlePose(0.5, 0, false).opponent > wrestlePose(0, 0, false).opponent);
    assert.isTrue(wrestlePose(-0.5, 0, false).self < 0);
    assert.isTrue(wrestlePose(0, 1, false).self > 0);
    assert.isTrue(wrestlePose(0, 0, true).self < 0);
});

suite.test('玩法區長到標題列下緣，直式比原本 0.65 高；轉向只縮不放大', () => {
    const chrome = practiceChromeRects(1015, 1269, 122, 266, false);
    const r = practicePlayRect(1269, chrome);
    assert.isTrue(r[1] + r[3] > 0.78);
    assert.isTrue((r[1] + r[3]) * 1269 <= chrome.title.y);
    assert.isTrue(chrome.timer.y + chrome.timer.h <= chrome.close.y, '計時列在關閉鈕之下');
    const land = practicePlayRect(499, practiceChromeRects(1013, 499, 88, 192, false));
    assert.isTrue(practicePlayShrink(r, land) < 1);
    assert.equals(practicePlayShrink(land, r), 1);
});

export function createSkillPlayVisualsSuite(): TestSuite {
    return suite;
}

/** LifeVenueCardLayout：店內選中武將時，卡、互動鈕、底部鈕、信封互不重疊且在畫面內 */
import { assert, TestSuite } from './TestRunner';
import { layoutBottomRow, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { clearOfFigures, venueCardLayout, venueEnvelopeRect, venueLiftDy } from '../assets/scripts/ui/life/LifeVenueCardLayout';

export function createLifeVenueCardLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueCardLayout (店內選中武將版面)');

    for (const [name, w, h] of [['直拿', 390, 844], ['橫拿', 844, 390]] as const) {
        suite.test(`${name} ${w}×${h}：卡與鈕不重疊、鈕≥44、不超出畫面`, () => {
            const rels = h > w ? [0.36, 0.3] : [0.17, 0.105];
            // 一般店三顆；工作坊多一顆「來打工」
            for (const extra of [[], [h > w ? 0.3 : 0.12]]) {
                const row = layoutBottomRow(w, h, [...rels, ...extra]);
                const bottom: Rect[] = [row.find, ...row.others];
                const at = venueCardLayout(w, h, bottom);
                const d = at.radial.d;
                assert.isTrue(d >= 44);
                assert.equals(6, at.radial.buttons.length);
                const buttons = at.radial.buttons.map((b) => ({ x: b.x - d / 2, y: b.y - d / 2, w: d, h: d }));
                const env = venueEnvelopeRect(w, h, h / 2 - h * 0.15, buttons);
                const all: Rect[] = [at.card, ...buttons, ...bottom, env];
                all.forEach((a, i) => {
                    assert.isTrue(a.x >= -w / 2 && a.x + a.w <= w / 2 && a.y >= -h / 2 && a.y + a.h <= h / 2, `超出畫面 ${i}`);
                    all.forEach((b, j) => { if (i < j) assert.isFalse(rectsOverlap(a, b), `重疊 ${i}/${j}`); });
                });
                assert.equals(h > w ? 3 : 2, new Set(at.radial.buttons.map((b) => b.x)).size);
                if (h > w) for (const b of buttons) assert.isTrue(b.y >= at.card.y + at.card.h, '鈕要在卡上方');
                else for (const b of buttons) assert.isTrue(b.x >= at.card.x + at.card.w, '鈕要在卡右側');
            }
        });
    }

    suite.test('鏡頭上移有上限；練習熱點讓開人物', () => {
        assert.equals(0, venueLiftDy(844, [], 0));
        const dy = venueLiftDy(844, [{ footY: -320, headY: -70 }], -100);
        assert.isTrue(dy > 0 && dy <= 844 * 0.2);
        const figure = { x: -40, y: -100, w: 80, h: 200 };
        const moved = clearOfFigures({ x: -30, y: 40, w: 60, h: 44 }, [figure], 390, 844);
        assert.isFalse(rectsOverlap(moved, figure));
        const free = { x: 100, y: 0, w: 60, h: 44 };
        assert.equals(free, clearOfFigures(free, [figure], 390, 844));
    });

    return suite;
}

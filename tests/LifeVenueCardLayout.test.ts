/** LifeVenueCardLayout：店內選中武將時，卡、互動鈕、底部鈕、信封互不重疊且在畫面內 */
import { assert, TestSuite } from './TestRunner';
import { layoutBottomRow, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { clearOfFigures, venueCardLayout, venueCardLeftFor, venueCardLeftOf, venueEnvelopeRect, venueLiftDy } from '../assets/scripts/ui/life/LifeVenueCardLayout';
import { rosterRailLayout } from '../assets/scripts/ui/life/LifeVenueRosterRail';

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

    // 呼叫端實際用的判斷：直拿回 null、橫拿才讓開頭像欄
    suite.test('venueCardLeftFor：直拿回 null（不讓欄）', () => {
        const rail: Rect[] = [{ x: -190, y: -100, w: 60, h: 60 }];
        assert.equals(null, venueCardLeftFor(390, 844, rail));
        assert.equals(null, venueCardLeftFor(1080, 1920, rail));
    });

    suite.test('venueCardLeftFor：橫拿回 venueCardLeftOf 的結果（讓開欄）', () => {
        const rail: Rect[] = [{ x: -400, y: -100, w: 60, h: 60 }];
        assert.equals(venueCardLeftOf(844, 390, rail), venueCardLeftFor(844, 390, rail));
        assert.isTrue((venueCardLeftFor(844, 390, rail) ?? -Infinity) >= -400 + 60);
    });

    // 橫拿店內：左側頭像欄（rail）在前，卡的左緣要讓開欄；卡與六鈕、底部鈕、欄都不重疊、不出畫面
    for (const [w, h] of [[844, 390], [1200, 555], [2340, 1080]] as const) {
        for (const count of [1, 3, 6, 8]) {
            suite.test(`橫拿 ${w}×${h} 頭像欄 ${count} 人：卡避開欄、不壓鈕`, () => {
                const lay = rosterRailLayout(count, { w, h, portrait: false });
                const rail: Rect[] = [...lay.slots, ...(lay.prev ? [lay.prev] : []), ...(lay.next ? [lay.next] : [])];
                const cardX = venueCardLeftFor(w, h, rail);
                assert.isTrue(cardX !== null, '橫拿要有 cardX');
                assert.isTrue((cardX ?? -Infinity) >= Math.max(...rail.map((r) => r.x + r.w)), '卡左緣要在欄右緣之後');
                const row = layoutBottomRow(w, h, [0.17, 0.105, 0.12]);
                const bottom: Rect[] = [row.find, ...row.others];
                const at = venueCardLayout(w, h, [...bottom, ...rail], cardX);
                const d = at.radial.d;
                assert.isTrue(d >= 44);
                const buttons = at.radial.buttons.map((b) => ({ x: b.x - d / 2, y: b.y - d / 2, w: d, h: d }));
                const all: Rect[] = [at.card, ...buttons, ...bottom, ...rail];
                all.forEach((a, i) => {
                    assert.isTrue(a.x >= -w / 2 && a.x + a.w <= w / 2 && a.y >= -h / 2 && a.y + a.h <= h / 2, `超出畫面 ${i}`);
                    all.forEach((b, j) => { if (i < j) assert.isFalse(rectsOverlap(a, b), `重疊 ${i}/${j}`); });
                });
            });
        }
    }

    suite.test('鏡頭上移有上限；練習熱點讓開人物', () => {
        assert.equals(0, venueLiftDy(844, [], 0));
        const dy = venueLiftDy(844, [{ footY: -320, headY: -70 }], -100);
        assert.isTrue(dy > 0 && dy <= 844 * 0.2);
        const figure = { x: -40, y: -100, w: 80, h: 200 };
        const moved = clearOfFigures({ x: -30, y: 40, w: 60, h: 44 }, [figure], 390, 844, [figure]);
        assert.isFalse(rectsOverlap(moved, figure));
        const free = { x: 100, y: 0, w: 60, h: 44 };
        assert.equals(free, clearOfFigures(free, [figure], 390, 844, [figure]));
    });

    return suite;
}

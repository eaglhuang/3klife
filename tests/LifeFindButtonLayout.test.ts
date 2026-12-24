/**
 * LifeFindButtonLayout.test.ts — 共用「找人」鈕的位置與大小（純函式）
 * 鎖住：直式（1080x1920、390x844）與橫式（1920x1080、844x390）的觸控高度、
 * 不超出畫面、不與 avoid 重疊、碰到就往上、仍放不下再往左、放不下則 fits=false；Rect 的 x 是左緣。
 */
import { assert, TestSuite } from './TestRunner';
import { layoutMailEnvelope, mailEnvelopeSize } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import {
    FIND_BUTTON_MIN_H_LANDSCAPE, FIND_BUTTON_MIN_H_PORTRAIT, findButtonSize, layoutFindButton, rectsOverlap, unitOf,
    type Rect,
} from '../assets/scripts/ui/life/LifeFindButtonLayout';

function insideCanvas(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 && r.y >= -h / 2 && r.x + r.w <= w / 2 && r.y + r.h <= h / 2;
}

const SIZES: Array<[number, number, boolean]> = [
    [1080, 1920, true], [390, 844, true], [1920, 1080, false], [844, 390, false],
];

export function createLifeFindButtonLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeFindButtonLayout (共用找人鈕位置)');

    suite.test('大小達標：直式高度至少 56u、橫式至少 44u（u＝短邊／390）；直式比橫式大', () => {
        SIZES.forEach(([w, h, portrait]) => {
            const u = unitOf(w, h);
            const s = findButtonSize(w, h);
            assert.equals(portrait, s.portrait);
            const min = portrait ? FIND_BUTTON_MIN_H_PORTRAIT : FIND_BUTTON_MIN_H_LANDSCAPE;
            assert.isTrue(s.h >= min * u - 1e-9, `${w}x${h} 高度 ${s.h} 不足 ${min}u`);
        });
        const p = findButtonSize(390, 844);
        const l = findButtonSize(844, 390);
        assert.isTrue(p.h > l.h, '直式高度大於橫式');
    });

    suite.test('無 avoid：四種畫面都在右下角、不出界', () => {
        SIZES.forEach(([w, h]) => {
            const b = layoutFindButton(w, h);
            assert.isTrue(b.fits);
            assert.isTrue(insideCanvas(b, w, h), `${w}x${h} 出界`);
            assert.isTrue(b.x > 0, '靠右');
            assert.isTrue(b.y < 0, '靠下');
        });
    });

    suite.test('碰到 avoid 就往上移一格；不重疊、不出界', () => {
        const w = 390;
        const h = 844;
        const base = layoutFindButton(w, h);
        const avoid: Rect[] = [{ x: base.x - 4, y: base.y - 4, w: base.w + 8, h: base.h + 8 }];
        const moved = layoutFindButton(w, h, avoid);
        assert.isTrue(moved.fits);
        assert.isTrue(moved.y > base.y, '往上移');
        assert.equals(base.x, moved.x, '同一欄');
        assert.isFalse(rectsOverlap(moved, avoid[0]));
        assert.isTrue(insideCanvas(moved, w, h));
    });

    suite.test('往上放不下就往左移；Rect 的 x 是左緣', () => {
        const w = 390;
        const h = 844;
        const base = layoutFindButton(w, h);
        // 一整欄都被擋住（高到頂）：只留左側一欄可放
        const column: Rect = { x: base.x - 2, y: -h / 2, w: base.w + 4, h: h };
        const out = layoutFindButton(w, h, [column]);
        assert.isTrue(out.fits);
        assert.isTrue(out.x + out.w <= column.x, '整個落在欄位左邊');
        assert.isFalse(rectsOverlap(out, column));
        assert.isTrue(insideCanvas(out, w, h));
    });

    suite.test('全畫面都被擋：fits=false，不回傳會重疊的位置', () => {
        const w = 390;
        const h = 844;
        const full: Rect = { x: -w / 2, y: -h / 2, w, h };
        const out = layoutFindButton(w, h, [full]);
        assert.isFalse(out.fits);
    });

    suite.test('多個 avoid 同時存在時仍不重疊（橫式、直式）', () => {
        SIZES.forEach(([w, h]) => {
            const b0 = layoutFindButton(w, h);
            const avoid: Rect[] = [
                { x: b0.x - 6, y: b0.y - 6, w: b0.w + 12, h: b0.h * 1.5 },
                { x: -w / 2, y: -h / 2, w: w * 0.3, h: h * 0.1 },
            ];
            const out = layoutFindButton(w, h, avoid);
            if (out.fits) {
                assert.isTrue(insideCanvas(out, w, h), `${w}x${h} 出界`);
                avoid.forEach((a) => assert.isFalse(rectsOverlap(out, a), `${w}x${h} 與 avoid 重疊`));
            }
        });
    });

    suite.test('rectsOverlap：只貼邊不算重疊', () => {
        assert.isFalse(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 }));
        assert.isTrue(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 }));
    });

    suite.test('信封鈕：直式比橫式大；貼找人鈕右緣、在它正上方', () => {
        const land = mailEnvelopeSize(844, 390);
        const port = mailEnvelopeSize(390, 844);
        assert.isTrue(port.w > land.w);
        const find = layoutFindButton(1280, 720, []);
        const box = layoutMailEnvelope(1280, 720, find, []);
        assert.isTrue(box.fits);
        assert.equals(find.x + find.w, box.x + box.w);
        assert.isTrue(box.y >= find.y + find.h);
    });

    suite.test('信封鈕：碰到 avoid 就往上；全擋住則 fits=false', () => {
        const find = layoutFindButton(390, 844, []);
        const base = layoutMailEnvelope(390, 844, find, []);
        const blocked = layoutMailEnvelope(390, 844, find, [base]);
        assert.isTrue(blocked.fits);
        assert.isTrue(blocked.y > base.y);
        assert.isFalse(layoutMailEnvelope(390, 844, find, [{ x: -195, y: -422, w: 390, h: 844 }]).fits);
    });

    return suite;
}

/**
 * LifeVenueHintBanner — 空店說明框不跨畫面中央（5444 第 3 點）
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { hintBoxRect } from '../assets/scripts/ui/life/cocos/LifeVenueFigureLayer';
import { FIND_BUTTON_MIN_H_LANDSCAPE, FIND_BUTTON_MIN_H_PORTRAIT, layoutFindButton, unitOf } from '../assets/scripts/ui/life/LifeFindButtonLayout';

export function createLifeVenueHintBannerSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueHintBanner (空店說明框)');
    const text = '店裡暫時沒人，等會兒再來看看。';
    const rect = { x: 0, y: 0, w: 390, h: 844 };
    // 遊戲實際設計尺寸（OrientationCore.ts:8-9 LANDSCAPE_DESIGN / PORTRAIT_DESIGN）；店內底圖 rect 為 LifeProtoScene.ts:4882-4883 的 venueArtRect，y 皆為 -h/2、h 為畫面高
    const designs = [
        { name: '橫式 1920×1080', w: 1920, h: 1080, minTouch: FIND_BUTTON_MIN_H_LANDSCAPE },
        { name: '直式 1080×1920', w: 1080, h: 1920, minTouch: FIND_BUTTON_MIN_H_PORTRAIT },
    ];
    for (const d of designs) {
        suite.test(`${d.name}：空店說明框底緣高於底列頂緣至少 8，且不出畫面`, () => {
            const r = { x: -d.w / 2, y: -d.h / 2, w: d.w, h: d.h, viewW: d.w };
            const b = hintBoxRect(r, text);
            // 底列＝找人鈕那一列（LifeProtoScene.ts:2294 relayout；LifeFindButtonLayout.ts layoutFindButton），其他底鈕與它同 y、同高
            const bar = layoutFindButton(d.w, d.h, []);
            assert.isTrue(bar.h >= d.minTouch * unitOf(d.w, d.h), '底列高度低於觸控最小值');
            assert.isTrue(b.y >= bar.y + bar.h + 8, '框底緣未高於底列頂緣至少 8');
            assert.isTrue(b.y + b.h <= d.h / 2, '框超出畫面上緣');
        });
    }

    suite.test('空店說明框落在畫面下四分之一，不橫切中央', () => {
        const b = hintBoxRect(rect, text);
        assert.isTrue(b.y >= rect.y, '框不可低於畫面下緣');
        assert.isTrue(b.y + b.h <= rect.y + rect.h * 0.25, '框頂應在下四分之一之內');
    });

    suite.test('空店說明框寬不超過畫面寬的 6 成，且水平置中', () => {
        const b = hintBoxRect(rect, text);
        assert.isTrue(b.w <= rect.w * 0.6, '框寬超過 0.6 × 畫面寬');
        assert.equals(rect.x + rect.w / 2, b.x + b.w / 2, '框應水平置中');
    });

    suite.test('找人鈕被 avoid 推上去時，空店說明框跟著上移（同一個 avoid）', () => {
        const r = { x: -960, y: -540, w: 1920, h: 1080, viewW: 1920 };
        const bar0 = layoutFindButton(1920, 1080, []);
        const avoid = [{ x: bar0.x, y: bar0.y, w: bar0.w, h: bar0.h }];
        const bar1 = layoutFindButton(1920, 1080, avoid);
        assert.isTrue(bar1.y > bar0.y, '前提：avoid 應把找人鈕往上推');
        const b = hintBoxRect(r, text, avoid);
        assert.isTrue(b.y >= bar1.y + bar1.h + 8, '框底緣未高於被推上去的找人鈕頂緣至少 8');
    });

    return suite;
}

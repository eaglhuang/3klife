/**
 * LifeFirstGuideNoOverlap — 大街教學泡泡不蓋時段「跳過」鈕；泡泡字級至少 14 CSS px
 */
import { TestSuite, assert } from './TestRunner';
import { firstGuideFontSize, firstGuideRect } from '../assets/scripts/ui/life/LifeFirstGuide';
import { placeSlotSkipButton, slotSkipBlockedRects } from '../assets/scripts/ui/life/LifeSlotSkip';
import { resolveLifeUiLayout } from '../assets/scripts/ui/life/ScenePanelController';
import { treasuryBarLayout, type Rect } from '../assets/scripts/ui/life/LifeLayoutMetrics';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';

const SIZES = [{ w: 412, h: 892 }, { w: 892, h: 412 }, { w: 1080, h: 2337 }, { w: 2337, h: 1080 }];
const hit = (a: Rect, b: Rect): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

export function createLifeFirstGuideNoOverlapSuite(): TestSuite {
    const suite = new TestSuite('LifeFirstGuideNoOverlap');

    suite.test('直拿 412、橫拿 892：跳過鈕放得下且不蓋教學泡泡', () => {
        for (const s of SIZES) {
            const L = resolveLifeUiLayout(s.w, s.h);
            const bar = treasuryBarLayout(L.slotBadge, s.w, s.h, '黃金 99999  銀兩 99999（≈ 黃金 99）', '欠薪 3 季');
            const guide = firstGuideRect(s.w, s.h, streetTopBarH(s.w, s.h) / s.h);
            const r = placeSlotSkipButton({ viewW: s.w, viewH: s.h, badge: L.slotBadge, bar: bar.bar, arrears: bar.arrears, blocked: [...slotSkipBlockedRects(s.w, s.h), guide] });
            assert.isTrue(r !== null, `${s.w}x${s.h} 跳過鈕放不下`);
            assert.isFalse(hit(r as Rect, guide), `${s.w}x${s.h} 蓋住教學泡泡`);
        }
    });

    suite.test('泡泡字級換成 CSS px 至少 14', () => {
        for (const s of SIZES) {
            const cssPerUnit = 412 / Math.min(s.w, s.h);
            const css = firstGuideFontSize(s.w, s.h) * (Math.min(s.w, s.h) > 500 ? cssPerUnit : 1);
            assert.isTrue(css >= 14, `${s.w}x${s.h} 字 ${css}`);
        }
    });

    return suite;
}

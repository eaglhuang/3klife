/** 「有故事」小泡泡掛頭像右上角：不蓋臉、不進名冊欄（直 390x844、橫 844x390） */
import { TestSuite, assert } from './TestRunner';
import { placeCornerBadge, type BubbleRect } from '../assets/scripts/ui/life/LifeBubblePlace';
import { rosterRailLayout } from '../assets/scripts/ui/life/LifeVenueRosterRail';

const hit = (a: BubbleRect, b: BubbleRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createLifeStreetBadge1228Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetBadge1228（有故事泡泡右上角）');

    suite.test('直橫：空著時在右上角；右上有臉就換邊，不蓋任何臉', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const view = { l: -w / 2, r: w / 2, b: -h / 2, t: h / 2 };
            const at = placeCornerBadge(0, 0, 32, 44, 23, view, []);
            assert.isTrue(at.x > 0 && at.y > 0, `${w}x${h} 右上角`);
            const face = { x: 10, y: 10, w: 60, h: 60 };
            const moved = { ...placeCornerBadge(0, 0, 32, 44, 23, view, [face]), w: 44, h: 23 };
            assert.isTrue(!hit(moved, face), `${w}x${h} 不蓋臉`);
        }
    });

    suite.test('橫版：人在名冊欄邊，泡泡不進左側欄', () => {
        const rail = rosterRailLayout(6, { w: 844, h: 390, portrait: false, topFrac: 0.34 });
        const right = Math.max(...rail.slots.map((r) => r.x + r.w));
        const view = { l: right, r: 422, b: -195, t: 195 };
        for (const cx of [right - 10, right + 10, right + 40]) {
            const at = placeCornerBadge(cx, 0, 16, 44, 23, view, []);
            assert.isTrue(at.x >= right, `cx=${cx} x=${at.x}`);
        }
    });

    return suite;
}

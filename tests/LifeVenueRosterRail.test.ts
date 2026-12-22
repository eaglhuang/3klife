/**
 * LifeVenueRosterRail — 方形大頭照欄的排版與捲動
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { ROSTER_RAIL_MAX, rosterRailLayout, RosterRailScroll, type RailRect } from '../assets/scripts/ui/life/LifeVenueRosterRail';

const LANDS = [[1920, 1080], [2337, 1080], [1440, 1080]] as const;
const PORTS = [[1080, 1920], [1080, 2337]] as const;

export function createLifeVenueRosterRailSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueRosterRail (方形大頭照欄)');

    suite.test('橫式直排靠左、直式橫排在上半部；照片方形、不重疊、不出畫面', () => {
        for (const [w, h, portrait] of [...LANDS.map((s) => [...s, false] as const), ...PORTS.map((s) => [...s, true] as const)]) {
            for (let n = 1; n <= 10; n++) {
                const lay = rosterRailLayout(n, { w, h, portrait });
                assert.isTrue(lay.slots.length >= 1 && lay.slots.length <= Math.min(n, ROSTER_RAIL_MAX), `${n} 人顯示 ${lay.slots.length}`);
                assert.equals(lay.slots.length < n, lay.next !== null, `${w}x${h} ${n} 人：放不下才有箭頭`);
                const all: RailRect[] = [...lay.slots, lay.prev, lay.next].filter((r): r is RailRect => r !== null);
                for (const r of all) assert.isTrue(r.x >= -w / 2 && r.x + r.w <= w / 2 && r.y >= -h / 2 && r.y + r.h <= h / 2, `${w}x${h} 出畫面`);
                for (const s of lay.slots) assert.equals(s.w, s.h);
                all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
                    assert.isTrue(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01, `${w}x${h} ${n} 人重疊`);
                }));
                if (portrait) assert.isTrue(lay.slots.every((s) => s.y === lay.slots[0].y && s.y > 0), '直式同一排、在上半部');
                else assert.isTrue(lay.slots.every((s) => s.x === lay.slots[0].x && s.x + s.w < 0 - w * 0.35), '橫式同一直欄、靠左');
            }
        }
    });

    suite.test('手機上照片邊長至少 44 css px（橫 390 高、直 390 寬）', () => {
        for (let n = 1; n <= 10; n++) {
            assert.isTrue(rosterRailLayout(n, { w: 2337, h: 1080, portrait: false }).face * 390 / 1080 >= 44, `橫 ${n} 人`);
            assert.isTrue(rosterRailLayout(n, { w: 1080, h: 2337, portrait: true }).face * 390 / 1080 >= 44, `直 ${n} 人`);
        }
    });

    suite.test('捲動：拖一格換一位、不超出頭尾；拖過就不算點', () => {
        const s = new RosterRailScroll();
        s.setRange(8, 6, 100);
        s.begin(0);
        assert.isTrue(!s.move(20), '小抖動不捲');
        assert.isTrue(s.end(), '小抖動仍算點');
        s.begin(0);
        assert.isTrue(s.move(100));
        assert.equals(1, s.offset);
        s.move(900);
        assert.equals(2, s.offset);
        assert.isTrue(!s.canNext);
        assert.isTrue(!s.end(), '拖過不算點');
        s.begin(0);
        s.move(-900);
        s.cancel();
        assert.equals(0, s.offset);
        assert.isTrue(!s.end(), '取消後放開不算點');
        assert.isTrue(!s.scrollBy(-1));
        assert.isTrue(s.scrollBy(1));
    });

    suite.test('大街避開招牌：直式 topFrac 0.135、橫式 0.325 時欄的位置正確（3 人與 8 人）', () => {
        for (const n of [3, 8]) {
            const pl = rosterRailLayout(n, { w: 1080, h: 2337, portrait: true, topFrac: 0.135 });
            const pRects: RailRect[] = [...pl.slots, pl.prev, pl.next].filter((r): r is RailRect => r !== null);
            const pBottom = Math.min(...pRects.map((r) => r.y));
            const pTop = Math.max(...pRects.map((r) => r.y + r.h));
            assert.isTrue(2337 / 2 - pBottom < 491, `直式 ${n} 人下緣距頂 ${2337 / 2 - pBottom}`);
            assert.isTrue(2337 / 2 - pTop > 286, `直式 ${n} 人上緣距頂 ${2337 / 2 - pTop}`);
            const ll = rosterRailLayout(n, { w: 2053, h: 1080, portrait: false, topFrac: 0.325 });
            const lRects: RailRect[] = [...ll.slots, ll.prev, ll.next].filter((r): r is RailRect => r !== null);
            const lTop = Math.max(...lRects.map((r) => r.y + r.h));
            assert.isTrue(1080 / 2 - lTop > 338, `橫式 ${n} 人上緣距頂 ${1080 / 2 - lTop}`);
        }
    });

    suite.test('人數變少時拉回範圍內', () => {
        const s = new RosterRailScroll();
        s.setRange(10, 6, 100);
        s.scrollBy(4);
        s.setRange(7, 6, 100);
        assert.equals(1, s.offset);
        s.setRange(3, 3, 100);
        assert.equals(0, s.offset);
    });

    return suite;
}

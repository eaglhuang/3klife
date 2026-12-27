/** LifeRingMenu：依交情出動作、按鈕排位避讓、旁人讓位（純邏輯） */
import { assert, TestSuite } from './TestRunner';
import { circleHitsRect, circleInside, circlesHit, giftBarSlots, ringActions, ringFixedRects, ringShadePose, ringLayout, ringPush } from '../assets/scripts/ui/life/LifeRingMenuModel';

export function createLifeRingMenuSuite(): TestSuite {
    const suite = new TestSuite('LifeRingMenu (點人環形選單)');

    suite.test('依交情出動作，超過交情的不列，最多 6 顆', () => {
        assert.equals('talk,gift,greet,smile', ringActions({ bond: 0 }).join());
        assert.equals('talk,gift,greet,smile,handshake,ask', ringActions({ bond: 20 }).join());
        assert.equals('talk,gift,greet,highfive,hug,handshake', ringActions({ bond: 40 }).join());
        assert.equals('apologize,glare,gift', ringActions({ bond: -20 }).join());
        assert.isTrue(ringActions({ bond: 0, family: true, ownChild: true }).indexOf('pat') >= 0);
        assert.isTrue(ringActions({ bond: 0, family: true }).indexOf('pat') < 0);
    });

    suite.test('直橫與四邊四角：>=56px、不超框、不互疊、不蓋頭與名牌', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const area = { x: -w / 2, y: -h / 2 + 80, w, h: h - 140 };
            for (const fx of [0.02, 0.5, 0.98]) for (const fy of [0.05, 0.5, 0.95]) {
                const head = { x: area.x + 30 + (area.w - 60) * fx, y: area.y + 60 + (area.h - 90) * fy, r: 30 };
                const name = { x: head.x - 39, y: head.y - 60, w: 78, h: 30 };
                const { d, buttons } = ringLayout({ head, area, keepOut: [name], count: 6, unit: 1 });
                const at = `${w}x${h} ${fx},${fy}`;
                assert.isTrue(d >= 56, at);
                assert.equals(6, buttons.length, at);
                buttons.forEach((b, i) => {
                    const c = { x: b.x, y: b.y, r: d / 2 };
                    assert.isTrue(circleInside(c, area) && !circlesHit(c, head) && !circleHitsRect(c, name), `蓋到或超框 ${at}`);
                    for (const o of buttons.slice(i + 1)) assert.isTrue(Math.hypot(o.x - b.x, o.y - b.y) >= d - 1e-6, `互疊 ${at}`);
                });
            }
        }
    });

    suite.test('橫 844x390 與直向：人在四角四邊，6 鈕不出畫面、不壓跳過／燈謎／信箱／返回／底欄／名冊欄', () => {
        for (const [w, h] of [[844, 390], [390, 844]]) {
            const area = { x: -w / 2, y: -h / 2 + h * 0.16, w, h: h * 0.7 };
            const right = w / 2;
            const fixed = ringFixedRects(w, h, [
                { x: right - 92, y: -60, w: 80, h: 48 }, // 跳過
                { x: right - 74, y: -10, w: 62, h: 62 }, // 燈謎
                { x: right - 66, y: -120, w: 56, h: 56 }, // 信箱
                { x: right - 140, y: -h / 2 + 12, w: 130, h: 48 }, // 找人
                w > h ? { x: -w / 2 + 8, y: -100, w: 44, h: 220 } : { x: -w / 2 + 8, y: h / 2 - 140, w: w - 16, h: 56 }, // 名冊欄
                null,
            ]);
            for (const fx of [0.02, 0.5, 0.98]) for (const fy of [0.05, 0.5, 0.95]) {
                const head = { x: area.x + 30 + (area.w - 60) * fx, y: area.y + 30 + (area.h - 60) * fy, r: 30 };
                const { d, buttons } = ringLayout({ head, area, keepOut: fixed, count: 6, unit: 1, maxR: 130 });
                const at = `${w}x${h} ${fx},${fy}`;
                assert.equals(6, buttons.length, at);
                for (const b of buttons) {
                    const c = { x: b.x, y: b.y, r: d / 2 };
                    assert.isTrue(circleInside(c, area), `出畫面 ${at}`);
                    assert.isTrue(!fixed.some((k) => circleHitsRect(c, k)), `壓固定鈕 ${at}`);
                }
            }
        }
    });

    suite.test('被蓋到的旁人讓開且不出界；沒蓋到的不動', () => {
        const area = { x: -195, y: -340, w: 390, h: 700 };
        const head = { x: 0, y: 0, r: 30 };
        const layout = ringLayout({ head, area, keepOut: [], count: 6, unit: 1 });
        const b = layout.buttons[0];
        const shifts = ringPush(layout, head, area, [{ id: 'near', x: b.x, y: b.y, r: 24 }, { id: 'far', x: 0, y: -300, r: 24 }]);
        assert.equals('near', shifts.map((s) => s.id).join());
        const moved = { x: b.x + shifts[0].dx, y: b.y + shifts[0].dy, r: 24 };
        assert.isTrue(circleInside(moved, area));
        assert.isTrue(!layout.buttons.some((o) => circlesHit({ x: o.x, y: o.y, r: layout.d / 2 }, moved)));
    });

    suite.test('禮物列：直橫最多 8 格、每格 >=56px、不超框', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const { boxes, end } = giftBarSlots(12, w, h, 1);
            assert.equals(8, boxes.length);
            for (const b of [...boxes, end]) {
                assert.isTrue(b.w >= 56 && b.h >= 56, `${w} 太小`);
                assert.isTrue(Math.abs(b.x) + b.w / 2 <= w / 2 && b.y - b.h / 2 >= -h / 2 && b.y + b.h / 2 <= h / 2, `${w} 超框`);
            }
        }
    });

    suite.test('禮物列底板整塊在讓開高度之上、包住所有格子', () => {
        for (const [w, h, floor] of [[390, 844, 150], [844, 390, 80]]) {
            const { boxes, end, panel } = giftBarSlots(8, w, h, 1, floor);
            const low = panel.y - panel.h / 2;
            assert.isTrue(low >= -h / 2 + floor && panel.y + panel.h / 2 <= h / 2 && panel.w <= w, `${w} 壓到下排或出界`);
            for (const b of [...boxes, end]) assert.isTrue(b.y - b.h / 2 >= low && Math.abs(b.x) + b.w / 2 <= panel.w / 2, `${w} 格子出板`);
        }
    });

    suite.test('雙人剪影：握手兩手相接、擊掌舉過頭、擁抱手繞到對方背後', () => {
        const [l, r] = [ringShadePose('handshake', -1), ringShadePose('handshake', 1)];
        assert.equals(`${l.hands[0].x},${l.hands[0].y}`, `${r.hands[0].x},${r.hands[0].y}`);
        assert.isTrue(ringShadePose('highfive', -1).hands[0].y > 1);
        for (const side of [-1, 1] as const) {
            const p = ringShadePose('hug', side);
            for (const hand of p.hands) assert.isTrue(hand.x * -side > p.half, '手沒繞過對方身體中線');
        }
    });

    suite.test('人在中間：按鈕左右對稱圍著他（含名牌與左右旁人）；靠邊才偏向內側', () => {
        const area = { x: -422, y: -133, w: 844, h: 273 };
        const head = { x: 0, y: 0, r: 25 };
        const name = { x: -33, y: -55, w: 65, h: 30 };
        for (const count of [3, 4, 6]) for (const heads of [[], [{ x: -130, y: 0, r: 25 }]]) {
            const { d, buttons } = ringLayout({ head, area, keepOut: [name], keepOutCircles: heads, count, unit: 1, maxR: 100 });
            assert.equals(count, buttons.length);
            for (const b of buttons) {
                assert.isTrue(buttons.some((o) => Math.abs(o.x + b.x) < 1e-6 && Math.abs(o.y - b.y) < 1e-6), `${count} 顆不對稱`);
                assert.isTrue(!heads.some((h) => circlesHit({ x: b.x, y: b.y, r: d / 2 }, h)), '壓到頭');
            }
        }
        const edge = ringLayout({ head: { x: -395, y: 0, r: 25 }, area, keepOut: [], count: 6, unit: 1 });
        assert.equals(6, edge.buttons.length);
        assert.isTrue(edge.buttons.reduce((sum, b) => sum + b.x, 0) / 6 > -395, '靠左邊應偏右');
    });

    suite.test('避開台詞泡泡與跳過鈕', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const area = { x: -w / 2, y: -h / 2 + h * 0.16, w, h: h * 0.7 };
            const head = { x: w / 2 - 90, y: 0, r: 34 };
            const bubble = { x: head.x - 80, y: head.y + 40, w: 160, h: 50 };
            const skip = { x: w / 2 - 110, y: area.y + area.h - 60, w: 100, h: 56 };
            const { d, buttons } = ringLayout({ head, area, keepOut: [bubble, skip], count: 6, unit: 1 });
            assert.equals(6, buttons.length);
            for (const b of buttons) assert.isTrue(![bubble, skip].some((k) => circleHitsRect({ x: b.x, y: b.y, r: d / 2 }, k)), `${w} 蓋到`);
        }
    });

    suite.test('maxR：按鈕中心離頭不超過上限（貼近本人），泡泡不再當避讓區', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const area = { x: -w / 2, y: -h / 2 + h * 0.16, w, h: h * 0.7 };
            for (const fx of [0.3, 0.5, 0.7]) for (const fy of [0.3, 0.5, 0.7]) {
                const head = { x: area.x + area.w * fx, y: area.y + area.h * fy, r: 28 };
                const name = { x: head.x - 36, y: head.y - 58, w: 72, h: 30 };
                const { d, buttons } = ringLayout({ head, area, keepOut: [name], count: 6, unit: 1, maxR: 100 });
                const at = `${w}x${h} ${fx},${fy}`;
                assert.equals(6, buttons.length, at);
                for (const b of buttons) assert.isTrue(Math.hypot(b.x - head.x, b.y - head.y) <= 100 + 1e-6, `離頭太遠 ${at}`);
                buttons.forEach((b) => assert.isTrue(circleInside({ x: b.x, y: b.y, r: d / 2 }, area), `超框 ${at}`));
            }
        }
    });

    suite.test('鄰近旁人與路人的頭（圓）列入避讓：按鈕不壓到頭；頭在 100px 外時中心仍在 100px 內', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const area = { x: -w / 2, y: -h / 2 + h * 0.16, w, h: h * 0.7 };
            for (const fx of [0.3, 0.5, 0.7]) for (const fy of [0.3, 0.5, 0.7]) {
                const head = { x: area.x + area.w * fx, y: area.y + area.h * fy, r: 28 };
                const name = { x: head.x - 36, y: head.y - 58, w: 72, h: 30 };
                // 鄰近的頭：三位路人／武將散在本人頭 150px 外，方向錯開
                const heads = [0, 1, 2].map((k) => {
                    const a = (k / 3) * Math.PI * 2 + 0.3;
                    return { x: head.x + 150 * Math.cos(a), y: head.y + 150 * Math.sin(a), r: 22 };
                });
                const { d, buttons } = ringLayout({ head, area, keepOut: [name], keepOutCircles: heads, count: 6, unit: 1, maxR: 100 });
                const at = `${w}x${h} ${fx},${fy}`;
                assert.equals(6, buttons.length, at);
                for (const b of buttons) {
                    const c = { x: b.x, y: b.y, r: d / 2 };
                    assert.isTrue(!heads.some((o) => circlesHit(c, o)), `蓋到頭 ${at}`);
                    assert.isTrue(Math.hypot(b.x - head.x, b.y - head.y) <= 100 + 1e-6, `離頭太遠 ${at}`);
                    assert.isTrue(circleInside(c, area), `超框 ${at}`);
                }
            }
        }
    });

    return suite;
}

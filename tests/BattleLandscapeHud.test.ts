/**
 * BattleLandscapeHud.test.ts — 手機橫拿戰場 HUD 版面（844x390、932x430）
 *
 * 檢查：各元件不重疊（間隔至少 8）、不超出安全區、主要按鈕夠大、
 * 右下結束回合最大且貼右下角、左上主將頭像在我方塊內、敵方塊在右上。
 * 直拿數值另由 BattlePhoneLayout.test.ts 的數字對照與本檔的直拿快照保護。
 */
import { assert, TestSuite } from './TestRunner';
import { battlePhoneLayout, PHONE_MAIN_TOUCH, PHONE_MIN_GAP, PHONE_MIN_TOUCH, type PhoneInsets, type PhoneRect } from '../assets/scripts/core/systems/BattlePhoneLayout';

const NOTCH_H: PhoneInsets = { left: 47, right: 47, top: 0, bottom: 21 };
const NOTCH_H_932: PhoneInsets = { left: 59, right: 59, top: 0, bottom: 21 };
const E = 0.001;
const text = (r: PhoneRect | undefined): string => (r ? [r.x, r.y, r.w, r.h].join(',') : 'none');
const near = (a: PhoneRect, b: PhoneRect, gap: number): boolean =>
    a.x < b.x + b.w + gap - E && b.x < a.x + a.w + gap - E && a.y < b.y + b.h + gap - E && b.y < a.y + a.h + gap - E;
const inside = (a: PhoneRect, o: PhoneRect): boolean =>
    a.x >= o.x - E && a.y >= o.y - E && a.x + a.w <= o.x + o.w + E && a.y + a.h <= o.y + o.h + E;

const CASES: [number, number, PhoneInsets][] = [[844, 390, NOTCH_H], [932, 430, NOTCH_H_932]];

export function createBattleLandscapeHudSuite(): TestSuite {
    const suite = new TestSuite('BattleLandscapeHud (手機橫拿戰場 HUD)');

    for (const [w, h, inset] of CASES) {
        const tag = `${w}x${h}`;
        const layout = battlePhoneLayout(w, h, inset)!;
        const safe: PhoneRect = { x: inset.left, y: inset.top, w: w - inset.left - inset.right, h: h - inset.top - inset.bottom };
        const top = layout.topBlocks!;
        const b = layout.buttons as Record<string, PhoneRect>;

        suite.test(`${tag}：橫拿版面有左上我方、上中回合、右上敵方三塊`, () => {
            assert.isTrue(layout.orientation === 'landscape');
            assert.isTrue(inside(top.own, safe) && inside(top.round, safe) && inside(top.foe, safe), `三塊超出安全區`);
            assert.isTrue(top.own.x < top.round.x && top.round.x + top.round.w < top.foe.x, '三塊左右順序不對');
            assert.isTrue(top.own.x < w / 2 && top.foe.x + top.foe.w > w / 2, '左上／右上沒有分在兩側');
            assert.isTrue(top.foe.x + top.foe.w <= b.speed!.x - PHONE_MIN_GAP + E, '敵方塊壓到速度鈕');
        });

        suite.test(`${tag}：各元件間隔至少 8、不互相重疊`, () => {
            const items: [string, PhoneRect][] = [];
            for (const id of ['speed', 'auto', 'menu', 'tally0', 'tally1', 'tally2', 'tally3', 'skillHelp', 'tactics', 'duel', 'ultimate', 'endTurn']) items.push([id, b[id]!]);
            items.push(['status', top.round], ['ownBlock', top.own], ['foeBlock', top.foe], ['spBar', layout.spBar]);
            items.forEach(([id, r], i) => {
                assert.isTrue(inside(r, safe), `${tag} ${id} 超出安全區 ${text(r)}`);
                for (const [other, o] of items.slice(i + 1)) {
                    // 鼓舞條貼著操作列上緣是設計，只要求不重疊
                    const gap = id === 'spBar' || other === 'spBar' ? 0 : PHONE_MIN_GAP;
                    assert.isTrue(!near(r, o, gap), `${tag} ${id} 與 ${other} 太近 ${text(r)} / ${text(o)}`);
                }
            });
        });

        suite.test(`${tag}：按鈕夠大（一般 48、主要 60）`, () => {
            for (const id of ['speed', 'auto', 'menu', 'skillHelp', 'tally0', 'tally1', 'tally2', 'tally3', 'tactics', 'duel', 'ultimate', 'endTurn', 'officer']) {
                const r = b[id]!;
                assert.isTrue(r.w >= PHONE_MIN_TOUCH - E && r.h >= PHONE_MIN_TOUCH - E, `${tag} ${id} 太小 ${text(r)}`);
            }
            for (const id of ['tactics', 'duel', 'ultimate', 'endTurn']) {
                const r = b[id]!;
                assert.isTrue(r.w >= PHONE_MAIN_TOUCH - E && r.h >= PHONE_MAIN_TOUCH - E, `${tag} 主要按鈕 ${id} 小於 60 ${text(r)}`);
            }
        });

        suite.test(`${tag}：結束回合最大、貼右下角；計謀出陣在它左邊`, () => {
            const end = b.endTurn!;
            const area = (r: PhoneRect): number => r.w * r.h;
            for (const id of Object.keys(b)) if (id !== 'endTurn' && !id.startsWith('tally')) assert.isTrue(area(b[id]!) < area(end), `${id} 比結束回合大`);
            assert.isTrue(Math.abs(end.x + end.w - (w - Math.max(12, inset.right))) < E, '結束回合不貼右緣');
            assert.isTrue(Math.abs(end.y + end.h - (h - Math.max(12, inset.bottom + 3))) < E, '結束回合不貼下緣');
            assert.isTrue(b.tactics!.x + b.tactics!.w <= end.x - PHONE_MIN_GAP + E, '計謀不在結束回合左邊');
            assert.isTrue(b.duel!.x + b.duel!.w <= end.x - PHONE_MIN_GAP + E, '出陣不在結束回合左邊');
        });

        suite.test(`${tag}：左上主將頭像在我方塊內，點擊範圍 52`, () => {
            assert.equals('52,52', `${top.ownFace.w},${top.ownFace.h}`);
            assert.isTrue(inside(top.ownFace, top.own), '主將頭像超出我方塊');
            assert.equals(text(top.ownFace), text(b.officer));
        });

        suite.test(`${tag}：兵卡貼左邊直排，不碰上方三塊`, () => {
            for (let i = 0; i < 4; i++) {
                const card = b[`tally${i}`]!;
                assert.isTrue(card.x < safe.x + 130, `兵卡 ${i} 沒貼左邊`);
                assert.isTrue(card.y >= top.own.y + top.own.h, `兵卡 ${i} 碰到上方`);
            }
        });
    }

    suite.test('直拿快照：390x844 數值仍與 2026-12-25 改版前相同', () => {
        const p = battlePhoneLayout(390, 844, { left: 0, right: 0, top: 47, bottom: 34 })!;
        assert.equals('0,159,390,376', text(p.board));
        assert.equals('224,738,61,60', text(p.buttons.duel));
        assert.equals('293,738,85,60', text(p.buttons.endTurn));
        assert.isTrue(p.topBlocks === undefined, '直拿不該有橫拿的上方三塊');
    });

    return suite;
}

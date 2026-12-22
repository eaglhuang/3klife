/**
 * ShopRosterLayout.test.ts — 店門「這裡有誰」清單版面（PROG-2-12457 第三批）：橫直屏無溢出、沒人時不留空白頁
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen } from './coreux/uxScreenCheck';
import { shopRosterScreen, type ShopRosterView } from '../assets/scripts/ui/coreux/ShopRosterLayout';

const BASE: Omit<ShopRosterView, 'rows'> = {
    bg: 'life/scenes/mkt_teahouse/texture', shopName: '茶館', sub: '店裡有 3 位', keeperLine: '', keeperSurname: '王',
    more: (n) => `還有 ${n} 位`, idle: '在店裡閒坐', enterLabel: '進去', leaveLabel: '離開',
};
const MANY = Array.from({ length: 12 }, (_, i) => ({ id: `g${i}`, name: `武將${i}`, activity: '喝茶，看街上來往的行人' }));

export function createShopRosterLayoutSuite(): TestSuite {
    const suite = new TestSuite('ShopRosterLayout（店門清單版面；PROG-2-12457）');

    suite.test('橫屏、直屏、有人與沒人，版面都無溢出', () => {
        const sizes = [{ w: 1920, h: 886 }, { w: 390, h: 844 }];
        const views: ShopRosterView[] = [
            { ...BASE, rows: [{ id: 'a', name: '關羽', activity: '喝茶' }, { id: 'b', name: '張飛', activity: null }] },
            { ...BASE, sub: '店裡沒人', rows: [], keeperLine: '店主：正在擦桌、換新茶葉' },
            { ...BASE, rows: MANY },
        ];
        for (const s of sizes) for (const v of views) {
            const { frame, items } = shopRosterScreen(s.w, s.h, v);
            const errors = checkUxScreen({ w: s.w, h: s.h }, frame, items);
            assert.isTrue(errors.length === 0, errors.join('; '));
        }
    });

    suite.test('人多時列不完，最後一行寫還有幾位，且沒人時店主那句放在列裡', () => {
        const { items } = shopRosterScreen(390, 844, { ...BASE, rows: MANY });
        const more = items.some((i) => i.k === 'text' && /還有 \d+ 位/.test((i as { text: string }).text));
        assert.isTrue(more);
        assert.isTrue(items.filter((i) => i.k === 'head').every((i) => (i as { square?: boolean }).square === true));
        const empty = shopRosterScreen(390, 844, { ...BASE, sub: '店裡沒人', rows: [], keeperLine: '店主：正在擦桌、換新茶葉' });
        assert.isTrue(empty.items.some((i) => i.k === 'text' && (i as { text: string }).text === '店主：正在擦桌、換新茶葉'));
        assert.isTrue(!empty.items.some((i) => i.k === 'button' && (i as { label?: string }).label === '離開' && (i as { name: string }).name !== 'BtnRosterLeave'));
    });

    return suite;
}

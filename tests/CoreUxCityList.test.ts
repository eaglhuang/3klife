import { assert, TestSuite } from './TestRunner';
import { cityListPages, cityListPerPage, cityListScreen, type CityListEntry } from '../assets/scripts/ui/coreux/CityListLayout';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const many: CityListEntry[] = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: `城${i}`, color: '#B5532A' }));
const view = { title: '司隸｜城池名單（共 30 城）', cities: many, page: 0, back: '返回', empty: '這州還沒有城池' };

export function createCoreUxCityListSuite(): TestSuite {
    const suite = new TestSuite('CoreUxCityList（州→城池名單頁）');

    suite.test('頁數依城數與每頁列數算，至少 1 頁', () => {
        assert.equals(1, cityListPages(0, 5));
        assert.equals(6, cityListPages(30, 5));
        assert.equals(true, cityListPerPage(720, 1280) >= 1);
    });

    suite.test('第一頁只列每頁的城，每列前往鈕帶 city:id', () => {
        const s = cityListScreen(720, 1280, view);
        const per = cityListPerPage(720, 1280);
        const goBtns = s.items.filter((i) => i.k === 'button' && i.action.startsWith('city:')) as { action: string; label?: string }[];
        assert.equals(per, goBtns.length);
        assert.equals('city:c0', goBtns[0].action);
        assert.equals('前往', goBtns[0].label ?? '');
    });

    suite.test('每列有一個勢力色點，色點用城的顏色', () => {
        const s = cityListScreen(720, 1280, view);
        const dots = s.items.filter((i) => i.k === 'dot') as { color: string }[];
        assert.equals(cityListPerPage(720, 1280), dots.length);
        assert.equals('#B5532A', dots[0].color);
    });

    suite.test('沒有顏色的城畫灰點，不丟例外', () => {
        const s = cityListScreen(720, 1280, { ...view, cities: [{ id: 'x', name: '無色城' }] });
        const dots = s.items.filter((i) => i.k === 'dot') as { color: string }[];
        assert.equals('#9A8F7A', dots[0].color);
    });

    suite.test('關閉鈕在右上，動作為 back', () => {
        const s = cityListScreen(720, 1280, view);
        const close = s.items.find((i) => i.k === 'button' && i.name === 'BtnCityListBack') as { x: number; y: number; w: number; action: string; label?: string } | undefined;
        assert.equals(true, !!close);
        assert.equals('back', close!.action);
        assert.equals('×', close!.label ?? '');
        const f = s.frame;
        assert.equals(true, close!.x > f.safe.x + f.safe.w / 2 && close!.y < 100);
    });

    suite.test('換頁後從下一批城開始；最後一頁不能再往後', () => {
        const per = cityListPerPage(720, 1280);
        const last = cityListScreen(720, 1280, { ...view, page: 99 });
        const btns = last.items.filter((i) => i.k === 'button' && i.action.startsWith('city:')) as { action: string }[];
        assert.equals(`city:c${(cityListPages(30, per) - 1) * per}`, btns[0].action);
    });

    suite.test('沒有城池時顯示空白提示，不丟例外', () => {
        const s = cityListScreen(720, 1280, { ...view, cities: [] });
        assert.equals(true, s.items.some((i) => i.k === 'text' && (i as { text: string }).text === '這州還沒有城池'));
    });

    suite.test('各尺寸排版檢查通過', () => {
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) {
            const s = cityListScreen(size.w, size.h, view, size.insets);
            errors.push(...checkUxScreen(size, s.frame, s.items));
        }
        assert.equals('', errors.slice(0, 4).join(' | '));
    });

    return suite;
}

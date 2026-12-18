import { assert, TestSuite } from './TestRunner';
import { cityListPages, cityListPerPage, cityListScreen, type CityListEntry } from '../assets/scripts/ui/coreux/CityListLayout';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const many: CityListEntry[] = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: `城${i}` }));
const view = { title: '司隸', sub: '城池名單', cities: many, page: 0, back: '返回', empty: '這州還沒有城池' };

export function createCoreUxCityListSuite(): TestSuite {
    const suite = new TestSuite('CoreUxCityList（州→城池名單頁）');

    suite.test('頁數依城數與每頁列數算，至少 1 頁', () => {
        assert.equals(1, cityListPages(0, 5));
        assert.equals(6, cityListPages(30, 5));
        assert.equals(true, cityListPerPage(720, 1280) >= 1);
    });

    suite.test('第一頁只列每頁的城，可點的城鈕帶 city:id', () => {
        const s = cityListScreen(720, 1280, view);
        const per = cityListPerPage(720, 1280);
        const cityBtns = s.items.filter((i) => i.k === 'button' && i.action.startsWith('city:'));
        assert.equals(per, cityBtns.length);
        assert.equals('city:c0', (cityBtns[0] as { action: string }).action);
    });

    suite.test('換頁後從下一批城開始；最後一頁不能再往後', () => {
        const last = cityListScreen(720, 1280, { ...view, page: 99 });
        const btns = last.items.filter((i) => i.k === 'button' && i.action.startsWith('city:')) as { action: string }[];
        const per = cityListPerPage(720, 1280);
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
        assert.equals("", errors.slice(0, 4).join(" | "));
    });

    return suite;
}

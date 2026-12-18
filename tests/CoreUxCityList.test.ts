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

    suite.test('兵糧簡述沒有資料時每列顯示「—」', () => {
        const s = cityListScreen(720, 1280, { ...view, cities: [{ id: 'x', name: '無糧城' }] });
        const grain = s.items.filter((i) => i.k === 'text' && (i as { text: string }).text === '—');
        assert.equals(1, grain.length);
    });

    suite.test('有兵糧簡述時顯示該文字，且在城名與前往之間', () => {
        const s = cityListScreen(720, 1280, { ...view, cities: [{ id: 'x', name: '有糧城', grain: '兵糧 1200' }] });
        const grain = s.items.find((i) => i.k === 'text' && (i as { text: string }).text === '兵糧 1200') as { x: number; w: number } | undefined;
        const name = s.items.find((i) => i.k === 'text' && (i as { text: string }).text === '有糧城') as { x: number; w: number };
        const go = s.items.find((i) => i.k === 'button' && (i as { name: string }).name === 'BtnCityList_x') as { x: number };
        assert.equals(true, !!grain);
        assert.equals(true, grain!.x >= name.x + name.w - 0.001);
        assert.equals(true, grain!.x + grain!.w <= go.x + 0.001);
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

    const stripView = { ...view, strip: { prev: { id: 'ji', name: '冀州' }, next: { id: 'bing', name: '并州' }, label: '司隸' } };

    suite.test('州別導覽：前一州、後一州鈕動作為 prov:id，不關名單', () => {
        const s = cityListScreen(720, 1280, stripView);
        const actions = s.items.filter((i) => i.k === 'button').map((i) => (i as { action: string }).action);
        assert.equals(true, actions.includes('prov:ji'));
        assert.equals(true, actions.includes('prov:bing'));
    });

    suite.test('州別導覽佔一條，每頁列數不多於沒有導覽時', () => {
        assert.equals(true, cityListPerPage(720, 1280, undefined, true) <= cityListPerPage(720, 1280));
        assert.equals(true, cityListPerPage(844, 390, undefined, true) <= cityListPerPage(844, 390));
    });

    suite.test('橫屏雙欄：前兩城同一列、分在左右兩欄', () => {
        const s = cityListScreen(844, 390, { ...view, twoColumn: true });
        const a = s.items.find((i) => i.k === 'button' && (i as { name: string }).name === 'BtnCityList_c0') as { x: number; y: number };
        const b = s.items.find((i) => i.k === 'button' && (i as { name: string }).name === 'BtnCityList_c1') as { x: number; y: number };
        assert.equals(a.y, b.y);
        assert.equals(true, b.x > a.x + 100);
    });

    suite.test('雙欄一頁的城數是單欄的兩倍', () => {
        const single = cityListScreen(844, 390, view);
        const double = cityListScreen(844, 390, { ...view, twoColumn: true });
        const btns = (s: ReturnType<typeof cityListScreen>) => s.items.filter((i) => i.k === 'button' && (i as { name: string }).name.startsWith('BtnCityList_')).length;
        assert.equals(btns(single) * 2, btns(double));
    });

    suite.test('直屏忽略雙欄設定，仍單欄', () => {
        const s = cityListScreen(390, 844, { ...view, twoColumn: true });
        const a = s.items.find((i) => i.k === 'button' && (i as { name: string }).name === 'BtnCityList_c0') as { x: number; y: number };
        const b = s.items.find((i) => i.k === 'button' && (i as { name: string }).name === 'BtnCityList_c1') as { x: number; y: number };
        assert.equals(a.x, b.x);
    });

    suite.test('有雙欄時各尺寸排版檢查通過', () => {
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) {
            const s = cityListScreen(size.w, size.h, { ...stripView, twoColumn: true }, size.insets);
            errors.push(...checkUxScreen(size, s.frame, s.items));
        }
        assert.equals('', errors.slice(0, 4).join(' | '));
    });

    suite.test('有州別導覽時各尺寸排版檢查通過', () => {
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) {
            const s = cityListScreen(size.w, size.h, stripView, size.insets);
            errors.push(...checkUxScreen(size, s.frame, s.items));
        }
        assert.equals('', errors.slice(0, 4).join(' | '));
    });

    return suite;
}

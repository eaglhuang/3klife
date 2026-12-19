import { assert, TestSuite } from './TestRunner';
import { cityCardOf, type CityCardInput, type CityCardLabels } from '../assets/scripts/ui/coreux/CityCardModel';
import { cityCardScreen } from '../assets/scripts/ui/coreux/CityCardLayout';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const labels: CityCardLabels = { owner: '持有', ownerNone: '無主', ownerSome: '有主', province: '州', exiled: '流亡君主駐此', sub: '城池說明', back: '返回', history: '紀錄', older: '更早的 {n} 則沒列出' };
const base: CityCardInput = { name: '許昌', ownerName: '曹操', hasOwner: true, province: '豫州', exiledLord: null, lines: ['第 2 年 春季：被曹操攻下'] };

export function createCoreUxCityCardSuite(): TestSuite {
    const suite = new TestSuite('CoreUxCityCard（點城說明卡直屏版）');

    suite.test('持有者：有名字寫名字；有色沒名字寫有主；無色寫無主', () => {
        assert.equals('曹操', cityCardOf(base, labels).rows[0].value);
        assert.equals('有主', cityCardOf({ ...base, ownerName: null, hasOwner: true }, labels).rows[0].value);
        assert.equals('無主', cityCardOf({ ...base, ownerName: null, hasOwner: false }, labels).rows[0].value);
    });

    suite.test('流亡君主那一行只有有流亡君主時才列，且排在州之後', () => {
        assert.equals(2, cityCardOf(base, labels).rows.length);
        const exiled = cityCardOf({ ...base, exiledLord: '袁紹' }, labels);
        assert.equals(3, exiled.rows.length);
        assert.equals('流亡君主駐此', exiled.rows[2].label);
        assert.equals('袁紹', exiled.rows[2].value);
    });

    suite.test('城池才有的人口／守軍／兵糧三列：有資料顯示、沒資料顯示「—」，不造資料', () => {
        const none = cityCardOf({ ...base, stats: { population: null, garrison: null, grain: null } }, labels);
        assert.equals(5, none.rows.length);
        assert.equals('人口', none.rows[2].label);
        assert.equals('—', none.rows[2].value);
        assert.equals('—', none.rows[3].value);
        assert.equals('—', none.rows[4].value);
        const some = cityCardOf({ ...base, stats: { population: null, garrison: '11,800（暫定）', grain: '13.9萬（暫定）' } }, labels);
        assert.equals('11,800（暫定）', some.rows[3].value);
        assert.equals('13.9萬（暫定）', some.rows[4].value);
        assert.equals(2, cityCardOf(base, labels).rows.length);
    });

    suite.test('紀錄照原順序放，不增不減、不補假資料', () => {
        const v = cityCardOf({ ...base, lines: ['甲', '乙', '丙'] }, labels);
        assert.equals('甲', v.lines[0]);
        assert.equals('丙', v.lines[2]);
        assert.equals(3, v.lines.length);
        assert.equals(0, cityCardOf({ ...base, lines: [] }, labels).lines.length);
    });

    suite.test('直屏各尺寸不出界、字夠大（有無紀錄、有無流亡、紀錄很長）', () => {
        const long = Array.from({ length: 12 }, (_, i) => `第 ${i + 1} 年 春季：這一年發生了很長很長的一件事，字要能放得下才行`);
        const views = [
            cityCardOf(base, labels),
            cityCardOf({ ...base, ownerName: null, hasOwner: false, lines: [] }, labels),
            cityCardOf({ ...base, exiledLord: '袁紹', lines: long }, labels),
        ];
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES.filter((s) => s.h > s.w)) {
            for (const v of views) {
                const s = cityCardScreen(size.w, size.h, v, '返回', size.insets);
                errors.push(...checkUxScreen(size, s.frame, s.items));
            }
        }
        assert.equals('', [...new Set(errors)].slice(0, 12).join('\n'));
    });

    return suite;
}

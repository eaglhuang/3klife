import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { governorHallAction, governorHallScreen, type GovernorHallState } from '../assets/scripts/ui/coreux/GovernorHallLayout';
import { GOVERNOR_HALL_TEXT, governorHallText } from '../assets/scripts/ui/coreux/GovernorHallText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = governorHallText();

function state(over: Partial<GovernorHallState> = {}): GovernorHallState {
    return {
        snapshot: {
            population: 80000, morale: 60, gold: { base: 0, populationBonus: 0, policyModifier: 0 }, food: { base: 150, populationBonus: 30, policyModifier: 0 },
            cityTroops: { current: 2250, cap: 3000, recruitPerTurn: 750 },
        },
        level: 1, pendingLevel: null, gold: 4620, food: 1850, seasonTask: null, ...over,
    };
}
const draw = (s: GovernorHallState, confirming = false): UxItem[] => governorHallScreen(1920, 1080, s, confirming, t).items;
const words = (items: UxItem[]): string[] => items.flatMap((d) => d.k === 'text' ? [d.text] : d.k === 'button' ? [d.label ?? '', d.sub ?? ''] : []);
const has = (s: GovernorHallState, text: string, confirming = false): boolean => words(draw(s, confirming)).includes(text);
const main = (s: GovernorHallState): string | undefined => {
    const b = draw(s).find((d) => d.k === 'button' && d.name === 'BtnGovernorMain');
    return b?.k === 'button' ? b.label : undefined;
};

export function createCoreUxGovernorHallSuite(): TestSuite {
    const suite = new TestSuite('CoreUxGovernorHall（太守府新畫面 PROG-2-12409）');

    suite.test('夠錢夠糧：前後對照、費用寫在按鈕上，按了先問一次', () => {
        const s = state();
        assert.equals('升到第 2 級', main(s));
        for (const text of ['2 件', '3 件', '100,000', '150,000', '180', '每季補 750，再 1 季就滿', '黃金 4,000、糧草 1,000']) assert.isTrue(has(s, text), text);
        assert.isFalse(has(s, '先不要'));
        assert.isTrue(has(s, '花掉黃金 4,000、糧草 1,000。', true));
    });

    suite.test('錢不夠：寫差多少、帶去征伐；糧不夠而且這一季做過內政就沒有按鈕', () => {
        const short = state({ gold: 1200 });
        assert.isTrue(has(short, '黃金還差 2,800。'));
        assert.equals('出兵征伐拿黃金', main(short));
        assert.equals('campaign', governorHallAction(state({ gold: 1200, seasonTask: 'farming' })));
        const done = state({ food: 0, seasonTask: 'farming' });
        assert.equals(null, governorHallAction(done));
        assert.equals(undefined, main(done));
        assert.isTrue(has(done, '這一季做了別的內政'));
    });

    suite.test('只有糧不夠就帶去種田；兩樣都不夠一起寫；不能升級時不跳確認', () => {
        assert.equals('去內政種田', main(state({ food: 0 })));
        assert.isTrue(has(state({ gold: 0, food: 0 }), '黃金還差 4,000，糧草還差 1,000。'));
        assert.isFalse(has(state({ food: 0 }), '先不要', true));
    });

    suite.test('已排好與最高級都沒有主按鈕', () => {
        const pending = state({ pendingLevel: 2 });
        assert.equals(undefined, main(pending));
        assert.isTrue(has(pending, '這一季過完，就升到第 2 級。'));
        const max = state({ level: 5, gold: 99999, food: 99999 });
        assert.equals(undefined, main(max));
        assert.isTrue(has(max, '已經是最高級') && has(max, '6 件') && !has(max, '變成'));
    });

    suite.test('民心與人口滿了的說法；做過商業寫清楚哪些已經拿到', () => {
        const city = (over: Partial<GovernorHallState['snapshot']>): GovernorHallState => state({ snapshot: { ...state().snapshot, ...over } });
        assert.isTrue(has(city({ morale: 30 }), '低於 40，人口會變少'));
        assert.isTrue(has(city({ morale: 40 }), '超過 40 人口才會多'));
        assert.isTrue(has(city({ population: 100000 }), '人口已經滿了'));
        assert.isTrue(has(city({ gold: { base: 50, populationBonus: 10, policyModifier: 0 } }), '做商業 50，已經拿到；人多再加 10，換季才給'));
    });

    suite.test('各種螢幕不出界、不重疊、字與按鈕夠大', () => {
        const busy = { ...state().snapshot, population: 300000, gold: { base: 1250, populationBonus: 375, policyModifier: 0 }, cityTroops: { current: 12250, cap: 15000, recruitPerTurn: 750 } };
        const cases = [state(), state({ gold: 0, food: 0 }), state({ pendingLevel: 2 }), state({ level: 5 }), state({ level: 4, snapshot: busy, gold: 1234567, food: 98765 })];
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) {
            for (const s of cases) {
                const { frame, items } = governorHallScreen(size.w, size.h, s, false, t, size.insets);
                errors.push(...checkUxScreen(size, frame, items));
            }
            // 確認窗蓋在壓暗的整頁上，只檢查它自己
            const { frame, items } = governorHallScreen(size.w, size.h, cases[4], true, t, size.insets);
            errors.push(...checkUxScreen(size, frame, items.slice(governorHallScreen(size.w, size.h, cases[4], false, t, size.insets).items.length)));
        }
        assert.equals('', [...new Set(errors)].join('\n'));
    });

    suite.test('備援中文與翻譯申請檔、現有四語系檔同值', () => {
        const root = path.join(__dirname, '..');
        const asked = ['PROG-2-12409', 'troop-cap-1226e'].flatMap((file) => (JSON.parse(fs.readFileSync(path.join(root, `i18n-requests/${file}.json`), 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests);
        const known = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/i18n/zh-TW.json'), 'utf8')) as Record<string, string>;
        const want = new Map(asked.map((r) => [r.key, r.zhTW]));
        for (const [key, text] of Object.entries(GOVERNOR_HALL_TEXT)) assert.equals(text, want.get(key) ?? known[key], key);
    });

    return suite;
}

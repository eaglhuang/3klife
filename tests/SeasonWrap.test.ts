/** 換季合一頁第一段：清單收件、合併、排序、換年第 4 頁挑一件 */
import {
    SEASON_WRAP_PAGE_ENABLED,
    SeasonWrapCollector,
    pickYearChangeExtra,
    sortSeasonWrapItems,
    totalSeasonWrapMoney,
    type SeasonWrapEntry,
    type YearChangeExtra,
} from '../assets/scripts/core/systems/SeasonWrap';
import { TestSuite, assert } from './TestRunner';

const entry = (key: string, over: Partial<SeasonWrapEntry> = {}): SeasonWrapEntry =>
    ({ key, source: 'income', section: 'money', order: 0, money: { gold: 100 }, ...over });
const meta = (season: number, yearChanged = false): { season: number; year: number; yearChanged: boolean } =>
    ({ season, year: 1 + Math.floor(season / 4), yearChanged });

export function createSeasonWrapSuite(): TestSuite {
    const suite = new TestSuite('SeasonWrap (換季合一頁清單)');

    suite.test('開關預設關閉', () => {
        assert.isFalse(SEASON_WRAP_PAGE_ENABLED);
    });

    suite.test('收件中不開頁；ready 後可開；收下後清空、不再開', () => {
        const c = new SeasonWrapCollector();
        c.begin(meta(1));
        c.add(entry('a'));
        assert.isFalse(c.canOpen);
        c.ready();
        assert.isTrue(c.canOpen);
        c.add(entry('late'));
        assert.equals(1, c.current!.items.length, 'ready 後的交件忽略');
        c.accept();
        assert.isFalse(c.canOpen);
        assert.equals(0, c.current!.items.length);
        c.ready();
        assert.equals('done', c.current!.status);
    });

    suite.test('沒有任何項目不開頁', () => {
        const c = new SeasonWrapCollector();
        c.begin(meta(1));
        c.ready();
        assert.isFalse(c.canOpen);
    });

    suite.test('同一季重複交件：不重複列、金額不重複加', () => {
        const c = new SeasonWrapCollector();
        c.begin(meta(2));
        c.add(entry('a'));
        c.add(entry('a', { money: { gold: 300 } }));
        assert.equals(1, c.current!.items.length);
        assert.equals(300, totalSeasonWrapMoney(c.current!.items).gold);
    });

    suite.test('連換兩季沒收下：併在一起、金額相加、換年記號保留', () => {
        const c = new SeasonWrapCollector();
        c.begin(meta(3, true));
        c.add(entry('a', { money: { gold: 100, grain: 5 } }));
        c.ready();
        c.begin(meta(4));
        c.add(entry('a', { money: { gold: 50, grain: -5 } }));
        c.ready();
        const w = c.current!;
        assert.equals(3, w.fromSeason);
        assert.equals(4, w.season);
        assert.isTrue(w.yearChanged);
        assert.equals(2, w.items.length);
        assert.equals('{"gold":150}', JSON.stringify(totalSeasonWrapMoney(w.items)), '抵銷成 0 的欄位不列');
    });

    suite.test('收下後的下一季、讀了較舊的檔：都重新開始', () => {
        const c = new SeasonWrapCollector();
        c.begin(meta(5, true));
        c.add(entry('a'));
        c.ready();
        c.accept();
        c.begin(meta(6));
        assert.equals(6, c.current!.fromSeason);
        assert.isFalse(c.current!.yearChanged);
        c.add(entry('b'));
        c.begin(meta(2));
        assert.equals(0, c.current!.items.length);
        assert.equals(2, c.current!.fromSeason);
    });

    suite.test('排序：區段由上到下，區段內看 order，同分保持交件順序', () => {
        const c = new SeasonWrapCollector();
        c.begin(meta(1));
        c.add(entry('pending', { section: 'pending', source: 'decision' }));
        c.add(entry('world', { section: 'world', source: 'news' }));
        c.add(entry('money2', { order: 2 }));
        c.add(entry('money1', { order: 1 }));
        c.add(entry('money1b', { order: 1 }));
        assert.equals('money1,money1b,money2,world,pending', sortSeasonWrapItems(c.current!.items).map((i) => i.key).join());
    });

    suite.test('換年第 4 頁：沒事不出；有事只出最急的一件，其餘收信箱', () => {
        const none = pickYearChangeExtra(new Set<YearChangeExtra>());
        assert.equals(null, none.open);
        assert.equals(0, none.mailbox.length);
        const two = pickYearChangeExtra(new Set<YearChangeExtra>(['childGrowth', 'lineage']));
        assert.equals('lineage', two.open);
        assert.equals('childGrowth', two.mailbox.join());
        const all = pickYearChangeExtra(new Set<YearChangeExtra>(['childGrowth', 'lineage', 'daughter']));
        assert.equals('daughter', all.open);
        assert.equals('lineage,childGrowth', all.mailbox.join());
    });

    return suite;
}

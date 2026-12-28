/**
 * OfficerPostSuggest — 各城 16 個官職（開放、自動任命、收入乘數）的 headless 測試
 *
 * 鎖住：官職數依都市等階（1 級 4、2 級 7、3～4 級 10、5 級 16）；每職兩項能力與兩項產業；
 * 適合度公式；自動任命全境一人一職、確定性、不留白（沒人就當地官吏）；
 * 每座城在其等階時，全部適合武將 vs 全部當地官吏的年度金、糧差距落在 30%～50%（取整例外見下）。
 */
import { assert, TestSuite } from './TestRunner';
import { cityTributeCatalog, cityTributeRowOf, cityTributeTierOf, CITY_TRIBUTE_TUNING, type CityTributeCity } from '../assets/scripts/core/systems/CityTribute';
import {
    OFFICIAL_POSTS,
    autoAppointOfficers,
    officialFitOf,
    officialIncomeMulOf,
    officialPostIsGold,
    officialPostIsGrain,
    officialPostsOfCity,
    officialPostsOpenAt,
    officerPostBlockReason,
    officerPostCityOrder,
    type OfficerPostCity,
    type OfficerPostGeneral,
} from '../assets/scripts/core/systems/OfficerPostSuggest';
import type { ZhTr } from '../assets/scripts/shared/ZhTr';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const roster = require('../assets/resources/data/generals.json') as Array<Record<string, unknown>>;

const all = (v: number) => ({ str: v, int: v, lea: v, pol: v, cha: v });

const general = (id: string, stats: Partial<OfficerPostGeneral['stats']> = {}, extra: Partial<OfficerPostGeneral> = {}): OfficerPostGeneral => ({
    id,
    name: `武將${id}`,
    status: 'Active',
    stats: { ...all(50), ...stats },
    unavailable: null,
    ...extra,
});

/** 足夠多、平均 80（適合度 1）的武將 */
const suitablePool = (n: number): OfficerPostGeneral[] => Array.from({ length: n }, (_, i) => general(`ideal${String(i).padStart(3, '0')}`, all(80)));

/** 同一城一年（四季）的金、糧；乘數缺省 1 */
function yearly(c: CityTributeCity, goldMul?: number, grainMul?: number): { gold: number; grain: number } {
    const city: CityTributeCity = { ...c, goldOfficerMul: goldMul, grainOfficerMul: grainMul };
    let gold = 0;
    let grain = 0;
    for (let k = 1; k <= 4; k++) {
        const row = cityTributeRowOf(city, [], k - 1, CITY_TRIBUTE_TUNING, k);
        gold += row.gold;
        grain += row.grain;
    }
    return { gold, grain };
}

/** 取整例外：任一年度基數低於此值時，每季 floor（最少 1）的誤差會明顯大於 1.45 倍，改測「未取整的乘數」 */
const ROUNDING_FLOOR_YEARLY = 40;

const tr: ZhTr = (_key, zhTW, ...args) => args.reduce((out, arg, i) => out.split(`{${i}}`).join(arg), zhTW);

export function createOfficerPostSuggestSuite(): TestSuite {
    const suite = new TestSuite('OfficerPostSuggest (各城 16 官職：開放、適合度、自動任命、收入乘數)');
    const catalog = cityTributeCatalog();
    const cities = Array.from(catalog.values());

    suite.test('官職資料：16 個，文官只用政治／智力／魅力，武官至少含統率或武力，每職兩項產業', () => {
        assert.equals(16, OFFICIAL_POSTS.length);
        const civil = OFFICIAL_POSTS.filter((p) => p.branch === 'civil');
        const military = OFFICIAL_POSTS.filter((p) => p.branch === 'military');
        assert.equals(11, civil.length);
        assert.equals(5, military.length);
        for (const p of civil) {
            assert.isTrue(p.abilities.every((a) => a === 'pol' || a === 'int' || a === 'cha'), `${p.name} 文官能力`);
        }
        for (const p of military) {
            assert.isTrue(p.abilities.some((a) => a === 'lea' || a === 'str'), `${p.name} 武官主能力`);
        }
        for (const p of OFFICIAL_POSTS) {
            assert.equals(2, p.items.length);
            assert.equals(2, p.abilities.length);
            assert.isTrue(p.abilities[0] !== p.abilities[1], `${p.name} 兩項能力不同`);
        }
    });

    suite.test('官職數依都市等階：1 級 4、2 級 7、3～4 級 10、5 級 16；開放的是規定的那幾個', () => {
        assert.equals(4, officialPostsOpenAt(1).length);
        assert.equals(7, officialPostsOpenAt(2).length);
        assert.equals(10, officialPostsOpenAt(3).length);
        assert.equals(10, officialPostsOpenAt(4).length);
        assert.equals(16, officialPostsOpenAt(5).length);
        const grade1 = officialPostsOpenAt(1).map((p) => p.name).sort().join(',');
        assert.equals(['太守', '戶曹', '金曹', '都尉'].sort().join(','), grade1);
        const grade2 = officialPostsOpenAt(2).map((p) => p.name);
        for (const n of ['倉曹', '功曹', '督郵']) assert.isTrue(grade2.indexOf(n) >= 0, n);
    });

    suite.test('每座城的官職數由 cityTributeTierOf 算出，且與等階對應', () => {
        for (const c of cities) {
            const grade = cityTributeTierOf(c);
            assert.equals(officialPostsOpenAt(grade).length, officialPostsOfCity(c).length, c.cityId);
        }
        const chengdu = catalog.get('chengdu') as CityTributeCity;
        assert.equals(16, officialPostsOfCity(chengdu).length);
    });

    suite.test('適合度：兩項平均 (平均−40)÷40，夾在 0～1；兩項取不同組合會不同', () => {
        const fightingPost = OFFICIAL_POSTS.find((p) => p.id === 'taishou');
        const dushu = OFFICIAL_POSTS.find((p) => p.id === 'dushu');
        assert.isTrue(fightingPost !== undefined && dushu !== undefined);
        assert.equals(1, officialFitOf(fightingPost!, all(80)));
        assert.equals(1, officialFitOf(fightingPost!, all(100)));
        assert.equals(0, officialFitOf(fightingPost!, all(40)));
        assert.equals(0, officialFitOf(fightingPost!, all(10)));
        assert.equals(0.5, officialFitOf(fightingPost!, all(60)));
        // 太守看政治＋魅力；功曹看政治＋智力：同一位高政治、高魅力的人，太守適合、功曹不適合
        const gongcao = OFFICIAL_POSTS.find((p) => p.id === 'gongcao')!;
        const strong = { str: 10, int: 20, lea: 10, pol: 90, cha: 90 };
        assert.equals(1, officialFitOf(fightingPost!, strong));
        assert.isTrue(officialFitOf(gongcao, strong) < 1);
        // 都尉看武力＋統率
        assert.equals(1, officialFitOf(dushu!, { str: 90, int: 10, lea: 90, pol: 10, cha: 10 }));
    });

    suite.test('金職、糧職判定：金職含商業／工具／餐飲／人口／建設；糧職含土地／漁業／畜牧／人口／建設', () => {
        const byId = (id: string) => OFFICIAL_POSTS.find((p) => p.id === id)!;
        assert.isTrue(officialPostIsGold(byId('jincao')));
        assert.isFalse(officialPostIsGrain(byId('jincao')));
        assert.isTrue(officialPostIsGrain(byId('hucao')) && officialPostIsGold(byId('hucao')));
        assert.isTrue(officialPostIsGrain(byId('dushu')) && !officialPostIsGold(byId('dushu')));
        for (const c of cities) {
            const open = officialPostsOfCity(c);
            assert.isTrue(open.some(officialPostIsGold), `${c.cityId} 有金職`);
            assert.isTrue(open.some(officialPostIsGrain), `${c.cityId} 有糧職`);
        }
    });

    suite.test('停權武將（非 Active、重傷等）不能任職；當地官吏適合度 0', () => {
        assert.equals('Retired', officerPostBlockReason(general('a', {}, { status: 'Retired' })) ?? '');
        assert.equals('wounded', officerPostBlockReason(general('b', {}, { unavailable: 'wounded' })) ?? '');
        assert.isTrue(officerPostBlockReason(general('c')) === null);
        const one = cityTributeCityOf('luoyang');
        const none = officialIncomeMulOf(one, {}, new Map());
        assert.equals(1, none.goldOfficerMul);
        assert.equals(1, none.grainOfficerMul);
    });

    suite.test('自動任命：確定性（輸入順序無關）、全境一人一職、格數＝開放官職總數、沒人的格由當地官吏代管', () => {
        const pool = roster.map((g) => general(String(g.id), { str: Number(g.str), int: Number(g.int), lea: Number(g.lea), pol: Number(g.pol), cha: Number(g.cha) }, { name: String(g.name), status: String(g.status) }));
        const list: OfficerPostCity[] = cities;
        const forward = autoAppointOfficers(list, pool, tr);
        const backward = autoAppointOfficers(list.slice().reverse(), pool.slice().reverse(), tr);
        assert.equals(JSON.stringify(forward.appointments), JSON.stringify(backward.appointments));
        const total = cities.reduce((s, c) => s + officialPostsOfCity(c).length, 0);
        assert.equals(total, forward.slots.length);
        const ids: string[] = [];
        for (const city of Object.keys(forward.appointments)) for (const gid of Object.values(forward.appointments[city])) ids.push(gid);
        assert.equals(ids.length, new Set(ids).size);
        assert.equals(Math.min(total, pool.length), ids.length);
        const clerks = forward.slots.filter((s) => s.generalId === null);
        assert.equals(total - ids.length, clerks.length);
        for (const s of clerks) {
            assert.equals(0, s.fit);
            assert.isTrue(s.reason.indexOf('當地官吏代管') >= 0, s.reason);
        }
    });

    suite.test('自動任命：全境只有一位武將時，只有一格派人，其餘全是當地官吏', () => {
        const result = autoAppointOfficers([cityOf('luoyang'), cityOf('ye')], [general('solo', all(90))], tr);
        const filled = result.slots.filter((s) => s.generalId !== null);
        assert.equals(1, filled.length);
        assert.equals('solo', filled[0].generalId ?? '');
        assert.equals(officialPostsOfCity(cityOf('luoyang')).length + officialPostsOfCity(cityOf('ye')).length, result.slots.length);
        assert.equals(0, result.excluded.length);
    });

    suite.test('自動任命：高分者先取；首都與等階高的城先填；同分取 id 較小', () => {
        const order = officerPostCityOrder([cityOf('nanpi'), cityOf('luoyang'), cityOf('ye')]);
        // 鄴與洛陽同為首都，鄴等階高所以先填；南皮最後
        assert.equals('ye,luoyang,nanpi', order.map((c) => c.cityId).join());
        const tie = autoAppointOfficers([cityOf('nanpi')], [general('b', all(70)), general('a', all(70))], tr);
        const first = tie.slots.find((s) => s.postId === 'taishou');
        assert.equals('a', first?.generalId ?? '');
    });

    suite.test('收入乘數：金、糧各自取開放職位的適合度平均，乘數＝1 + 0.45 × 平均', () => {
        const c = cityOf('chengdu');
        const open = officialPostsOfCity(c);
        const gold = open.filter(officialPostIsGold);
        const pool = suitablePool(16);
        const appointed: Record<string, string> = {};
        open.forEach((p, i) => { appointed[p.id] = pool[i].id; });
        const mul = officialIncomeMulOf(c, appointed, new Map(pool.map((g) => [g.id, g])));
        assert.equals(1.45, mul.goldOfficerMul);
        assert.equals(1.45, mul.grainOfficerMul);
        // 只派一個金職（適合度 1），其餘當地官吏：金乘數 = 1 + 0.45 × 1 ÷ 金職數
        const onlyOne = officialIncomeMulOf(c, { [gold[0].id]: pool[0].id }, new Map(pool.map((g) => [g.id, g])));
        assert.isTrue(Math.abs(onlyOne.goldOfficerMul - (1 + 0.45 / gold.length)) < 1e-9);
    });

    suite.test('每座城在其等階：全部適合武將 vs 全部當地官吏，年度金、糧差距 30%～50%（取整例外見下）', () => {
        const failures: string[] = [];
        for (const c of cities) {
            const open = officialPostsOfCity(c);
            const pool = suitablePool(open.length);
            const appointed: Record<string, string> = {};
            open.forEach((p, i) => { appointed[p.id] = pool[i].id; });
            const mul = officialIncomeMulOf(c, appointed, new Map(pool.map((g) => [g.id, g])));
            const clerk = yearly(c);
            const suit = yearly(c, mul.goldOfficerMul, mul.grainOfficerMul);
            assert.isTrue(suit.gold >= clerk.gold && suit.grain >= clerk.grain, `${c.cityId} 不應變少`);
            if (Math.min(clerk.gold, clerk.grain) < ROUNDING_FLOOR_YEARLY) {
                // 取整例外：小城每季 floor（最少 1），年度差距會偏離 45%；這裡只確認未取整的乘數確實是 1.45
                assert.equals(1.45, mul.goldOfficerMul, `${c.cityId} 金乘數`);
                assert.equals(1.45, mul.grainOfficerMul, `${c.cityId} 糧乘數`);
                continue;
            }
            const gp = (suit.gold / clerk.gold - 1) * 100;
            const gr = (suit.grain / clerk.grain - 1) * 100;
            if (gp < 30 || gp > 50 || gr < 30 || gr > 50) failures.push(`${c.cityId} 金${gp.toFixed(1)}% 糧${gr.toFixed(1)}%`);
        }
        assert.equals('', failures.join('; '));
    });

    suite.test('不同武將適合不同職位：政治魅力高者太守適合度高，政治智力高者功曹適合度高', () => {
        const pc = { str: 20, int: 20, lea: 20, pol: 95, cha: 95 };
        const pi = { str: 20, int: 95, lea: 20, pol: 95, cha: 20 };
        const taishou = OFFICIAL_POSTS.find((p) => p.id === 'taishou')!;
        const gongcao = OFFICIAL_POSTS.find((p) => p.id === 'gongcao')!;
        assert.isTrue(officialFitOf(taishou, pc) > officialFitOf(taishou, pi));
        assert.isTrue(officialFitOf(gongcao, pi) > officialFitOf(gongcao, pc));
    });

    suite.test('zhTW 後備字：說明句帶武將名、能力名、城名與職位名', () => {
        const result = autoAppointOfficers([cityOf('nanpi')], [general('x', all(80), { name: '甲' })], tr);
        const s = result.slots.find((slot) => slot.generalId === 'x');
        assert.isTrue(!!s && s.reason.indexOf('甲') >= 0 && s.reason.indexOf('100%') >= 0, s?.reason);
    });

    return suite;
}

function cityOf(id: string): OfficerPostCity {
    const c = cityTributeCatalog().get(id);
    if (!c) throw new Error(`no city ${id}`);
    return c;
}

function cityTributeCityOf(id: string): CityTributeCity {
    return cityOf(id);
}

/**
 * CityItemGrowth — 各城產業每季成長的 headless 測試（純函式，未接入季結算）
 *
 * 鎖住：每職影響兩項、同項多職適合度相加；只計本城開放、已任職可任職的官職；
 * 公式原文（四捨五入）的整數停滯；【暫定】accumulate 變體的 1／3／5 年表；
 * 0～100、只升不降、起始值 + 30 上限。
 */
import { CITY_ITEM_GROWTH_CAP, CITY_ITEM_KEYS, cityItemFitSum, cityItemGrowthSeason, previewSeasonItemChange, type CityItemGrowthInput, type CityItemValues, type CityItemRounding } from '../assets/scripts/core/systems/CityItemGrowth';
import { OFFICIAL_POSTS, officialFitOf, officialPostsOfCity, type OfficerPostGeneral, type OfficialItem } from '../assets/scripts/core/systems/OfficerPostSuggest';
import type { CityTributeCity } from '../assets/scripts/core/systems/CityTribute';
import { assert, TestSuite } from './TestRunner';

const SEASONS_PER_YEAR = 4;
const ALL_FIT = { str: 100, int: 100, lea: 100, pol: 100, cha: 100 };

/** 等階 5（都城）：所有官職開放 */
const GREAT: CityTributeCity = { cityId: 'great', tier: 'capital', capital: true, specialties: [], terrainSkin: '', population: 300000, commerce: 100, fertility: 50, construction: 100, security: 50, education: 50, tool: 50, fishing: 50, catering: 50, herding: 50 };
/** 等階 1（小城）：只開 4 個官職 */
const SMALL: CityTributeCity = { cityId: 'small', tier: 'small', capital: false, specialties: [], terrainSkin: '', population: 0, commerce: 0, fertility: 50, construction: 0, security: 50, education: 50, tool: 50, fishing: 50, catering: 50, herding: 50 };

const START_VALUE = 50;
function startItems(v: number): CityItemValues {
    const out: Record<string, number> = {};
    for (const k of CITY_ITEM_KEYS) out[k] = v;
    return out as unknown as CityItemValues;
}

/** 全部 16 個官職都派了「全適合」武將（適合度 1） */
function allSuitable(): { appointed: Record<string, string>; generals: Map<string, OfficerPostGeneral> } {
    const generals = new Map<string, OfficerPostGeneral>();
    const appointed: Record<string, string> = {};
    for (const p of OFFICIAL_POSTS) {
        const id = `g_${p.id}`;
        generals.set(id, { id, name: p.name, status: 'Active', stats: ALL_FIT });
        appointed[p.id] = id;
    }
    return { appointed, generals };
}

function inputOf(city: CityTributeCity, items: CityItemValues, base: CityItemValues, rounding?: CityItemRounding, carry?: Partial<Record<OfficialItem, number>>): CityItemGrowthInput {
    const { appointed, generals } = allSuitable();
    return { city, items, base, appointed, generals, rounding, carry };
}

/** 連跑 n 季（同一城、同一起始值、全適合任職）；回傳最後一季的數值 */
function runSeasons(city: CityTributeCity, n: number, rounding: CityItemRounding): CityItemValues {
    let items = startItems(START_VALUE);
    let carry: Partial<Record<OfficialItem, number>> = {};
    for (let s = 0; s < n; s++) {
        const r = cityItemGrowthSeason(inputOf(city, items, startItems(START_VALUE), rounding, carry));
        items = r.items;
        carry = r.carry;
    }
    return items;
}

function assertTable(label: string, got: CityItemValues, want: Record<string, number>): void {
    for (const k of CITY_ITEM_KEYS) {
        assert.equals(want[k], got[k], `${label} ${k}`);
    }
}

export function createCityItemGrowthSuite(): TestSuite {
    const suite = new TestSuite('城的產業每季成長');

    suite.test('適合度：每項產業只計影響它的官職；本城開放的才算（小城 4 個、都城 16 個）', () => {
        assert.equals(16, officialPostsOfCity(GREAT).length);
        assert.equals(4, officialPostsOfCity(SMALL).length);
        const { appointed, generals } = allSuitable();
        const base = { appointed, generals, city: SMALL };
        // 小城開放的職位裡，只有都尉（security、herding）影響畜牧
        assert.equals(1, cityItemFitSum({ ...base, items: startItems(0), base: startItems(0) }, 'herding'));
        // 都城：畜牧有 田曹、都尉、尉曹 三職
        assert.equals(3, cityItemFitSum({ ...base, city: GREAT, items: startItems(0), base: startItems(0) }, 'herding'));
    });

    suite.test('適合度：同一項產業上多個官職的適合度相加（不取最大）', () => {
        const pop = OFFICIAL_POSTS.filter((p) => p.items.indexOf('population') >= 0);
        assert.equals(4, pop.length);
        const stats = { str: 60, int: 60, lea: 60, pol: 60, cha: 60 };
        const fit = officialFitOf(pop[0], stats);
        assert.isTrue(fit > 0 && fit < 1, '測試用適合度應在 0～1 之間');
        const generals = new Map<string, OfficerPostGeneral>();
        const appointed: Record<string, string> = {};
        for (const p of pop) {
            generals.set(`g_${p.id}`, { id: `g_${p.id}`, name: p.name, status: 'Active', stats });
            appointed[p.id] = `g_${p.id}`;
        }
        const sum = cityItemFitSum({ city: GREAT, items: startItems(0), base: startItems(0), appointed, generals }, 'population');
        const expect = pop.reduce((s, p) => s + officialFitOf(p, stats), 0);
        assert.isTrue(Math.abs(sum - expect) < 1e-9, `人口 適合度加總 ${sum} ≠ ${expect}`);
        assert.isTrue(sum > fit, '多職應比單職高');
    });

    suite.test('適合度：未任職、重傷／被俘（unavailable）或非 Active 的武將不計', () => {
        const { appointed, generals } = allSuitable();
        const taishou = appointed.taishou;
        generals.set(taishou, { id: taishou, name: '太守', status: 'Active', stats: ALL_FIT, unavailable: '重傷' });
        const withBlock = cityItemFitSum({ city: GREAT, items: startItems(0), base: startItems(0), appointed, generals }, 'population');
        const { appointed: a2, generals: g2 } = allSuitable();
        const full = cityItemFitSum({ city: GREAT, items: startItems(0), base: startItems(0), appointed: a2, generals: g2 }, 'population');
        assert.equals(full - 1, withBlock);
        const noOne = cityItemFitSum({ city: GREAT, items: startItems(0), base: startItems(0), appointed: {}, generals }, 'population');
        assert.equals(0, noOne);
    });

    suite.test('公式原文（round）：單職適合度 1、數值 50 → 原始 0.25，四捨五入後 0；兩職（工具）原始 0.5 → +1', () => {
        const generals = new Map<string, OfficerPostGeneral>([['g', { id: 'g', name: '甲', status: 'Active', stats: ALL_FIT }]]);
        const one = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: { dushu: 'g' }, generals, rounding: 'round' });
        // 都尉影響 security、herding；只派了都尉：1 × 0.5 × (100 − 50) ÷ 100 = 0.25
        assert.equals(0.25, one.raw.security);
        assert.equals(0, one.delta.security);
        assert.equals(50, one.items.security);
        const two = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: { jincao: 'g', tieguan: 'g' }, generals: new Map([['g', { id: 'g', name: '甲', status: 'Active', stats: ALL_FIT }]]), rounding: 'round' });
        assert.equals(0.5, two.raw.tool);
        assert.equals(1, two.delta.tool);
        assert.equals(51, two.items.tool);
    });

    suite.test('公式原文（round）整數停滯：全部適合但每項只有 1～2 職時，數值會停在某一點不再動（不是每季都 0，但會卡住）', () => {
        // 2 職的項目：0.5×(100−50)×2/100 = 0.5 → +1 後 51，之後原始 < 0.5 就 0
        const r20 = runSeasons(GREAT, 20, 'round');
        assert.equals(51, r20.tool, '工具（2 職）應卡在 51');
        assert.equals(51, r20.catering, '餐飲（2 職）應卡在 51');
        assert.equals(51, r20.education, '教化（2 職）應卡在 51');
    });

    suite.test('單職典型適合度（0.6）在 round 下整季都是 0（數值 50 起）', () => {
        const generals = new Map<string, OfficerPostGeneral>();
        const stats = { str: 64, int: 64, lea: 64, pol: 64, cha: 64 };
        generals.set('g', { id: 'g', name: '乙', status: 'Active', stats });
        const fit = officialFitOf(OFFICIAL_POSTS.find((p) => p.id === 'dushu')!, stats);
        assert.isTrue(Math.abs(fit - 0.6) < 1e-9, `適合度應為 0.6，實得 ${fit}`);
        let items = startItems(50);
        for (let s = 0; s < 40; s++) {
            const r = cityItemGrowthSeason({ city: GREAT, items, base: startItems(50), appointed: { dushu: 'g' }, generals, rounding: 'round' });
            assert.equals(0, r.delta.herding, `第 ${s + 1} 季不應成長`);
            items = r.items;
        }
    });

    suite.test('【暫定】accumulate：小數留到下一季，單職 0.6 適合度會慢慢長（不是整季 0）', () => {
        const generals = new Map<string, OfficerPostGeneral>();
        const stats = { str: 64, int: 64, lea: 64, pol: 64, cha: 64 };
        generals.set('g', { id: 'g', name: '乙', status: 'Active', stats });
        let items = startItems(50);
        let carry: Partial<Record<OfficialItem, number>> = {};
        for (let s = 0; s < 12; s++) {
            const r = cityItemGrowthSeason({ city: GREAT, items, base: startItems(50), appointed: { dushu: 'g' }, generals, rounding: 'accumulate', carry });
            items = r.items;
            carry = r.carry;
        }
        assert.isTrue(items.herding > 50, '12 季後畜牧應有成長');
        assert.isTrue(items.herding <= 80, '不得超過起始值 + 30');
    });

    suite.test('【暫定】1／3／5 年表：都城、16 職全部適合、起始 50（accumulate）', () => {
        assertTable('1 年（4 季）', runSeasons(GREAT, 1 * SEASONS_PER_YEAR, 'accumulate'), {
            commerce: 52, tool: 51, catering: 51, population: 53, construction: 54,
            soil: 53, fishing: 51, herding: 52, education: 51, security: 54,
        });
        assertTable('3 年（12 季）', runSeasons(GREAT, 3 * SEASONS_PER_YEAR, 'accumulate'), {
            commerce: 58, tool: 55, catering: 55, population: 60, construction: 63,
            soil: 60, fishing: 55, herding: 58, education: 55, security: 63,
        });
        assertTable('5 年（20 季）', runSeasons(GREAT, 5 * SEASONS_PER_YEAR, 'accumulate'), {
            commerce: 63, tool: 59, catering: 59, population: 66, construction: 70,
            soil: 66, fishing: 59, herding: 63, education: 59, security: 70,
        });
    });

    suite.test('上限：起始值 + 30（起始 50 → 最高 80），跑很多季也不超過，且停在上限', () => {
        const r = runSeasons(GREAT, 200, 'accumulate');
        for (const k of CITY_ITEM_KEYS) {
            assert.isTrue(r[k] <= 50 + CITY_ITEM_GROWTH_CAP, `${k} 超過上限 ${r[k]}`);
        }
        assert.equals(80, r.construction, '構建（5 職）應停在 80');
    });

    suite.test('範圍與只升不降：數值夾在 0～100；原本已超過上限的不往下拉；沒有任職的不動', () => {
        const items = { commerce: 100, tool: 0, catering: 95, population: 150, construction: 79, soil: 80, fishing: 0, herding: 40, education: 81, security: -5 } as unknown as CityItemValues;
        const base = { commerce: 100, tool: 0, catering: 60, population: 50, construction: 40, soil: 50, fishing: 0, herding: 40, education: 50, security: 50 } as unknown as CityItemValues;
        for (const rounding of ['round', 'accumulate'] as const) {
            const r = cityItemGrowthSeason(inputOf(GREAT, items, base, rounding));
            for (const k of CITY_ITEM_KEYS) {
                assert.isTrue(r.items[k] >= 0 && r.items[k] <= 100, `${rounding} ${k} 出界 ${r.items[k]}`);
                assert.isTrue(r.items[k] >= Math.min(100, Math.max(0, items[k])), `${rounding} ${k} 下降了`);
            }
            assert.equals(100, r.items.commerce, '已滿不動');
            assert.equals(95, r.items.catering, '餐飲 95 > 起始 60 + 30，只升不降，不動');
            assert.equals(100, r.items.population, '超過 100 的輸入夾回 100');
        }
        const none = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: {}, generals: new Map(), rounding: 'accumulate' });
        for (const k of CITY_ITEM_KEYS) assert.equals(50, none.items[k], `無任職 ${k} 應不動`);
    });

    suite.test('同一輸入永遠同一輸出（確定性）；輸入不被改寫', () => {
        const items = startItems(50);
        const a = cityItemGrowthSeason(inputOf(GREAT, items, startItems(50), 'accumulate'));
        const b = cityItemGrowthSeason(inputOf(GREAT, items, startItems(50), 'accumulate'));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(50, items.construction);
    });

    suite.test('預覽「這季會變多少」：同一項產業兩個適合職位，delta 為 1；只有一職則為 0（起始 50，公式原文）', () => {
        const { generals } = allSuitable();
        const one = previewSeasonItemChange(startItems(50), { city: GREAT, base: startItems(50), appointed: { jincao: 'g_jincao' }, generals });
        const two = previewSeasonItemChange(startItems(50), { city: GREAT, base: startItems(50), appointed: { jincao: 'g_jincao', tieguan: 'g_tieguan' }, generals });
        const tool1 = one.find((x) => x.id === 'tool')!;
        const tool2 = two.find((x) => x.id === 'tool')!;
        assert.equals(0, tool1.delta, '單職 0.25 四捨五入為 0');
        assert.equals(1, tool2.delta, '雙職 0.5 四捨五入為 1');
        assert.equals(50, tool2.now);
        assert.equals(51, tool2.next);
        // 預覽與季結算的增量一致（同一套公式）
        const season = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: { jincao: 'g_jincao', tieguan: 'g_tieguan' }, generals });
        for (const x of two) assert.equals(season.delta[x.id], x.delta, `${x.id} 預覽 ≠ 季結算`);
        assert.equals(CITY_ITEM_KEYS.join(','), two.map((x) => x.id).join(','), '欄位順序同 CITY_ITEM_KEYS');
    });

    suite.test('預覽上限：起始 + 30 不超過（起始 0、數值 29 → 30；已在上限 30 → delta 0）', () => {
        const { appointed, generals } = allSuitable();
        const near = previewSeasonItemChange(startItems(29), { city: GREAT, base: startItems(0), appointed, generals });
        for (const x of near) {
            assert.equals(30, x.next, `${x.id} 應夾在 30`);
            assert.equals(1, x.delta, `${x.id} 應只加 1`);
        }
        const atCap = previewSeasonItemChange(startItems(30), { city: GREAT, base: startItems(0), appointed, generals });
        for (const x of atCap) {
            assert.equals(30, x.next, `${x.id} 已到上限不動`);
            assert.equals(0, x.delta);
        }
        assert.equals(CITY_ITEM_GROWTH_CAP, 30);
    });

    suite.test('預覽範圍：now 與 next 夾在 0～100；超過 100 的輸入顯示為 100，delta 為 0', () => {
        const { appointed, generals } = allSuitable();
        const items = { ...startItems(0), commerce: 150, tool: -5 } as unknown as CityItemValues;
        const out = previewSeasonItemChange(items, { city: GREAT, base: startItems(0), appointed, generals });
        const com = out.find((x) => x.id === 'commerce')!;
        const tool = out.find((x) => x.id === 'tool')!;
        assert.equals(100, com.now);
        assert.equals(100, com.next);
        assert.equals(0, com.delta);
        assert.equals(0, tool.now);
        assert.isTrue(tool.next >= 0 && tool.next <= 100);
    });

    suite.test('預覽沒有任命：每項 delta 為 0，next 等於 now；不改傳入的數值', () => {
        const items = startItems(50);
        const snapshot = JSON.stringify(items);
        const out = previewSeasonItemChange(items, { city: GREAT, base: startItems(50), appointed: {}, generals: new Map() });
        assert.equals(CITY_ITEM_KEYS.length, out.length);
        for (const x of out) {
            assert.equals(0, x.delta, `${x.id} 無任命應為 0`);
            assert.equals(x.now, x.next, `${x.id} next 應等於 now`);
        }
        assert.equals(snapshot, JSON.stringify(items));
    });

    return suite;
}

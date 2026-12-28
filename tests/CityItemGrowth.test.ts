/**
 * CityItemGrowth — 各城產業每季成長的 headless 測試（純函式，未接入季結算）
 *
 * 鎖住：每職影響兩項、同項多職適合度相加；只計本城開放、已任職可任職的官職；
 * 單季增量取到十分之一點（不再整數停滯）；成長係數 rate 讀 city-officials.provisional.json；
 * 0～100、只升不降、起始值 + 30 上限。
 */
import { CITY_ITEM_GROWTH_CAP, CITY_ITEM_KEYS, cityItemFitSum, cityItemGrowthRate, cityItemGrowthSeason, previewSeasonItemChange, type CityItemGrowthInput, type CityItemValues } from '../assets/scripts/core/systems/CityItemGrowth';
import { OFFICIAL_POSTS, officialFitOf, officialPostsOfCity, type OfficerPostGeneral } from '../assets/scripts/core/systems/OfficerPostSuggest';
import type { CityTributeCity } from '../assets/scripts/core/systems/CityTribute';
import officials from '../assets/resources/data/city-officials.provisional.json';
import { assert, TestSuite } from './TestRunner';

/** 公式的手算例都以係數 0.5 算；正式係數是可調參數，測完還原 */
function atHalf(run: () => void): () => void {
    return () => {
        const growth = (officials as unknown as { itemGrowth: { rate: number } }).itemGrowth;
        const saved = growth.rate;
        growth.rate = 0.5;
        try { run(); } finally { growth.rate = saved; }
    };
}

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

function inputOf(city: CityTributeCity, items: CityItemValues, base: CityItemValues): CityItemGrowthInput {
    const { appointed, generals } = allSuitable();
    return { city, items, base, appointed, generals };
}

/** 連跑 n 季（同一城、同一起始值、全適合任職）；回傳最後一季的數值 */
function runSeasons(city: CityTributeCity, n: number): CityItemValues {
    let items = startItems(START_VALUE);
    for (let s = 0; s < n; s++) {
        items = cityItemGrowthSeason(inputOf(city, items, startItems(START_VALUE))).items;
    }
    return items;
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

    suite.test('成長係數 rate 讀自 city-officials.provisional.json 的 itemGrowth.rate（暫定，可調）', () => {
        assert.equals((officials as unknown as { itemGrowth: { rate: number } }).itemGrowth.rate, cityItemGrowthRate());
        assert.isTrue(cityItemGrowthRate() > 0);
    });

    suite.test('取到十分之一點（不再整數停滯）：單職適合度 1、數值 50 → 原始 0.25，取到 0.3；兩職（工具）原始 0.5 → +0.5', atHalf(() => {
        const { appointed, generals } = allSuitable();
        // 都尉影響 security、herding（只派它：適合度 1）
        const one = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: { dushu: appointed.dushu }, generals });
        assert.equals(0.25, one.raw.herding, '單職原始 0.25');
        assert.equals(50.3, one.items.herding, '單職取到 0.3');
        const two = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: { jincao: 'g_jincao', tieguan: 'g_tieguan' }, generals });
        assert.equals(0.5, two.raw.tool);
        assert.equals(50.5, two.items.tool);
        assert.equals(0.5, two.delta.tool);
        assert.equals(50, two.items.soil, '未受任職影響的產業不動');
    }));

    suite.test('單季取整：原始 0.04 → 0；0.05 → 0.1（十分之一點四捨五入）', atHalf(() => {
        // 單職適合度 1、數值 v：raw = 0.5 × (100 − v) ÷ 100；v = 92 → 0.04；v = 90 → 0.05
        const { appointed, generals } = allSuitable();
        const at = (v: number) => cityItemGrowthSeason({ city: GREAT, items: startItems(v), base: startItems(v), appointed: { dushu: appointed.dushu }, generals });
        const low = at(92);
        assert.isTrue(Math.abs(low.raw.herding - 0.04) < 1e-9, '原始 0.04');
        assert.equals(92, low.items.herding, 'raw 0.04 取到 0');
        const hi = at(90);
        assert.equals(90.1, hi.items.herding, 'raw 0.05 取到 0.1');
    }));

    suite.test('全部適合（16 職）起始 50 的一季：每項增量 = 適合職數 × 0.5 × 50 ÷ 100，取到十分之一點', atHalf(() => {
        const r = runSeasons(GREAT, 1);
        // 都城 16 職全開：每項的適合職數 × 0.25（= 1 × 0.5 × 50 ÷ 100），取到十分之一點
        const count = (item: string): number => officialPostsOfCity(GREAT).filter((p) => p.items.indexOf(item as never) >= 0).length;
        for (const k of CITY_ITEM_KEYS) {
            const expect = Math.round(count(k) * 0.5 * 50 / 100 * 10) / 10;
            assert.equals(50 + expect, r[k], `${k} 一季後`);
        }
    }));

    suite.test('上限：起始值 + 30（起始 50 → 最高 80），跑很多季也不超過，且停在上限', () => {
        const r = runSeasons(GREAT, 400);
        for (const k of CITY_ITEM_KEYS) assert.equals(80, r[k], `${k} 應停在 80`);
        assert.equals(CITY_ITEM_GROWTH_CAP, 30);
    });

    suite.test('範圍與只升不降：數值夾在 0～100；原本已超過上限的不往下拉；沒有任職的不動', () => {
        const { appointed, generals } = allSuitable();
        const items = { ...startItems(50), commerce: 120, tool: -3, soil: 99.95 } as unknown as CityItemValues;
        const base = startItems(50);
        const r = cityItemGrowthSeason({ city: GREAT, items, base, appointed, generals });
        for (const k of CITY_ITEM_KEYS) {
            assert.isTrue(r.items[k] >= 0 && r.items[k] <= 100, `${k} 出界 ${r.items[k]}`);
            assert.isTrue(r.items[k] >= Math.min(100, Math.max(0, items[k])), `${k} 下降了`);
        }
        assert.equals(100, r.items.commerce, '超過 100 夾到 100');
        const none = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: {}, generals: new Map() });
        for (const k of CITY_ITEM_KEYS) assert.equals(50, none.items[k], `${k} 無任職不動`);
    });

    suite.test('同一輸入永遠同一輸出（確定性）；輸入不被改寫', () => {
        const items = startItems(50);
        const a = cityItemGrowthSeason(inputOf(GREAT, items, startItems(50)));
        const b = cityItemGrowthSeason(inputOf(GREAT, items, startItems(50)));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(50, items.construction);
    });

    suite.test('預覽「這季會變多少」：同一項產業兩個適合職位，delta 為 0.5；只有一職則為 0.3（起始 50）', atHalf(() => {
        const { generals } = allSuitable();
        const one = previewSeasonItemChange(startItems(50), { city: GREAT, base: startItems(50), appointed: { jincao: 'g_jincao' }, generals });
        const two = previewSeasonItemChange(startItems(50), { city: GREAT, base: startItems(50), appointed: { jincao: 'g_jincao', tieguan: 'g_tieguan' }, generals });
        const tool1 = one.find((x) => x.id === 'tool')!;
        const tool2 = two.find((x) => x.id === 'tool')!;
        assert.equals(0.3, tool1.delta, '單職 0.25 取到十分之一點為 0.3');
        assert.equals(0.5, tool2.delta, '雙職 0.5');
        assert.equals(50, tool2.now);
        assert.equals(50.5, tool2.next);
        // 預覽與季結算的增量一致（同一套公式）
        const season = cityItemGrowthSeason({ city: GREAT, items: startItems(50), base: startItems(50), appointed: { jincao: 'g_jincao', tieguan: 'g_tieguan' }, generals });
        for (const x of two) assert.equals(season.delta[x.id], x.delta, `${x.id} 預覽 ≠ 季結算`);
        assert.equals(CITY_ITEM_KEYS.join(','), two.map((x) => x.id).join(','), '欄位順序同 CITY_ITEM_KEYS');
    }));

    suite.test('預覽上限：起始 + 30 不超過（起始 0、數值 29.9 → 30；已在上限 30 → delta 0）', () => {
        const { appointed, generals } = allSuitable();
        const near = previewSeasonItemChange(startItems(29.9), { city: GREAT, base: startItems(0), appointed, generals });
        for (const x of near) {
            assert.equals(30, x.next, `${x.id} 應夾在 30`);
            assert.equals(0.1, x.delta, `${x.id} 應只加 0.1`);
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

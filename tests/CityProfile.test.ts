/**
 * CityProfile — 城市資料欄位與型別驗證（包23 P23-C01；PROG-2-10620）
 *
 * 驗證：試驗資料檔讀取後通過型別檢查；缺欄位、物價越界、相鄰不對稱皆被拒；物價 clamp 0.85～1.25。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    PRICE_OFFSET_MAX,
    PRICE_OFFSET_MIN,
    clampPriceOffset,
    getRareSpecialty,
    parseCityProfileFile,
} from '../assets/scripts/core/city/CityProfile';

function readCityFile(): any {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/city-profiles.provisional.json'), 'utf8'));
}

function cloneFile(): any {
    return JSON.parse(JSON.stringify(readCityFile()));
}

export function createCityProfileSuite(): TestSuite {
    const suite = new TestSuite('CityProfile (城市資料欄位與型別 PROG-2-10620)');

    suite.test('試驗資料檔（至少兩座相鄰城市）讀取後通過型別檢查', () => {
        const result = parseCityProfileFile(readCityFile());
        assert.isTrue(result.ok, result.ok ? '' : result.errors.join('; '));
        if (!result.ok) return;
        assert.isTrue(result.cities.length >= 2);
        assert.isTrue(result.cities[0].adjacency.includes(result.cities[1].cityId));
    });

    suite.test('缺欄位（region）與缺 cityId 報錯', () => {
        const f = cloneFile();
        delete f.cities[0].region;
        delete f.cities[1].cityId;
        const result = parseCityProfileFile(f);
        assert.isFalse(result.ok);
        if (result.ok) return;
        assert.isTrue(result.errors.some((e) => e.includes('region')));
        assert.isTrue(result.errors.some((e) => e.includes('cityId')));
    });

    suite.test('物價偏移越界（1.3）被拒；clamp 夾在 0.85～1.25', () => {
        const f = cloneFile();
        f.cities[0].priceOffset.arms = 1.3;
        const result = parseCityProfileFile(f);
        assert.isFalse(result.ok);
        assert.equals(0.85, PRICE_OFFSET_MIN);
        assert.equals(1.25, PRICE_OFFSET_MAX);
        assert.equals(0.85, clampPriceOffset(0.2));
        assert.equals(1.25, clampPriceOffset(3));
        assert.equals(1, clampPriceOffset(NaN));
        assert.equals(1.05, clampPriceOffset(1.05));
    });

    suite.test('相鄰未回指（非雙向）與指向未知城市被拒', () => {
        const f = cloneFile();
        f.cities[1].adjacency = ['atlantis'];
        const result = parseCityProfileFile(f);
        assert.isFalse(result.ok);
        if (result.ok) return;
        assert.isTrue(result.errors.some((e) => e.includes('未知城市')));
        assert.isTrue(result.errors.some((e) => e.includes('未回指')));
    });

    suite.test('provisional 非 true 或 schema 錯誤被拒', () => {
        const f = cloneFile();
        f.provisional = false;
        f.schema = 'wrong';
        const result = parseCityProfileFile(f);
        assert.isFalse(result.ok);
    });

    // 五州草案城的稀有特產在商品表裡沒有對應品項（或單價不夠高）時不放，欄位本來就是選填
    suite.test('每座試驗城市（洛陽、許昌）都有稀有特產；有稀有特產的城不與常見特產重複', () => {
        const result = parseCityProfileFile(readCityFile());
        assert.isTrue(result.ok, result.ok ? '' : result.errors.join('; '));
        if (!result.ok) return;
        for (const c of result.cities) {
            const rare = getRareSpecialty(c);
            if (c.cityId === 'luoyang' || c.cityId === 'xuchang') assert.isTrue(rare !== null, `${c.cityId} 缺稀有特產`);
            assert.isFalse(c.specialties.includes(rare as string), `${c.cityId} 稀有特產與常見特產重複`);
        }
    });

    suite.test('稀有特產的商品 id 必須存在於商品資料檔', () => {
        const goods = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/market-goods-provisional.json'), 'utf8')).goods as { id: string }[];
        const goodIds = new Set(goods.map((g) => g.id));
        const result = parseCityProfileFile(readCityFile());
        if (!result.ok) { assert.isTrue(false, result.errors.join('; ')); return; }
        for (const c of result.cities) {
            const rare = getRareSpecialty(c);
            if (rare === null) continue;
            assert.isTrue(goodIds.has(rare), `${c.cityId} 稀有特產 ${rare} 不在商品資料檔`);
        }
    });

    suite.test('每座城市的常見與稀有特產 id 都能在商品表解析', () => {
        const goods = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/market-goods-provisional.json'), 'utf8')).goods as { id: string }[];
        const goodIds = new Set(goods.map((g) => g.id));
        const result = parseCityProfileFile(readCityFile());
        if (!result.ok) { assert.isTrue(false, result.errors.join('; ')); return; }
        for (const c of result.cities) {
            for (const id of [...c.specialties, ...(c.rareSpecialty ? [c.rareSpecialty] : [])]) {
                assert.isTrue(goodIds.has(id), `${c.cityId} 的特產 ${id} 不在商品資料檔`);
            }
        }
    });

    suite.test('稀有特產單價大於同城每一項常見特產單價', () => {
        const goods = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/market-goods-provisional.json'), 'utf8')).goods as { id: string; basePrice: number }[];
        const priceOf = new Map(goods.map((g) => [g.id, g.basePrice] as const));
        const result = parseCityProfileFile(readCityFile());
        if (!result.ok) { assert.isTrue(false, result.errors.join('; ')); return; }
        for (const c of result.cities) {
            const rare = getRareSpecialty(c);
            if (rare === null) continue;
            for (const common of c.specialties as string[]) {
                assert.isTrue((priceOf.get(rare) ?? 0) > (priceOf.get(common) ?? 0), `${c.cityId} 稀有 ${rare} 單價未高於常見 ${common}`);
            }
        }
    });

    suite.test('城市特產商品的名稱四語系鍵齊全且非空', () => {
        const goods = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/market-goods-provisional.json'), 'utf8')).goods as { id: string; name: Record<string, string> }[];
        const result = parseCityProfileFile(readCityFile());
        if (!result.ok) { assert.isTrue(false, result.errors.join('; ')); return; }
        const used = new Set<string>();
        for (const c of result.cities) {
            if (c.rareSpecialty) used.add(c.rareSpecialty);
            for (const id of c.specialties as string[]) used.add(id);
        }
        for (const g of goods.filter((x) => used.has(x.id))) {
            for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
                assert.isTrue(typeof g.name?.[lang] === 'string' && g.name[lang].length > 0, `${g.id} 缺 name.${lang}`);
            }
        }
    });

    suite.test('稀有特產缺欄位時容錯：解析通過、取值為 null', () => {
        const f = cloneFile();
        for (const c of f.cities) delete c.rareSpecialty;
        const result = parseCityProfileFile(f);
        assert.isTrue(result.ok, result.ok ? '' : result.errors.join('; '));
        if (!result.ok) return;
        for (const c of result.cities) assert.equals(null, getRareSpecialty(c));
    });

    suite.test('稀有特產為空字串或與常見特產重複會被拒', () => {
        const empty = cloneFile();
        empty.cities[0].rareSpecialty = '';
        const r1 = parseCityProfileFile(empty);
        assert.isFalse(r1.ok);

        const dup = cloneFile();
        dup.cities[0].rareSpecialty = dup.cities[0].specialties[0];
        const r2 = parseCityProfileFile(dup);
        assert.isFalse(r2.ok);
        if (r2.ok) return;
        assert.isTrue(r2.errors.some((e) => e.includes('重複')));
    });

    return suite;
}

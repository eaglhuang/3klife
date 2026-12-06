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

    return suite;
}

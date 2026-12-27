/**
 * 兩城切換驗證（包23 P23-C03）：城池卡切換相鄰城市時載入各自資料；來回切換不殘留前城文字。
 * 驗證：城名與資料一致；特產、物價、地域圈來自城市資料；相鄰一跳可切、非相鄰與敵對城被擋；翻譯注入。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { parseCityProfileFile, type CityProfile } from '../assets/scripts/core/city/CityProfile';
import {
    buildCityHubCityTexts, buildLobbyCityHubView, switchCityHubCity, type LobbyCityHubInput,
} from '../assets/scripts/ui/core/LobbyCityHubController';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';

const ROOT = join(__dirname, '..');

function loadCities(): CityProfile[] {
    const raw = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/city-profiles.provisional.json'), 'utf8'));
    const parsed = parseCityProfileFile(raw);
    if (!parsed.ok) throw new Error(`城市資料驗證失敗：${parsed.errors.join('; ')}`);
    return parsed.cities;
}

function city(cities: readonly CityProfile[], id: string): CityProfile {
    const found = cities.find(c => c.cityId === id);
    if (!found) throw new Error(`缺少城市 ${id}`);
    return found;
}

function hubInput(cityProfile: CityProfile | null): LobbyCityHubInput {
    return {
        seat: 'jing', leadName: '魏延', officerRank: '郡守', gold: 1000, gems: 10, food: 600,
        cityTroops: 100, cityTroopsCap: 200, totalSeasonsElapsed: 0, fame: 0,
        territoryCount: 2, rivals: createRivalWorld(), openCategory: null, city: cityProfile,
    };
}

// 線狀鄰接：A — B — C — D（測試用，非正式資料）
const LINE: CityProfile[] = ['A', 'B', 'C', 'D'].map((id, i, arr) => ({
    cityId: id,
    name: `城${id}`,
    region: 'central_plains',
    terrainSkin: 'loess_north',
    adjacency: i === 0 ? [arr[1]] : i === arr.length - 1 ? [arr[i - 1]] : [arr[i - 1], arr[i + 1]],
    specialties: [],
    priceOffset: { arms: 1, food: 1 },
    facilityOwnerSeeds: [],
    roamingNpcs: [],
    governance: { baseTaxRate: 0.1, baseStability: 50 },
    provisional: true,
}));

export function createCityHubSwitchSuite(): TestSuite {
    const suite = new TestSuite('CityHubSwitch (兩城切換 P23-C03)');

    suite.test('切換到相鄰城市後，城名與該城資料一致（洛陽 ↔ 許昌）', () => {
        const cities = loadCities();
        const luoyang = city(cities, 'luoyang');
        const xuchang = city(cities, 'xuchang');

        const toXuchang = switchCityHubCity(cities, 'luoyang', 'xuchang');
        assert.equals(true, toXuchang.ok);
        if (!toXuchang.ok) return;
        const view = buildLobbyCityHubView(hubInput(city(cities, toXuchang.cityId)));
        assert.equals('許昌', view.texts.cityName);
        assert.equals(xuchang.name, view.texts.cityName);
        assert.equals('中原　領地 2', view.texts.cityRegion);
        assert.equals('特產　耕種・造紙', view.texts.citySpecialty);
        assert.equals('兵器 ×0.95　糧食 ×0.90', view.texts.cityPrice);

        const backToLuoyang = buildLobbyCityHubView(hubInput(luoyang));
        assert.equals('洛陽', backToLuoyang.texts.cityName);
        assert.equals('特產　打鐵・琢玉', backToLuoyang.texts.citySpecialty);
        assert.equals('兵器 ×0.90　糧食 ×1.05', backToLuoyang.texts.cityPrice);
    });

    suite.test('來回切換不殘留前城文字：同一城的文字與新建一致，鍵集合固定', () => {
        const cities = loadCities();
        const luoyang = city(cities, 'luoyang');
        const xuchang = city(cities, 'xuchang');
        const freshLuoyang = buildCityHubCityTexts(luoyang, 2);
        const freshXuchang = buildCityHubCityTexts(xuchang, 2);

        // 來回三次
        let current = luoyang;
        for (let i = 0; i < 3; i++) {
            const next = switchCityHubCity(cities, current.cityId, current.cityId === 'luoyang' ? 'xuchang' : 'luoyang');
            assert.equals(true, next.ok);
            current = city(cities, next.ok ? next.cityId : current.cityId);
        }
        // 洛→許→洛→許，三次後停在許昌
        assert.equals('xuchang', current.cityId);
        const view = buildLobbyCityHubView(hubInput(current));
        assert.equals(JSON.stringify(freshXuchang), JSON.stringify(pick(view.texts, Object.keys(freshXuchang))));
        assert.equals(Object.keys(freshLuoyang).sort().join(','), Object.keys(freshXuchang).sort().join(','));
    });

    suite.test('非相鄰城市（兩跳）被拒，不因驛站放行（M2 只允許一跳）', () => {
        const r = switchCityHubCity(LINE, 'A', 'C');
        assert.equals(false, r.ok);
        if (!r.ok) assert.equals('not_adjacent', r.reason);
    });

    suite.test('敵對城不可切入（blocked）；相鄰一跳可切', () => {
        const hostile = new Set(['B']);
        const blocked = switchCityHubCity(LINE, 'A', 'B', hostile);
        assert.equals(false, blocked.ok);
        if (!blocked.ok) assert.equals('blocked', blocked.reason);
        const ok = switchCityHubCity(LINE, 'C', 'D', hostile);
        assert.equals(true, ok.ok);
    });

    suite.test('未知城與同城回傳 invalid 原因', () => {
        const unknown = switchCityHubCity(LINE, 'A', 'Z');
        assert.equals(false, unknown.ok);
        if (!unknown.ok) assert.equals('unknown_city', unknown.reason);
        const same = switchCityHubCity(LINE, 'A', 'A');
        assert.equals(false, same.ok);
        if (!same.ok) assert.equals('same_city', same.reason);
    });

    suite.test('翻譯注入：有 i18n 鍵時採用翻譯，沒有時用預設中文', () => {
        const cities = loadCities();
        const translated = buildCityHubCityTexts(city(cities, 'luoyang'), 1, (key, fallback) =>
            key === 'ui.cityHub.region.central_plains' ? 'Central Plains' : fallback);
        assert.equals('Central Plains　領地 1', translated.cityRegion);
        assert.equals('特產　打鐵・琢玉', translated.citySpecialty);
    });

    suite.test('沒給城市時顯示玩家所在州的主城', () => {
        const view = buildLobbyCityHubView(hubInput(null));
        assert.equals('襄陽', view.texts.cityName);
        assert.equals(undefined, view.texts.citySpecialty);
    });

    return suite;
}

function pick(texts: Record<string, string>, keys: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const k of keys) out[k] = texts[k];
    return out;
}

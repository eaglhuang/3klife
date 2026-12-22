import { assert, TestSuite } from './TestRunner';
import { garrisonCardStats, garrisonIndex, grainText, type CityGarrisonRow } from '../assets/scripts/ui/world/CityGarrison';
import garrisonJson from '../assets/resources/data/city-garrison-grain.provisional.json';
import geoJson from '../assets/resources/data/world-geo.v1.json';

const row = (over: Partial<CityGarrisonRow> = {}): CityGarrisonRow => ({ cityId: 'x', tier: 'small', capital: false, troops: 5000, grain: 40000, ...over });

export function createCityGarrisonSuite(): TestSuite {
    const suite = new TestSuite('CityGarrison（城池駐軍與兵糧暫定值）');

    suite.test('兵糧文字：萬為單位一位小數，兵數千分位', () => {
        assert.equals('兵糧 13.9萬｜兵 11,800', grainText(row({ troops: 11800, grain: 139300 })));
    });

    suite.test('說明卡守軍與兵糧：帶暫定字樣；沒有資料回 null', () => {
        const r = garrisonCardStats({ cityId: 'x', tier: 'famous', capital: false, troops: 11800, grain: 139300 }, '暫定');
        assert.equals('11,800（暫定）', r.garrison);
        assert.equals('13.9萬（暫定）', r.grain);
        const none = garrisonCardStats(undefined, '暫定');
        assert.equals(null, none.garrison);
        assert.equals(null, none.grain);
    });

    suite.test('沒有資料回 undefined，畫面會顯示「—」', () => {
        assert.equals(undefined, grainText(undefined));
    });

    suite.test('索引略過壞列，不丟例外', () => {
        const idx = garrisonIndex({ cities: [{ cityId: 'a', troops: 1, grain: 2 }, { cityId: 'b' }, null, { cityId: 'c', troops: 'x', grain: 1 }] });
        assert.equals(1, idx.size);
        assert.equals(true, idx.has('a'));
    });

    suite.test('暫定檔每座地理城都有一列，且標示 provisional', () => {
        const idx = garrisonIndex(garrisonJson);
        assert.equals(true, (garrisonJson as { provisional: boolean }).provisional);
        for (const c of (geoJson as { cities: { id: string }[] }).cities) {
            assert.equals(true, idx.has(c.id));
        }
    });

    suite.test('小城（非州治）數值落在 3000–8000 兵、20000–60000 糧', () => {
        const rows = (garrisonJson as { cities: CityGarrisonRow[] }).cities;
        for (const r of rows.filter((x) => x.tier === 'small' && !x.capital)) {
            assert.equals(true, r.troops >= 3000 && r.troops <= 8000);
            assert.equals(true, r.grain >= 20000 && r.grain <= 60000);
        }
    });

    suite.test('大城數值約為小城的 3 倍級距（最低兵糧不低於 60000）', () => {
        const rows = (garrisonJson as { cities: CityGarrisonRow[] }).cities;
        for (const r of rows.filter((x) => x.tier === 'famous' && !x.capital)) {
            assert.equals(true, r.troops >= 9000 && r.troops <= 24000);
            assert.equals(true, r.grain >= 60000 && r.grain <= 180000);
        }
    });

    suite.test('有譯文時整句照譯文格式：可改用完整數字，不留中文單位', () => {
        const en: Record<string, string> = {
            'world.citylist.stock': 'Grain {grain} | Troops {troops}',
            'world.map.card.garrisonValue': '{troops} ({tag})',
            'world.map.card.grainValue': '{grain} ({tag})',
        };
        const t = (key: string, zhTW: string): string => en[key] ?? zhTW;
        const r = { cityId: 'x', tier: 'famous', capital: false, troops: 11800, grain: 139300 };
        assert.equals('Grain 139,300 | Troops 11,800', grainText(r, t));
        const s = garrisonCardStats(r, 'est.', t);
        assert.equals('11,800 (est.)', s.garrison);
        assert.equals('139,300 (est.)', s.grain);
    });

    return suite;
}

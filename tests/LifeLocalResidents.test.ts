// @spec-source → 總PM 0740 第 4 點（隊長轉述）：本地居民只出「誰、幾點、在哪」，空位不足才補
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { localResidentsAt, type LocalResidentsQuery } from '../assets/scripts/core/life/LifeLocalResidents';
import { TOWN_RESIDENTS } from '../assets/scripts/core/life/LifeTownResidents';
import { WANDERER_IDS, wandererCityOf } from '../assets/scripts/core/life/LifeWanderers';

export function createLifeLocalResidentsSuite(): TestSuite {
    const suite = new TestSuite('LifeLocalResidents（本地街坊補位）');
    const base: LocalResidentsQuery = { cityId: 'luoyang', day: 3, slot: 3, vacancies: 6, seasonsElapsed: 4 };

    suite.test('同輸入同結果、人數不超過空位、不重複、id 來自名冊且該時段在場景', () => {
        const got = localResidentsAt(base);
        assert.equals(JSON.stringify(got), JSON.stringify(localResidentsAt(base)));
        assert.equals(6, got.length);
        assert.equals(6, new Set(got.map((g) => g.id)).size);
        for (const g of got) {
            const r = TOWN_RESIDENTS.find((x) => x.id === g.id)!;
            assert.equals(r.scene, g.scene);
            assert.isTrue(r.slots.indexOf(3) >= 0 && g.slot === 3);
        }
    });

    suite.test('沒有空位、時段不合法就不補', () => {
        for (const vacancies of [0, -2, 0.5, NaN]) assert.equals(0, localResidentsAt({ ...base, vacancies }).length);
        for (const slot of [0, 8]) assert.equals(0, localResidentsAt({ ...base, slot }).length);
    });

    suite.test('換日或換城會換一批', () => {
        const ids = (q: LocalResidentsQuery): string => localResidentsAt(q).map((g) => g.id).join();
        assert.isTrue([4, 5, 6].some((day) => ids({ ...base, day }) !== ids(base)));
        assert.isTrue(['xuchang', 'jianye'].some((cityId) => ids({ ...base, cityId }) !== ids(base)));
    });

    suite.test('已在街上的街坊不再重複出現', () => {
        const [first] = localResidentsAt(base);
        assert.isFalse(localResidentsAt({ ...base, away: new Set([first.id]) }).some((g) => g.id === first.id));
    });

    suite.test('只要某一條街時只回那些場景', () => {
        const got = localResidentsAt({ ...base, vacancies: 40, scenes: ['mkt_street'] });
        assert.isTrue(got.length > 0 && got.every((g) => g.scene === 'mkt_street'));
    });

    suite.test('遊歷三人沒圖不上街；有圖才排最前；在麾下或夜裡不出現', () => {
        const id = WANDERER_IDS[0], cityId = wandererCityOf(id, 4)!;
        const q = { ...base, cityId };
        assert.isFalse(localResidentsAt({ ...q, vacancies: 40 }).some((g) => g.kind === 'wanderer'));
        const hasArt = (x: string): boolean => x === id;
        assert.equals(id, localResidentsAt({ ...q, hasArt })[0].id);
        assert.isFalse(localResidentsAt({ ...q, hasArt, away: new Set([id]) }).some((g) => g.id === id));
        assert.isFalse(localResidentsAt({ ...q, hasArt, slot: 6 }).some((g) => g.id === id));
    });

    suite.test('名字與身分的翻譯鍵都有申請', () => {
        const req = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n-requests/local-residents-1228b.json'), 'utf8'));
        const keys = new Set((req.requests as { key: string }[]).map((r) => r.key));
        for (const g of localResidentsAt({ ...base, vacancies: 40 })) assert.isTrue(keys.has(g.nameKey!) && keys.has(g.roleKey!), g.id);
    });

    return suite;
}

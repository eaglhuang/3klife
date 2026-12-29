import { assert, TestSuite } from './TestRunner';
import { emptyFrontierFactionSave, readFrontierFactionSave, validateFrontierFactionData, type FrontierFactionData } from '../assets/scripts/core/world/FrontierFactionState';
import factionsJson from '../assets/resources/data/frontier-factions.provisional.json';
import provincesJson from '../assets/resources/data/hall-map/han13-provinces.json';

const provinceIds = (provincesJson as { provinces: { id: string }[] }).provinces.map((p) => p.id);

export function createFrontierFactionStateSuite(): TestSuite {
    const suite = new TestSuite('FrontierFactionState（邊疆勢力資料與存檔預留）');

    suite.test('正式資料通過檢查：13 州 id 都對得上，部族有名字與州', () => {
        assert.equals(13, provinceIds.length);
        const errs = validateFrontierFactionData(factionsJson as FrontierFactionData, provinceIds);
        assert.equals(0, errs.length);
    });

    suite.test('未知州與空州會被檢出', () => {
        const bad: FrontierFactionData = { tribes: { x: { name: '甲', provinces: ['nowhere'], homeCities: [] }, y: { name: '乙', provinces: [], homeCities: [] } } };
        assert.equals(2, validateFrontierFactionData(bad, provinceIds).length);
    });

    suite.test('存檔缺欄、非物件、壞值都當空，不丟例外', () => {
        assert.equals(0, Object.keys(readFrontierFactionSave(undefined).byTribe).length);
        assert.equals(0, Object.keys(readFrontierFactionSave({ byTribe: 'x' }).byTribe).length);
        const r = readFrontierFactionSave({ byTribe: { xiongnu: { lastEvalSeason: 3, cooldownUntilSeason: 'bad' }, qiang: 5 } });
        assert.equals(3, r.byTribe.xiongnu.lastEvalSeason ?? -1);
        assert.equals(undefined, r.byTribe.xiongnu.cooldownUntilSeason);
        assert.equals(undefined, r.byTribe.qiang);
    });

    suite.test('空存檔欄位是空物件', () => {
        assert.equals(0, Object.keys(emptyFrontierFactionSave().byTribe).length);
    });

    return suite;
}

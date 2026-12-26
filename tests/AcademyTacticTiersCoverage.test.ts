/**
 * AcademyTacticTiersCoverage 單元測試：學府結業戰法檔位表（academy-tactic-tiers.json）與戰法總庫
 * （tactic-library.json）的覆蓋率與一致性。只讀資料，不改資料。
 * 檢查：每個戰法都有歸屬（檔位或奧義）、檔位值合法、無孤兒 id、奧義不入表、small 至少一項、總庫 id 不重複。
 */
import { assert, TestSuite } from './TestRunner';
import tierJson from '../assets/resources/data/academy-tactic-tiers.json';
import libraryJson from '../assets/resources/data/master/tactic-library.json';

export function createAcademyTacticTiersCoverageSuite(): TestSuite {
    const suite = new TestSuite('AcademyTacticTiersCoverage');

    const tiers: Record<string, string> = tierJson.tiers;
    const secretTacticIds: string[] = tierJson.secretTacticIds;
    const retiredTacticIds: string[] = tierJson.retiredTacticIds;
    const libraryIds: string[] = (libraryJson.data as Array<{ id: string }>).map((entry) => entry.id);
    const tierKeys: string[] = Object.keys(tiers);
    const validTiers = ['small', 'medium', 'large'];

    suite.test('覆蓋：總庫每個戰法都在 tiers、secretTacticIds 或 retiredTacticIds 其中之一', () => {
        const missing = libraryIds.filter((id) => !(id in tiers) && !secretTacticIds.includes(id) && !retiredTacticIds.includes(id));
        assert.equals('', retiredTacticIds.filter((id) => id in tiers || !libraryIds.includes(id)).join(','), '下架的戰法不可仍在 tiers，且要存在於總庫');
        assert.equals('', missing.join(','), `未歸屬的戰法 id：${missing.join(',')}`);
    });

    suite.test('檔位值：tiers 的值只能是 small／medium／large', () => {
        const badKeys = tierKeys.filter((key) => !validTiers.includes(tiers[key]));
        assert.equals('', badKeys.join(','), `檔位值不合法的 id：${badKeys.join(',')}`);
    });

    suite.test('孤兒：tiers 的每個 key 都存在於總庫', () => {
        const orphans = tierKeys.filter((key) => !libraryIds.includes(key));
        assert.equals('', orphans.join(','), `不在總庫的孤兒 id：${orphans.join(',')}`);
    });

    suite.test('孤兒：secretTacticIds 的每個 id 都存在於總庫', () => {
        const orphans = secretTacticIds.filter((id) => !libraryIds.includes(id));
        assert.equals('', orphans.join(','), `不在總庫的奧義 id：${orphans.join(',')}`);
    });

    suite.test('奧義不入表：secretTacticIds 與 tiers 沒有交集', () => {
        const overlap = secretTacticIds.filter((id) => id in tiers);
        assert.equals('', overlap.join(','), `同時出現在奧義與檔位表的 id：${overlap.join(',')}`);
    });

    suite.test('結業免費學：tier small 至少有 1 項', () => {
        const smallCount = tierKeys.filter((key) => tiers[key] === 'small').length;
        assert.isTrue(smallCount >= 1, `small 檔位數量為 ${smallCount}，需至少 1 項`);
    });

    suite.test('總庫 id 不重複', () => {
        const seen = new Set<string>();
        const duplicates: string[] = [];
        for (const id of libraryIds) {
            if (seen.has(id)) duplicates.push(id);
            seen.add(id);
        }
        assert.equals('', duplicates.join(','), `重複的總庫 id：${duplicates.join(',')}`);
    });

    return suite;
}

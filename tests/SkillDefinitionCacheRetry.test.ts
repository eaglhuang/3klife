// 招式定義檔第一次載入失敗後要能再讀（出征編制掛載也靠它）
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { loadTacticDefinitionMap } from '../assets/scripts/ui/components/general-detail/SkillDefinitionCache';

export function createSkillDefinitionCacheRetrySuite(): TestSuite {
    const suite = new TestSuite('SkillDefinitionCacheRetry');

    suite.test('招式定義檔第一次載入失敗後可以再試（不永久記住失敗）', async () => {
        const res = services().resource as any;
        const own = Object.getOwnPropertyDescriptor(res, 'loadJson');
        let calls = 0;
        res.loadJson = async () => { if (++calls === 1) throw new Error('offline'); return { data: [{ id: 'a' }] }; };
        try {
            await loadTacticDefinitionMap().then(() => assert.isTrue(false, '第一次應失敗'), () => undefined);
            assert.equals(1, (await loadTacticDefinitionMap()).size);
        } finally {
            if (own) Object.defineProperty(res, 'loadJson', own); else delete res.loadJson;
        }
    });

    return suite;
}

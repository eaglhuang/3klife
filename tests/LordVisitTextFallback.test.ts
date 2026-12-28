import { assert, TestSuite } from './TestRunner';
import { lordTextFallback, normalizeChoices } from '../assets/scripts/ui/core/LordInteractionController';
import { loadBeautyShowData } from '../assets/scripts/core/systems/BeautyShowContest';
import lateCatalog from '../assets/resources/data/world-stage/late-world-event-catalog.json';

export function createLordVisitTextFallbackSuite(): TestSuite {
    const suite = new TestSuite('LordVisitTextFallback (諸侯來訪不顯示原始 key)');

    suite.test('美女大會內文、缺選項時的按鈕、後期天下事件：翻譯表沒收也有中文', () => {
        const keys = [loadBeautyShowData().headlineKey, normalizeChoices({})[0].labelKey];
        for (const e of (lateCatalog as { events: { headlineKey: string; playerChoices?: { labelKey: string }[] }[] }).events) {
            keys.push(e.headlineKey, ...(e.playerChoices ?? []).map((c) => c.labelKey));
        }
        for (const key of keys) assert.isTrue(lordTextFallback(key) !== key, key);
    });

    return suite;
}

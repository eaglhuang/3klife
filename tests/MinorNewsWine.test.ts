import { TestSuite, assert } from './TestRunner';
import { generateDailyNews, type PlayerLogEntry } from '../assets/scripts/core/systems/DailyNewsEngine';
import { NEWS_POOL } from '../assets/scripts/core/systems/DailyNewsPool';

export function createMinorNewsWineSuite(): TestSuite {
    const suite = new TestSuite('MinorNewsWine');
    suite.test('未成年與年齡不明的日報不出酒', () => {
        const logs: PlayerLogEntry[] = (['BATTLE_WIN', 'RESOURCE_LOW', 'GACHA_FAIL', 'IDLE_LONG'] as const).map((type) => ({ type, at: 1000 }));
        let seed = 7;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        for (const season of ['spring', 'autumn'] as const) {
            for (let i = 0; i < 600; i++) {
                const news = generateDailyNews(logs, [{ name: '甲', adult: false }, { name: '乙' }], 2000, random, i % 2 ? { pool: NEWS_POOL, season } : {});
                for (const n of news) assert.isFalse(/酒/.test(n.action + n.result), n.action + n.result);
            }
        }
    });
    return suite;
}

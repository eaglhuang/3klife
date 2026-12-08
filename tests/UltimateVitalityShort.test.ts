/**
 * UltimateVitalityShort.test.ts — 精力不足時奧義灰態與原因（PROG-2-11191）
 */
import { assert, TestSuite } from './TestRunner';
import { ultimateVitalityBlockedPct } from '../assets/scripts/ui/core/UltimateUsage';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

export function createUltimateVitalityShortSuite(): TestSuite {
    const suite = new TestSuite('UltimateVitalityShort (奧義精力不足提示 PROG-2-11191)');

    suite.test('超過一半可發動；剛好一半以下回報目前百分比（與戰場閘門同門檻）', () => {
        assert.equals(null, ultimateVitalityBlockedPct(100, 100));
        assert.equals(null, ultimateVitalityBlockedPct(51, 100));
        assert.equals(50, ultimateVitalityBlockedPct(50, 100));
        assert.equals(0, ultimateVitalityBlockedPct(0, 100));
        assert.equals(0, ultimateVitalityBlockedPct(10, 0));
    });

    suite.test('實跑值 30% 回報 30（列內原因文字用的百分比，小數無條件捨去）', () => {
        assert.equals(30, ultimateVitalityBlockedPct(30, 100));
        assert.equals(30, ultimateVitalityBlockedPct(30.9, 100));
    });

    suite.test('四語系有兩組鍵、保留佔位、不出現 AI／系統字樣', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/i18n', `${locale}.json`), 'utf8')) as Record<string, string>;
            const short = table['ui.ultimate.vitality_short'];
            const need = table['ui.ultimate.vitality_need'];
            assert.isTrue(!!short && !!need && need.includes('{0}'), locale);
            assert.isTrue(!/AI|系統|系统|システム|system/.test(short + need), locale);
        }
    });

    return suite;
}

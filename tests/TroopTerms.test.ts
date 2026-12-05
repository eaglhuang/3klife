/**
 * TroopTerms.test.ts — 兵力相關用詞一致性（名詞定義文件 shard-a 覆寫裁定）headless 測試
 *
 * 鎖住：
 * - 城市兵源（City_Troops）在任務成本、任務投射、結算、資源列都用「兵源／City troops」，不再寫成「兵力」
 * - 戰後結算的城市兵源扣減不再使用「回扣」（字面是收受好處的意思）；改用名詞文件的「戰損」
 * - 出征軍勢（Sortie_Troop_Pool）在日文也用「出陣軍勢」，與繁中一致
 * - 四語系的對應 key 都存在，且佔位符數量與繁中一致
 *
 * Unity 對照：像 Localization 表的同一個 term 只在一處定義，各語系欄位逐一核對。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { planBattleAftermath, formatAftermathLines } from '../assets/scripts/core/systems/BattleAftermath';
import { RES_TEXT } from '../assets/scripts/core/mission/MissionProjection';

const I18N_DIR = path.join(__dirname, '..', 'assets', 'resources', 'i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

const TERM_KEYS = [
    'mission.detail.ui.cost_troop', 'mission.proj.res.troops', 'ui.resource.troops',
    'mission.detail.shortage.troops', 'mission.detail.toast.cost.troops', 'sortie.summary',
    'settle.head.refund', 'settle.aft.refund',
];

function loadLocale(locale: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${locale}.json`), 'utf8')) as Record<string, string>;
}

function placeholderCount(text: string): number {
    return (text.match(/\{\d+\}/g) ?? []).length;
}

export function createTroopTermsSuite(): TestSuite {
    const suite = new TestSuite('TroopTerms (兵力用詞一致性：城市兵源／出征軍勢／戰損)');

    suite.test('相關 key 在四語系都存在且非空，佔位符數量與繁中一致', () => {
        const zhTW = loadLocale('zh-TW');
        for (const locale of LOCALES) {
            const table = loadLocale(locale);
            for (const key of TERM_KEYS) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺少 ${key}`);
                assert.equals(placeholderCount(zhTW[key]), placeholderCount(table[key]), `${locale} ${key} 佔位符數量不一致`);
            }
        }
    });

    suite.test('城市兵源相關的繁中與簡中用「兵源」，不再把城市兵源標成「兵力」', () => {
        for (const locale of ['zh-TW', 'zh-CN'] as const) {
            const table = loadLocale(locale);
            assert.equals('兵源', table['mission.detail.ui.cost_troop'], `${locale} 任務成本`);
            assert.equals('兵源', table['mission.proj.res.troops'], `${locale} 任務投射`);
            assert.equals('兵源', table['ui.resource.troops'], `${locale} 資源列`);
        }
        assert.equals('兵源', RES_TEXT.troops, '任務投射的 fallback 文字');
    });

    suite.test('結算不再出現「回扣」，戰損扣減改用「戰損」', () => {
        for (const locale of LOCALES) {
            const table = loadLocale(locale);
            assert.isTrue(!table['settle.head.refund'].includes('回扣'), `${locale} settle.head.refund 不應含回扣`);
            assert.isTrue(!table['settle.aft.refund'].includes('回扣'), `${locale} settle.aft.refund 不應含回扣`);
        }
        const zhTW = loadLocale('zh-TW');
        assert.equals('戰損', zhTW['settle.head.refund']);
        assert.equals('戰損：城市兵源 -{0}', zhTW['settle.aft.refund']);
    });

    suite.test('戰後結算文字（fallback）列出城市兵源扣減，且不含回扣', () => {
        const win = planBattleAftermath('win', { food: 0, foodCap: 10000, gold: 0, goldCap: 5000, random: () => 0 });
        win.lostTroops = 35;
        const text = formatAftermathLines(win).join('\n');
        assert.contains(text, '戰損：城市兵源 -35');
        assert.isTrue(!text.includes('回扣'), '結算文字不應含回扣');
    });

    suite.test('日文出征軍勢上限與繁中同詞（出陣軍勢），城市兵源統一為「城の兵源」', () => {
        const ja = loadLocale('ja');
        assert.contains(ja['sortie.summary'], '出陣軍勢上限');
        assert.isTrue(!ja['sortie.summary'].includes('出陣兵力上限'), 'ja 不應再寫出陣兵力上限');
        assert.equals('城の兵源', ja['ui.resource.troops']);
        assert.equals('城の兵源', ja['mission.detail.ui.cost_troop']);
    });

    return suite;
}

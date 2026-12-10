/**
 * NewbieQuickfix1207.test.ts
 *
 * 新手前 20 分鐘小修（PROG-2-10996）鎖住：
 *  1. 首年目標「招募第一位武將」的前往鈕指向轉蛋，官職 1 時可點。
 *  2. 欠薪徽章白話說明鍵四語系都有，且佔位符 {0}、{1} 一致、zh-TW 不出現「AI」「系統」。
 *  3. 試玩流程文件不再寫「zh-TW 沒有市集／欠薪字串」的過期敘述。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { lobbyActionLock } from '../assets/scripts/core/systems/OfficerFeatureUnlocks';

const ROOT = path.join(__dirname, '..');

function readText(rel: string): string {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function placeholders(text: string): string {
    return (text.match(/\{\d+\}/g) ?? []).slice().sort().join(',');
}

export function createNewbieQuickfix1207Suite(): TestSuite {
    const suite = new TestSuite('NewbieQuickfix1207 (新手前 20 分鐘小修 PROG-2-10996)');

    suite.test('首年目標②招募的前往鈕指向轉蛋，官職 1 時未上鎖', () => {
        const goals = JSON.parse(readText('assets/resources/data/master/year1-goals.json')) as { goals: Array<{ trigger: { type: string }; nextAction: string }> };
        const recruit = goals.goals.find((g) => g.trigger.type === 'recruit');
        assert.isTrue(!!recruit);
        assert.equals('gacha', recruit!.nextAction);
        assert.isFalse(lobbyActionLock(recruit!.nextAction, 1).locked);
    });

    suite.test('欠薪白話說明四語系都有，佔位符一致，zh-TW 無「AI」「系統」', () => {
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const texts = langs.map((l) => {
            const dict = JSON.parse(readText(`assets/resources/i18n/${l}.json`)) as Record<string, string>;
            return dict['ui.payroll.badge.help'];
        });
        for (const t of texts) assert.isTrue(typeof t === 'string' && t.length > 0);
        const expected = placeholders(texts[0]);
        assert.equals('{0},{1}', expected);
        for (const t of texts) assert.equals(expected, placeholders(t));
        assert.isFalse(/AI|系統/.test(texts[0]));
    });

    suite.test('試玩流程文件不再寫過期的「沒有市集／欠薪字串」', () => {
        const doc = readText('docs/web-playtest-flow.md');
        assert.isFalse(doc.includes('沒有「市集今天很安靜」'));
        assert.isFalse(doc.includes('目前沒有欠薪相關字串'));
    });

    return suite;
}

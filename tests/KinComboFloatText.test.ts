/**
 * 史實合攻「連攜！」字卡（fun-gaps 1211，PROG-2-11885）
 *
 * 觸發時助攻者頭上浮一句，沿用生死相隨的飄字機制；只是表現層，不改觸發條件與傷害。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const KEY = 'ui.battle.kin_combo.float';

function read(relative: string): string {
    return fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
}

export function createKinComboFloatTextSuite(): TestSuite {
    const suite = new TestSuite('KinComboFloatText（史實合攻連攜字卡，PROG-2-11885）');

    suite.test('四語系都有連攜字卡，且非空、不含未替換的佔位符', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict: Record<string, string> = JSON.parse(read(`assets/resources/i18n/${lang}.json`));
            const text = dict[KEY];
            assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${KEY}`);
            assert.isFalse(/\{\d+\}|\{[a-zA-Z]+\}/.test(text), `${lang} 字卡不應有佔位符`);
        }
        const zh: Record<string, string> = JSON.parse(read('assets/resources/i18n/zh-TW.json'));
        assert.equals('連攜！', zh[KEY]);
    });

    suite.test('史實合攻觸發時浮字走助攻者位置，並使用該鍵', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        const start = bridge.indexOf('private _onKinComboAttack(');
        const end = bridge.indexOf('private _onKinRescue(', start);
        assert.isTrue(start >= 0 && end > start, '找不到 _onKinComboAttack');
        const body = bridge.slice(start, end);
        assert.isTrue(body.includes(`t('${KEY}')`) || body.includes(`services().i18n.t('${KEY}')`), '合攻未使用連攜字卡鍵');
        assert.isTrue(body.includes('playBuffConsumeValue(helper.lane, helper.depth'), '連攜字卡應浮在助攻者位置');
    });

    return suite;
}

/**
 * DeployModeHint.test.ts — 出陣放置模式提示（PROG-2-10777）
 *
 * 只驗證顯示判斷與脈動相位（純函式）；四語系文字存在且不含「AI」「系統」。
 *
 * Unity 對照：EditMode 測試 DeployModeHintRules。
 */
import { deployModeHintActive, deployPulseLit } from '../assets/scripts/core/systems/DeployModeHintRules';
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const KEYS = ['battle.deploy.mode.general', 'battle.deploy.tapHint'];
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

export function createDeployModeHintSuite(): TestSuite {
    const suite = new TestSuite('DeployModeHint (出陣放置模式提示 PROG-2-10777)');

    suite.test('只有等待選格且不在推進／單挑演出時顯示', () => {
        assert.equals(true, deployModeHintActive({ waitingGeneralPlacement: true, advancingTurn: false, duelPanelActive: false }));
        assert.equals(false, deployModeHintActive({ waitingGeneralPlacement: false, advancingTurn: false, duelPanelActive: false }));
        assert.equals(false, deployModeHintActive({ waitingGeneralPlacement: true, advancingTurn: true, duelPanelActive: false }));
        assert.equals(false, deployModeHintActive({ waitingGeneralPlacement: true, advancingTurn: false, duelPanelActive: true }));
    });

    suite.test('脈動相位亮暗交替', () => {
        assert.equals(true, deployPulseLit(0));
        assert.equals(false, deployPulseLit(1));
        assert.equals(true, deployPulseLit(2));
        assert.equals(false, deployPulseLit(3));
    });

    suite.test('四語系都有提示文字，且不含「AI」「系統」', () => {
        const root = path.resolve(__dirname, '..');
        for (const lang of LANGS) {
            const dict = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/i18n', `${lang}.json`), 'utf-8')) as Record<string, string>;
            for (const key of KEYS) {
                const text = dict[key];
                assert.equals(true, typeof text === 'string' && text.length > 0, `${lang} 缺少 ${key}`);
                assert.equals(false, /AI|系統/.test(text), `${lang} ${key} 不得出現 AI／系統`);
            }
        }
    });

    return suite;
}

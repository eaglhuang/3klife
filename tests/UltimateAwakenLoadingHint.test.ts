/**
 * UltimateAwakenLoadingHint.test.ts — 點亮奧義時武將資料未載入（cfg 空）的玩家提示（r48）headless 測試
 *
 * 鎖住：cfg 空時要呼叫 announce 跳一行「資料還沒載入」（新鍵，未進 zh-TW.json 前用 zh-TW 預設）；
 * 語系表命中新鍵時用語系值；GeneralDetailSkillsChild 的 cfg 空分支不再直接 return 而不提示。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { announceUltimateAwakenNotLoaded, ULTIMATE_AWAKEN_LOADING_KEY } from '../assets/scripts/ui/core/UltimateAwakenHint';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
/** 語系表沒有命中時 lookup 回傳 key 本身 */
const identityLookup = (key: string): string => key;

export function createUltimateAwakenLoadingHintSuite(): TestSuite {
    const suite = new TestSuite('UltimateAwakenLoadingHint (武將資料未載入提示 r48)');

    suite.test('cfg 空：呼叫 announce 一次，文字為 zh-TW 預設「武將資料還沒載入好，稍後再試」', () => {
        const lines: string[] = [];
        const shown = announceUltimateAwakenNotLoaded(identityLookup, (l) => lines.push(l));
        assert.isTrue(shown);
        assert.equals(1, lines.length);
        assert.equals('武將資料還沒載入好，稍後再試', lines[0]);
    });

    suite.test('語系表命中新鍵時用語系值（不用預設）', () => {
        const lines: string[] = [];
        const lookup = (key: string): string => (key === ULTIMATE_AWAKEN_LOADING_KEY ? '語系測試句' : key);
        announceUltimateAwakenNotLoaded(lookup, (l) => lines.push(l));
        assert.equals('語系測試句', lines[0]);
    });

    suite.test('查的是新鍵 ui.general.ultimate.awaken_loading_r48', () => {
        assert.equals('ui.general.ultimate.awaken_loading_r48', ULTIMATE_AWAKEN_LOADING_KEY);
    });

    suite.test('GeneralDetailSkillsChild：cfg 空分支接到提示函式，不再裸 return', () => {
        const src = read('assets/scripts/ui/components/general-detail/GeneralDetailSkillsChild.ts');
        assert.isTrue(src.includes('announceUltimateAwakenNotLoaded('));
        assert.isFalse(/if \(!cfg\) return;/.test(src));
    });

    return suite;
}

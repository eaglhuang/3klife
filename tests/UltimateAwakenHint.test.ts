/**
 * UltimateAwakenHint.test.ts — 點亮奧義失敗時的玩家提示（PROG-2-0720 後續，r45 fix5）headless 測試
 *
 * 鎖住：血脈／等級類原因（上限、名聲、事蹟、史詩）要跳一行提示；已全部點亮也給一行；
 * 武將不存在等非玩家操作結果不跳；提示用的語系 key 都在 zh-TW.json；
 * GeneralDetailSkillsChild 的點亮失敗分支確實接到提示函式。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { announceUltimateAwakenFailure } from '../assets/scripts/ui/core/UltimateAwakenHint';
import { NEXT_STEP_KEYS } from '../assets/scripts/ui/core/UltimateStageSummary';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
/** 語系表沒有命中時 lookup 回傳 key 本身，UltimateTexts 會改用 zh-TW 預設 */
const identityLookup = (key: string): string => key;

export function createUltimateAwakenHintSuite(): TestSuite {
    const suite = new TestSuite('UltimateAwakenHint (點亮奧義失敗提示 r45)');

    suite.test('血脈與等級類原因：跳一行提示，文字為「條件未達成，原因」', () => {
        const expected: Record<string, string> = {
            CAP_LOCKED: '條件未達成，需先升星提高上限',
            FAME_SHORT: '條件未達成，名聲不足',
            INCIDENT_SHORT: '條件未達成，事蹟不足',
            EPIC_REQUIRED: '條件未達成，需要一次史詩事蹟',
        };
        for (const [reason, line] of Object.entries(expected)) {
            const lines: string[] = [];
            const shown = announceUltimateAwakenFailure(reason as never, identityLookup, (l) => lines.push(l));
            assert.isTrue(shown, reason);
            assert.equals(1, lines.length, reason);
            assert.equals(line, lines[0], reason);
        }
    });

    suite.test('已全部點亮：跳一行「已全部點亮」', () => {
        const lines: string[] = [];
        const shown = announceUltimateAwakenFailure('ALREADY_MAX', identityLookup, (l) => lines.push(l));
        assert.isTrue(shown);
        assert.equals('已全部點亮', lines[0]);
    });

    suite.test('武將不存在：不跳提示（只寫 log），回傳 false', () => {
        const lines: string[] = [];
        const shown = announceUltimateAwakenFailure('GENERAL_NOT_FOUND', identityLookup, (l) => lines.push(l));
        assert.isFalse(shown);
        assert.equals(0, lines.length);
    });

    suite.test('提示用的語系 key 都已在 zh-TW.json（沒有新增鍵）', () => {
        const zh = JSON.parse(read('assets/resources/i18n/zh-TW.json')) as Record<string, string>;
        const keys = [
            'ui.general.ultimate.summary',
            'ui.general.ultimate.awaken_blocked',
            ...Object.values(NEXT_STEP_KEYS),
        ];
        for (const key of keys) assert.isTrue(typeof zh[key] === 'string' && zh[key].length > 0, key);
    });

    suite.test('GeneralDetailSkillsChild 點亮失敗分支接到提示函式（不只寫 log）', () => {
        const src = read('assets/scripts/ui/components/general-detail/GeneralDetailSkillsChild.ts');
        assert.isTrue(src.includes("from '../../core/UltimateAwakenHint'"));
        assert.isTrue(src.includes('announceUltimateAwakenFailure(result.reason'));
    });

    return suite;
}

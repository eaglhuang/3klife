// @spec-source → PROG-2-12786 第 4 項：閒置提案與趣味台詞年齡不明一律算未成年，門檻引用 ADULT_ONLY_AGE
import { TestSuite, assert } from './TestRunner';
import { ADULT_ONLY_AGE } from '../assets/scripts/shared/rules/AgeGate';
import { FUN_ADULT_AGE, canStageSpeak } from '../assets/scripts/core/fun/FunStageLines';

export function createIdleFunAgeUnknownSuite(): TestSuite {
    const suite = new TestSuite('IdleFunAgeUnknown (閒置提案與趣味台詞年齡)');
    suite.test('趣味台詞：年齡不明不搭話；17 不搭話；18 可搭話；門檻同 ADULT_ONLY_AGE', () => {
        assert.equals(ADULT_ONLY_AGE, FUN_ADULT_AGE);
        assert.isFalse(canStageSpeak({ id: 'a' }));
        assert.isFalse(canStageSpeak({ id: 'a', age: 17 }));
        assert.isTrue(canStageSpeak({ id: 'a', age: 18 }));
    });
    return suite;
}

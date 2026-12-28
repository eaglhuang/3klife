/**
 * OpeningLetterReply.test.ts — 讀信頁「回一句」選項與回應行 headless 測試（PROG-2-12793）
 *
 * 鎖住：每個選項都有非空回應；未知 id 與 undefined 回 null；兩個選項 id 不同；
 * 兩個回應不同；占位文字不含「你救了我」。
 *
 * Unity 對照：像一個 Dictionary<string,string>，TryGetValue 失敗就回 null。
 */
import { assert, TestSuite } from './TestRunner';
import {
    LETTER_REPLY_OPTIONS,
    LETTER_REPLY_RESPONSE,
    letterReplyResponseOf,
} from '../assets/scripts/core/systems/OpeningLetter';

export function createOpeningLetterReplySuite(): TestSuite {
    const suite = new TestSuite('OpeningLetterReply (讀信回一句選項 / PROG-2-12793)');

    suite.test('每個回覆選項 id 都對應到非空的回應行', () => {
        for (const option of LETTER_REPLY_OPTIONS) {
            const line = letterReplyResponseOf(option.id);
            assert.isTrue(typeof line === 'string' && line.length > 0, `option ${option.id} 沒有回應`);
        }
    });

    suite.test('未知 id 與 undefined 都回 null', () => {
        assert.equals<string | null>(null, letterReplyResponseOf('no_such_option'));
        assert.equals<string | null>(null, letterReplyResponseOf(undefined));
    });

    suite.test('兩個選項的 id 不同', () => {
        assert.equals(2, LETTER_REPLY_OPTIONS.length);
        assert.notEquals(LETTER_REPLY_OPTIONS[0].id, LETTER_REPLY_OPTIONS[1].id);
    });

    suite.test('兩個選項各自的回應不同', () => {
        const first = letterReplyResponseOf(LETTER_REPLY_OPTIONS[0].id);
        const second = letterReplyResponseOf(LETTER_REPLY_OPTIONS[1].id);
        assert.notEquals(first, second);
    });

    suite.test('占位文字不含「你救了我」', () => {
        const texts = [
            ...LETTER_REPLY_OPTIONS.map((option) => option.label),
            ...Object.values(LETTER_REPLY_RESPONSE),
        ];
        for (const text of texts) {
            assert.notContains(text, '你救了我');
        }
    });

    return suite;
}

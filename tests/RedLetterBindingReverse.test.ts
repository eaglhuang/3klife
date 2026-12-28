/**
 * RedLetterBindingReverse — 反向測試：上一封沒選的回法，其反應句不會出現在本封信裡
 *
 * 黃月英第 2 封的三個回法各有反應句；第 3 封主線開頭由 {prevReplyLine} 接上「上一封實選的回法」。
 * 只有實選 b（一次改完）時，「我照你說的咬牙改到半夜……」才會出現；選 a、c 時絕不能出現。
 * 另有正向對照：選 b 時必須出現，避免測試因為整段沒接上而假通過。
 *
 * 單檔執行：npx ts-node --transpile-only --project tsconfig.test.json tests/RedLetterBindingReverse.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import {
    composeRedLetter,
    makeRedLetterRng,
    type RedLetterComposeResult,
    type RedLetterContent,
    type RedLetterSituation,
} from '../assets/scripts/core/systems/RedLetterComposer';
import type { RedLetterEntry } from '../assets/scripts/core/systems/RedLetterLogic';

const build = require('../tools_node/red-letter-web/build.js') as {
    readContent: () => unknown;
};

/** 黃月英第 2 封「趁手感還在，一次改完」（choice b）的反應句 */
const REPLY_B = '我照你說的咬牙改到半夜，燈是成了，就是今早起來眼皮直跳。';

function situationFor(seq: number): RedLetterSituation {
    return {
        personId: 'huang_yueying',
        seq,
        season: 'autumn',
        friendship: 50,
        trust: 40,
        mood: 'normal',
        events: [],
        playerAge: 25,
        personAge: 25,
    };
}

function composeAfterChoice(content: RedLetterContent, choice: number, seed: number): RedLetterComposeResult {
    const history: RedLetterEntry[] = [{ seq: 1 }, { seq: 2, choice }];
    return composeRedLetter({
        content,
        situation: situationFor(3),
        history,
        recent: [],
        rng: makeRedLetterRng(seed),
    });
}

export function createRedLetterBindingReverseSuite(): TestSuite {
    const suite = new TestSuite('RedLetterBindingReverse');
    const content = build.readContent() as unknown as RedLetterContent;

    suite.test('上一封沒選 b（選 a 或 c）：「我照你說的咬牙改到半夜」不出現在第 3 封', () => {
        for (const choice of [0, 2]) {
            for (let seed = 1; seed <= 30; seed++) {
                const res = composeAfterChoice(content, choice, seed * 97);
                assert.isFalse(
                    res.text.indexOf(REPLY_B) >= 0,
                    `choice=${choice} seed=${seed} 未選 b 卻出現 b 的反應句：${res.text.slice(0, 80)}`,
                );
            }
        }
    });

    suite.test('正向對照：上一封實選 b 時，「我照你說的咬牙改到半夜」會出現在第 3 封', () => {
        let hits = 0;
        for (let seed = 1; seed <= 30; seed++) {
            const res = composeAfterChoice(content, 1, seed * 97);
            if (res.text.indexOf(REPLY_B) >= 0) hits++;
        }
        assert.isTrue(hits > 0, '選 b 時應至少有一次接上 b 的反應句');
    });

    suite.test('上一封沒有選項（或沒回答）→ 「我照你說的咬牙改到半夜」不可用：第 3 封不出現 b 的反應句', () => {
        // 上一封沒有選項：遊戲端不會寫入 choice（answerRedLetter 必須有選項），等同沒回答
        for (const hist of [[{ seq: 1 }, { seq: 2 }], [{ seq: 1 }, { seq: 2, choice: undefined }]] as RedLetterEntry[][]) {
            for (let seed = 1; seed <= 30; seed++) {
                const res = composeRedLetter({
                    content,
                    situation: situationFor(3),
                    history: hist,
                    recent: [],
                    rng: makeRedLetterRng(seed * 97),
                });
                assert.isFalse(
                    res.text.indexOf(REPLY_B) >= 0,
                    `無選項（無 choice）卻出現 b 的反應句 seed=${seed}：${res.text.slice(0, 80)}`,
                );
            }
        }
    });

    return suite;
}

if (require.main === module) {
    createRedLetterBindingReverseSuite()
        .run()
        .then((results) => {
            const failed = results.filter((r) => !r.passed);
            for (const f of failed) process.stdout.write(`FAIL ${f.caseName}: ${f.error ?? ''}\n`);
            process.stdout.write(`RedLetterBindingReverse: ${results.length - failed.length}/${results.length} passed\n`);
            process.exit(failed.length === 0 ? 0 : 1);
        });
}

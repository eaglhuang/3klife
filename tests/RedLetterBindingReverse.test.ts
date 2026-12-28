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
import {
    checkRecentBinding,
    recentVariantsOf,
    type RedLetterComposedLine,
    type RedLetterInteractionRef,
} from '../assets/scripts/core/systems/RedLetterComposer';
import { computeAttitude } from '../assets/scripts/core/systems/RedLetterAttitude';
import type { RedLetterEntry, RedLetterInteraction, RedLetterInteractionKind } from '../assets/scripts/core/systems/RedLetterLogic';

// ───── 最近互動句綁定（總PM 裁定 2）：四句必須綁互動紀錄；紀錄存在、種類相符、日期與「前些日子／之前」相符 ─────
const TODAY = 100;
const RECENT_LINES: Record<RedLetterInteractionKind, string> = {
    gift: '前些日子收到你的東西，我收著呢。',
    battle: '上回跟你一起出戰，路上的事我還記得。',
    work: '上回那件差事，多虧有你一起。',
    festival: '上回過節有你在，熱鬧多了。',
};

/** 友好態度的信（composed 模式，才會接「最近互動」句） */
function composeRecent(
    kind: RedLetterInteractionKind,
    ago: number,
    withBinding: boolean,
    ints: RedLetterInteraction[],
): RedLetterComposeResult {
    const day = TODAY - ago;
    return composeRedLetter({
        content: build.readContent() as unknown as RedLetterContent,
        situation: { ...situationFor(8), personId: 'sun_shangxiang', events: [] },
        history: [],
        recent: [],
        rng: makeRedLetterRng(11),
        mode: 'composed',
        attitude: computeAttitude({ friendship: 100, trust: 50, mood: 'normal', lastInteractionDay: day, today: TODAY }),
        lastInteraction: withBinding ? { kind, ago, id: 'r1', day } : { kind, ago },
        hasRecentInteraction: true,
    });
}

function recentLineOf(res: RedLetterComposeResult): RedLetterComposedLine | undefined {
    return res.lines.find((l) => l.slot === 'recent');
}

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
        attitude: computeAttitude({ friendship: 100, trust: 50, mood: 'normal', lastInteractionDay: null, today: TODAY }),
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

    // 正向：四種互動各綁正確紀錄 → 句子輸出、綁定通過
    for (const kind of ['gift', 'battle', 'work', 'festival'] as const) {
        suite.test(`最近互動綁定正確（${kind}，30 天內）：輸出句池內的句子並通過稽核`, () => {
            const ints: RedLetterInteraction[] = [{ personId: 'sun_shangxiang', kind, day: 95, id: 'r1' }];
            const res = composeRecent(kind, 5, true, ints);
            const line = recentLineOf(res);
            assert.isTrue(!!line, `${kind} 應輸出最近互動句`);
            // 句池：該人物 × 本封態度 × 該種類的任一句（句池來自 red-letter-segments.json 的 recentLines）
            const pool = recentVariantsOf(content, 'sun_shangxiang', res.attitude!, kind).map((v) => v.text);
            assert.isTrue(pool.length > 0, `${kind} 態度 ${res.attitude} 應有句池`);
            assert.isTrue(!!line && pool.indexOf(line.text) >= 0, `${kind} 句子應出自該態度句池：${line?.text}`);
            assert.equals(JSON.stringify({ id: 'r1', kind, day: 95 }), JSON.stringify(line?.interactionRef), `${kind} 綁定欄位`);
            assert.equals(null, checkRecentBinding(line!, ints, TODAY, pool), `${kind} 綁定應通過`);
        });
    }

    suite.test('最近互動：沒有綁定（無 id／day）就不輸出該句', () => {
        const res = composeRecent('gift', 5, false, []);
        assert.isFalse(!!recentLineOf(res), '沒有綁定不得輸出最近互動句');
    });

    suite.test('最近互動反向：紀錄種類不符（句子送禮、紀錄出戰）→ 稽核失敗', () => {
        const line = recentLineOf(composeRecent('gift', 5, true, [{ personId: 'sun_shangxiang', kind: 'gift', day: 95, id: 'r1' }]));
        const ints: RedLetterInteraction[] = [{ personId: 'sun_shangxiang', kind: 'battle', day: 95, id: 'r1' }];
        const why = checkRecentBinding(line!, ints, TODAY);
        assert.isTrue(!!why && why.indexOf('種類不符') >= 0, `應判種類不符，實際：${why}`);
    });

    suite.test('最近互動反向：紀錄不存在（綁定的 id 查無）→ 稽核失敗；無 interactionRef 也失敗', () => {
        const line = recentLineOf(composeRecent('gift', 5, true, [{ personId: 'sun_shangxiang', kind: 'gift', day: 95, id: 'r1' }]));
        const why = checkRecentBinding(line!, [], TODAY);
        assert.isTrue(!!why && why.indexOf('紀錄不存在') >= 0, `應判紀錄不存在，實際：${why}`);
        const noRef = checkRecentBinding({ slot: 'recent', text: RECENT_LINES.gift, interactionRef: null }, [], TODAY);
        assert.isTrue(!!noRef, '沒有 interactionRef 應失敗');
    });

    suite.test('最近互動反向：超過 30 天卻說「前些日子」→ 稽核失敗（改說「之前」才過）', () => {
        const ref: RedLetterInteractionRef = { id: 'r1', kind: 'gift', day: 60 };
        const ints: RedLetterInteraction[] = [{ personId: 'sun_shangxiang', kind: 'gift', day: 60, id: 'r1' }];
        const bad = checkRecentBinding({ slot: 'recent', text: RECENT_LINES.gift, interactionRef: ref }, ints, TODAY);
        assert.isTrue(!!bad && bad.indexOf('前些日子') >= 0, `40 天說前些日子應失敗，實際：${bad}`);
        const good = checkRecentBinding({ slot: 'recent', text: '之前收到你的東西，我收著呢。', interactionRef: ref }, ints, TODAY);
        assert.equals(null, good, '40 天改說之前應通過');
        const far = recentLineOf(composeRecent('gift', 40, true, ints));
        assert.isFalse(!!far && far.text.indexOf('前些日子') >= 0, '組信不會對 40 天說前些日子');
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
                    attitude: computeAttitude({ friendship: 100, trust: 50, mood: 'normal', lastInteractionDay: null, today: TODAY }),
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

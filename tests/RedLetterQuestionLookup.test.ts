/**
 * RedLetterQuestionLookup — 拼信回應句讀取端測試（choiceTextFor 的 questionSegId 查表）
 * 涵蓋：查得到（有 questionSegId 或由 main.<pid>.<seq> 推出，且題目存在）、查不到（格式錯／題目對不上）、
 * 題目選項順序改過（依回法 id 對，不依順序）。
 * 只讀取端：測試用假紀錄，不寫入存檔、不加存檔欄位。
 * 單檔執行：npx ts-node --transpile-only --project tsconfig.test.json tests/RedLetterQuestionLookup.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import {
    choiceTextFor,
    parseMainQuestionSegId,
    type RedLetterContent,
} from '../assets/scripts/core/systems/RedLetterComposer';
import type { RedLetterEntry } from '../assets/scripts/core/systems/RedLetterLogic';

const build = require('../tools_node/red-letter-web/build.js') as { readContent: () => unknown };
const CONTENT = build.readContent() as unknown as RedLetterContent;
const PID = 'huang_yueying';

type Letter = RedLetterContent['sample']['characters'][number]['letters'][number];

/** 找一封至少有兩個選項的主線題目（測試需要能區分選項） */
function questionLetter(content: RedLetterContent): Letter {
    const ch = content.sample.characters.find((c) => c.characterId === PID);
    const letter = ch?.letters.find((l) => l.choices.length >= 2);
    assert.isTrue(!!letter, '測試前提：黃月英需有兩個選項以上的主線題目');
    return letter as Letter;
}

/** 假紀錄：上一封 seq＝題目所在封（letter.letterNo），選第 0 項（id a） */
function entryWith(letter: Letter, extra: Record<string, unknown> = {}): RedLetterEntry {
    return { seq: letter.letterNo, choice: 0, ...extra } as RedLetterEntry;
}

function cloneContent(): RedLetterContent {
    return JSON.parse(JSON.stringify(CONTENT)) as RedLetterContent;
}

export function createRedLetterQuestionLookupSuite(): TestSuite {
    const suite = new TestSuite('RedLetterQuestionLookup');

    suite.test('查得到：questionSegId 指向該題，依選項 id 取實選原文', () => {
        const letter = questionLetter(CONTENT);
        const expected = letter.choices.find((c) => c.id === 'a');
        assert.isTrue(!!expected, '測試前提：題目需有 id a 的選項');
        const prev = entryWith(letter, { questionSegId: `main.${PID}.${letter.letterNo}` });
        const got = choiceTextFor(CONTENT, PID, prev);
        assert.equals(expected?.choiceZh ?? null, got, '應回傳 id a 的選項原文');
    });

    suite.test('查得到（不靠存檔欄位）：無 questionSegId 時由 main.<pid>.<seq> 直接推出編號再查', () => {
        const letter = questionLetter(CONTENT);
        const expected = letter.choices.find((c) => c.id === 'a');
        const prev = entryWith(letter);
        assert.equals(expected?.choiceZh ?? null, choiceTextFor(CONTENT, PID, prev), '無 questionSegId 應由 seq 推出編號並回 id a 原文');
    });

    suite.test('查不到：無 questionSegId 且推出的題目不存在（seq 無對應封）即不放（不退回舊查表）', () => {
        const letter = questionLetter(CONTENT);
        const noSuchLetter = entryWith(letter, { seq: letter.letterNo + 99 });
        assert.equals(null, choiceTextFor(CONTENT, PID, noSuchLetter), '推出的題目不存在應回 null');
    });

    suite.test('查不到：題目段編號對不上（seq、人物、格式、不存在的題目）一律回 null', () => {
        const letter = questionLetter(CONTENT);
        const wrongSeq = entryWith(letter, { questionSegId: `main.${PID}.${letter.letterNo + 99}` });
        const wrongPerson = entryWith(letter, { questionSegId: `main.ssx.${letter.letterNo}` });
        const badFormat = entryWith(letter, { questionSegId: 'reply.main.x' });
        const emptyId = entryWith(letter, { questionSegId: '' });
        assert.equals(null, choiceTextFor(CONTENT, PID, wrongSeq), '題目 seq 不符應回 null');
        assert.equals(null, choiceTextFor(CONTENT, PID, wrongPerson), '人物不符應回 null');
        assert.equals(null, choiceTextFor(CONTENT, PID, badFormat), '格式不符應回 null');
        assert.equals(null, choiceTextFor(CONTENT, PID, emptyId), '空字串應回 null');
        assert.equals(null, parseMainQuestionSegId('main.huang_yueying.x'), '非數字 seq 解析失敗');
    });

    suite.test('題目選項順序改過：仍依回法 id 取原文（不依陣列位置）', () => {
        const letter = questionLetter(CONTENT);
        const idA = letter.choices.find((c) => c.id === 'a');
        assert.isTrue(!!idA, '測試前提：題目需有 id a 的選項');
        const reordered = cloneContent();
        const target = reordered.sample.characters
            .find((c) => c.characterId === PID)
            ?.letters.find((l) => l.letterNo === letter.letterNo);
        assert.isTrue(!!target, '測試前提：複製內容需找得到同一題');
        (target as Letter).choices = [...(target as Letter).choices].reverse();
        // 反轉後位置 0 已不是 id a；若還用位置查就會拿錯句
        assert.notEquals(idA?.choiceZh, (target as Letter).choices[0].choiceZh, '反轉後位置 0 應不同句（前提成立）');
        const prev = entryWith(letter, { questionSegId: `main.${PID}.${letter.letterNo}` });
        assert.equals(idA?.choiceZh ?? null, choiceTextFor(reordered, PID, prev), '順序改過仍應回 id a 的原文');
    });

    return suite;
}

if (require.main === module) {
    createRedLetterQuestionLookupSuite()
        .run()
        .then((results) => {
            const failed = results.filter((r) => !r.passed);
            for (const f of failed) process.stdout.write(`FAIL ${f.caseName}: ${f.error ?? ''}\n`);
            process.stdout.write(`RedLetterQuestionLookup: ${results.length - failed.length}/${results.length} passed\n`);
            process.exit(failed.length === 0 ? 0 : 1);
        });
}

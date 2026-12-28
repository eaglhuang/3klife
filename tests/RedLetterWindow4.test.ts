/**
 * RedLetterWindow4 — 紅顏書信「最近 4 封」與同種類互動去重測試
 * 涵蓋：
 *   - 同一人、同種類、同日期的互動只算一次（eventsFromInteractions 去重）
 *   - 往事每件最多提 1 封（歷來信已提過，這封不再提；對照組：無歷史時會提）
 * 註：話題避重（近 4 封，TOPIC_WINDOW）為 composer 內部函式，未匯出；此處以往事上限間接驗證。
 * 單檔執行：npx ts-node --transpile-only --project tsconfig.test.json tests/RedLetterWindow4.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import {
    composeRedLetter,
    makeRedLetterRng,
    type RedLetterComposeInput,
    type RedLetterContent,
    type RedLetterEventKind,
    type RedLetterSituation,
} from '../assets/scripts/core/systems/RedLetterComposer';
import { eventsFromInteractions } from '../assets/scripts/core/systems/RedLetterGameBridge';
import type { RedLetterEntry, RedLetterInteraction } from '../assets/scripts/core/systems/RedLetterLogic';

const build = require('../tools_node/red-letter-web/build.js') as { readContent: () => unknown };
const CONTENT = build.readContent() as unknown as RedLetterContent;

const PID = 'huang_yueying';

function situationOf(seq: number, events: RedLetterEventKind[]): RedLetterSituation {
    return {
        personId: PID,
        seq,
        season: 'summer',
        friendship: 80,
        trust: 50,
        mood: 'normal',
        events,
        playerAge: 25,
        personAge: 25,
    } as RedLetterSituation;
}

function entryAt(seq: number, used: RedLetterEventKind[]): RedLetterEntry {
    return { seq, usedEvents: used } as unknown as RedLetterEntry;
}

/** 以指定種子寫一封複合信，回傳這封實際提到的往事 */
function usedOf(seed: number, history: RedLetterEntry[], seq: number): RedLetterEventKind[] {
    const input: RedLetterComposeInput = {
        content: CONTENT,
        situation: situationOf(seq, ['work']),
        history,
        recent: [],
        rng: makeRedLetterRng(seed),
        mode: 'composed',
    };
    return (composeRedLetter(input) as { usedEvents: RedLetterEventKind[] }).usedEvents;
}

export function createRedLetterWindow4Suite(): TestSuite {
    const suite = new TestSuite('RedLetterWindow4');

    suite.test('同一人、同種類、同日期的互動只算一次', () => {
        const its: RedLetterInteraction[] = [
            { personId: PID, kind: 'work', day: 5, id: 'a' },
            { personId: PID, kind: 'work', day: 5, id: 'b' },
            { personId: PID, kind: 'gift', day: 5, id: 'c' },
        ] as RedLetterInteraction[];
        const out = eventsFromInteractions(PID, its);
        assert.equals('work,gift', out.join(','), '同種同日只留一筆');
    });

    suite.test('同種類不同日期也只列一次；他人的互動不算', () => {
        const its: RedLetterInteraction[] = [
            { personId: PID, kind: 'battle', day: 3, id: 'a' },
            { personId: PID, kind: 'battle', day: 40, id: 'b' },
            { personId: 'other', kind: 'quarrel', day: 40, id: 'c' },
        ] as RedLetterInteraction[];
        assert.equals('battle', eventsFromInteractions(PID, its).join(','), '去重後只剩 battle');
    });

    suite.test('往事每件最多提 1 封：歷來已提過的往事，這封不再提（對照：無歷史時會提）', () => {
        let withoutHistory = 0;
        let withHistory = 0;
        for (let seed = 1; seed <= 30; seed++) {
            if (usedOf(seed, [], 10).indexOf('work') >= 0) withoutHistory++;
            if (usedOf(seed, [entryAt(9, ['work'])], 10).indexOf('work') >= 0) withHistory++;
        }
        assert.isTrue(withoutHistory > 0, '對照組：無歷史時至少有一封提到 work');
        assert.equals(0, withHistory, '已提過一次的往事，之後不再提');
    });

    return suite;
}

if (require.main === module) {
    createRedLetterWindow4Suite()
        .run()
        .then((results) => {
            const failed = results.filter((r) => !r.passed);
            for (const f of failed) process.stdout.write(`FAIL ${f.caseName}: ${f.error ?? ''}\n`);
            process.stdout.write(`RedLetterWindow4: ${results.length - failed.length}/${results.length} passed\n`);
            process.exit(failed.length === 0 ? 0 : 1);
        });
}

import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { mentorReactionEnabled, mentorReactionLineOf } from '../assets/scripts/ui/core/AcademyMentorReaction';
import { listInstructorReactionLines } from '../assets/scripts/core/systems/MentorReactionLines';
import { setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const snap = (extra: Record<string, unknown> = {}): AcademyStateSnapshot => ({ childId: 'kid', currentTurn: 3, ...extra }) as unknown as AcademyStateSnapshot;
const gamble = (outcome: string, eventId = 'e1') => ({ gambleLastResult: { eventId, choice: 'gamble', outcome, resultKey: 'k' } });

export function createAcademyMentorReactionSuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorReaction 課後導師一句');

    suite.test('頓悟、大成功、失敗各用自己的台詞庫', () => {
        const fx = { lastTrainFx: { turn: 3, breakthrough: { extraGain: 2, lineIndex: 1 } } };
        assert.equals(listInstructorReactionLines('inspiration')[1], mentorReactionLineOf(snap(), snap(fx), 'zh-TW'));
        setActualAgeSource(() => 20);
        try {
            assert.isTrue(listInstructorReactionLines('gambleBigSuccess').indexOf(mentorReactionLineOf(snap(), snap(gamble('bigSuccess')), 'zh-TW')!) >= 0);
            assert.isTrue(listInstructorReactionLines('gambleFail').indexOf(mentorReactionLineOf(snap(), snap(gamble('failure')), 'zh-TW')!) >= 0);
        } finally { setActualAgeSource(null); }
    });

    suite.test('未滿 18 歲或年齡不明的學生聽不到下注語氣的台詞', () => {
        for (const age of [15, 17, undefined]) {
            setActualAgeSource(() => age);
            try {
                for (const outcome of ['bigSuccess', 'failure']) assert.equals(null, mentorReactionLineOf(snap(), snap(gamble(outcome)), 'zh-TW'));
            } finally { setActualAgeSource(null); }
        }
    });

    suite.test('普通課、安全選項、已報過的結果都不說', () => {
        assert.equals(null, mentorReactionLineOf(snap(), snap(), 'zh-TW'));
        assert.equals(null, mentorReactionLineOf(snap(), snap(gamble('safe')), 'zh-TW'));
        assert.equals(null, mentorReactionLineOf(snap(gamble('failure')), snap(gamble('failure')), 'zh-TW'));
    });

    suite.test('開關預設關；控制器只在開時跳提示', () => {
        assert.equals(false, mentorReactionEnabled(true, ''));
        assert.equals(true, mentorReactionEnabled(true, '?mentorReaction=1'));
        assert.equals(false, mentorReactionEnabled(false, '?mentorReaction=1'));
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'core', 'AcademyFlowController.ts'), 'utf8');
        assert.isTrue(/if \(this\._deps\.mentorReaction\) \{[\s\S]{0,200}mentorReactionLineOf/.test(src));
    });

    return suite;
}

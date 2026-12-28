/**
 * AcademyMentorVacancy.test.ts — 學府先生空位推算（computeMentorVacancies）headless 測試
 *
 * Unity 對照：EditMode 測試，逐條驗空位判斷（名冊有無、教官卡排除、資料缺漏容錯、被俘／出征仍在名冊）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_SUPPORT_MENTOR_UID_PREFIX,
    computeMentorVacancies,
    type AcademyMentorSeatLike,
} from '../assets/scripts/core/systems/nurture/AcademyMentorVacancy';

/** 模擬武將名冊：在名冊內者回 true（被俘、出征、借調者仍在名冊，見 GameSession 說明） */
function rosterOf(ids: readonly string[]): (id: string) => boolean {
    const set = new Set(ids);
    return (id: string) => set.has(id);
}

export function createAcademyMentorVacancySuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorVacancy');

    suite.test('武將先生在名冊內 → 不是空位', () => {
        const mentors: AcademyMentorSeatLike[] = [{ generalId: 'GEN_A', name: '甲' }];
        assert.equals(0, computeMentorVacancies(mentors, rosterOf(['GEN_A'])).length);
    });

    suite.test('武將先生不在名冊 → 該座位為空位', () => {
        const mentors: AcademyMentorSeatLike[] = [{ generalId: 'GEN_A', name: '甲' }];
        const v = computeMentorVacancies(mentors, rosterOf([]));
        assert.equals(1, v.length);
        assert.equals(0, v[0]);
    });

    suite.test('教官卡（uid 前綴 mentor-supcard-）不在名冊 → 不是空位', () => {
        const mentors: AcademyMentorSeatLike[] = [
            { generalId: 'GEN_CARD', uid: `${ACADEMY_SUPPORT_MENTOR_UID_PREFIX}SUP_001` },
        ];
        assert.equals(0, computeMentorVacancies(mentors, rosterOf([])).length);
    });

    suite.test('同回合兩位武將先生都不在 → 回兩個座位且順序正確', () => {
        const mentors: AcademyMentorSeatLike[] = [
            { generalId: 'GEN_A' },
            { generalId: 'GEN_B' },
            { generalId: 'GEN_C' },
            { generalId: 'GEN_D' },
        ];
        const v = computeMentorVacancies(mentors, rosterOf(['GEN_B', 'GEN_D']));
        assert.equals(2, v.length);
        assert.equals(0, v[0]);
        assert.equals(2, v[1]);
    });

    suite.test('mentors 為空、非陣列或缺欄位 → 回空列表不拋錯', () => {
        const inRoster = rosterOf([]);
        assert.equals(0, computeMentorVacancies([], inRoster).length);
        assert.equals(0, computeMentorVacancies(undefined, inRoster).length);
        assert.equals(0, computeMentorVacancies(null, inRoster).length);
        assert.equals(0, computeMentorVacancies('not-array', inRoster).length);
        // 缺 generalId、null 項目、非字串 generalId：不是武將先生，不列空位
        const broken = [null, undefined, {}, { name: '無代號' }, { generalId: 42 }] as unknown as AcademyMentorSeatLike[];
        assert.equals(0, computeMentorVacancies(broken, inRoster).length);
    });

    suite.test('全部武將先生都在名冊 → 空列表', () => {
        const mentors: AcademyMentorSeatLike[] = [{ generalId: 'GEN_A' }, { generalId: 'GEN_B' }];
        assert.equals(0, computeMentorVacancies(mentors, rosterOf(['GEN_A', 'GEN_B'])).length);
    });

    suite.test('被俘的先生仍在名冊內（帶 captivity）→ 不算空位', () => {
        // GameSession 被俘武將不會從名冊移除，只寫 captivity 欄位
        const roster = new Map<string, { id: string; captivity?: { nationId: string } }>([
            ['GEN_CAPTIVE', { id: 'GEN_CAPTIVE', captivity: { nationId: 'NATION_X' } }],
        ]);
        const mentors: AcademyMentorSeatLike[] = [{ generalId: 'GEN_CAPTIVE' }];
        assert.equals(0, computeMentorVacancies(mentors, (id) => roster.has(id)).length);
    });

    suite.test('出征中的先生仍在名冊內 → 不算空位', () => {
        // 出征武將留在名冊內，僅由出征狀態擋下指派
        const roster = new Map<string, { id: string; onExpedition: boolean }>([
            ['GEN_EXPED', { id: 'GEN_EXPED', onExpedition: true }],
        ]);
        const mentors: AcademyMentorSeatLike[] = [{ generalId: 'GEN_EXPED' }];
        assert.equals(0, computeMentorVacancies(mentors, (id) => roster.has(id)).length);
    });

    suite.test('名冊查詢丟錯 → 當作沒有空位，不報錯', () => {
        const mentors: AcademyMentorSeatLike[] = [{ generalId: 'GEN_A' }];
        const throwing = (): boolean => {
            throw new Error('roster unavailable');
        };
        assert.equals(0, computeMentorVacancies(mentors, throwing).length);
    });

    suite.test('自訂 supportCardUidOf 可指定教官卡判斷來源', () => {
        const mentors = [{ generalId: 'GEN_X', cardUid: `${ACADEMY_SUPPORT_MENTOR_UID_PREFIX}SUP_9` }] as unknown as AcademyMentorSeatLike[];
        const v = computeMentorVacancies(mentors, rosterOf([]), (m) => (m as { cardUid?: unknown }).cardUid);
        assert.equals(0, v.length);
    });

    return suite;
}

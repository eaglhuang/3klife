/**
 * AcademyReplacementRound.test.ts — 學府先生空位告示：每回合推算（開關、空位、延期表、告示推進）headless 測試
 *
 * 涵蓋：存檔重讀（延期 round trip）、同回合兩位、延期到期後再提醒、請代課後不再跳、
 * 開關關閉時不推算、dead 武將判空位、被俘或出征仍在位、教官卡永不列空位。
 * 純邏輯，不依賴 cc。
 *
 * Unity 對照：EditMode 測試，用假的本機儲存（PlayerPrefs 形狀）逐條驗證每回合推算結果。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_DEFER_ROUNDS,
    applyAcademyReplacementChoice,
    type AcademyReplacementFlowState,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementFlow';
import {
    ACADEMY_REPLACEMENT_DEFERRED_KEY,
    type AcademyReplacementStorageLike,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementStore';
import type { ReplacementCandidateInput } from '../assets/scripts/core/systems/nurture/AcademyReplacementTeacher';
import { ACADEMY_SUPPORT_MENTOR_UID_PREFIX } from '../assets/scripts/core/systems/nurture/AcademyMentorVacancy';
import {
    ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY,
    academyReplacementBadgeOf,
    commitAcademyReplacementDeferrals,
    isGeneralInRosterForVacancy,
    runAcademyReplacementRound,
    writeAcademyReplacementNoticeEnabled,
} from '../assets/scripts/ui/core/AcademyReplacementRound';
import { isAcademyReplacementNoticeOpen } from '../assets/scripts/ui/core/AcademyReplacementNoticeModel';

/** 假的本機儲存（localStorage 形狀） */
class MemoryStorage implements AcademyReplacementStorageLike {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null { return this.data.has(key) ? (this.data.get(key) as string) : null; }
    setItem(key: string, value: string): void { this.data.set(key, value); }
    removeItem(key: string): void { this.data.delete(key); }
}

function enabledStorage(): MemoryStorage {
    const s = new MemoryStorage();
    writeAcademyReplacementNoticeEnabled(s, true);
    return s;
}

const GACHA_C1: ReplacementCandidateInput = { id: 'C1', kind: 'gacha_card', isTeachingNow: false };

/** 名冊：只有 ids 內的武將在位（其餘視為空位） */
function rosterOf(ids: readonly string[]): (id: string) => boolean {
    const set = new Set(ids);
    return (id: string) => set.has(id);
}

function mentorsOf(ids: readonly string[]): unknown {
    return ids.map((generalId) => ({ generalId, name: generalId }));
}

function run(
    storage: MemoryStorage,
    turn: number,
    mentors: unknown,
    inRoster: (id: string) => boolean,
    prev: AcademyReplacementFlowState | null,
    candidates: readonly ReplacementCandidateInput[] = [GACHA_C1],
) {
    return runAcademyReplacementRound({ storage, turn, mentors, isGeneralInRoster: inRoster, candidates, prev });
}

/** 跑一回合；必須真的推算（ran 為真），否則測試失敗 */
function step(
    storage: MemoryStorage,
    turn: number,
    mentors: unknown,
    inRoster: (id: string) => boolean,
    prev: AcademyReplacementFlowState | null,
    candidates: readonly ReplacementCandidateInput[] = [GACHA_C1],
): AcademyReplacementFlowState {
    const r = run(storage, turn, mentors, inRoster, prev, candidates);
    assert.isTrue(r.ran, `第 ${turn} 回合應推算`);
    if (!r.ran) throw new Error('unreachable');
    return r.state;
}

export function createAcademyReplacementRoundSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementRound');

    suite.test('存檔重讀（延期 round trip）：延期寫入本機，重開後還原，紅點仍亮', () => {
        const storage = enabledStorage();
        const t1 = step(storage, 1, mentorsOf(['G1']), rosterOf([]), null);
        assert.equals('G1', t1.pending!.departedTeacherId);
        const deferred = applyAcademyReplacementChoice(t1, { kind: 'DEFER' });
        assert.isTrue(commitAcademyReplacementDeferrals(storage, deferred));
        assert.isTrue(storage.data.has(ACADEMY_REPLACEMENT_DEFERRED_KEY), '延期表應寫入本機');

        // 重開畫面：沒有記憶體狀態（prev = null），從本機還原
        const reopened = step(storage, 2, mentorsOf(['G1']), rosterOf([]), null);
        assert.equals(1 + ACADEMY_DEFER_ROUNDS, reopened.deferrals['G1']);
        assert.isTrue(academyReplacementBadgeOf(null, storage), '重開後紅點仍應亮');
    });

    suite.test('存檔讀不到或壞資料：當沒有延期，不報錯', () => {
        const storage = enabledStorage();
        storage.setItem(ACADEMY_REPLACEMENT_DEFERRED_KEY, '{壞掉的 json');
        const state = step(storage, 1, mentorsOf(['G1']), rosterOf([]), null);
        assert.equals('G1', state.pending!.departedTeacherId);
        assert.isFalse(academyReplacementBadgeOf(null, new MemoryStorage()));
    });

    suite.test('同回合兩位：只跳第一位；同一回合再推算不動作；下一回合才跳下一位', () => {
        const storage = enabledStorage();
        const mentors = mentorsOf(['G1', 'G2']);
        const t1 = step(storage, 1, mentors, rosterOf([]), null);
        assert.equals('G1', t1.pending!.departedTeacherId);
        assert.lengthEquals(1, t1.triggeredIds);

        const again = run(storage, 1, mentors, rosterOf([]), t1);
        assert.isFalse(again.ran, '同一回合只推算一次');

        const afterPick = applyAcademyReplacementChoice(t1, { kind: 'PICK', teacherId: 'C1' });
        const t2 = step(storage, 2, mentors, rosterOf([]), afterPick);
        assert.equals('G2', t2.pending!.departedTeacherId);
    });

    suite.test('延期到期後再提醒：延期期間不跳，到期回合 REMINDER 再跳出', () => {
        const storage = enabledStorage();
        const mentors = mentorsOf(['G1']);
        const t1 = step(storage, 1, mentors, rosterOf([]), null);
        let state = applyAcademyReplacementChoice(t1, { kind: 'DEFER' });
        const due = 1 + ACADEMY_DEFER_ROUNDS;
        for (let turn = 2; turn < due; turn++) {
            const r = run(storage, turn, mentors, rosterOf([]), state);
            assert.isTrue(r.ran);
            if (!r.ran) return;
            assert.equals(null, r.state.pending, `第 ${turn} 回合延期中不應跳出`);
            assert.equals(null, r.event, `第 ${turn} 回合不應提醒`);
            state = r.state;
        }
        const r = run(storage, due, mentors, rosterOf([]), state);
        assert.isTrue(r.ran);
        if (!r.ran) return;
        assert.equals('REMINDER', r.event!.kind);
        assert.equals('G1', r.state.pending!.departedTeacherId);
    });

    suite.test('請代課後不再跳：不跳、不亮紅點，之後的回合也不重跳', () => {
        const storage = enabledStorage();
        const mentors = mentorsOf(['G1']);
        const t1 = step(storage, 1, mentors, rosterOf([]), null, []);
        assert.equals('SUBSTITUTING', t1.pending!.status);
        const substituted = applyAcademyReplacementChoice(t1, { kind: 'SUBSTITUTE' });
        assert.isFalse(isAcademyReplacementNoticeOpen(substituted), '請代課後告示應收起');
        assert.isTrue(commitAcademyReplacementDeferrals(storage, substituted));
        assert.isFalse(academyReplacementBadgeOf(substituted, storage), '代課不亮紅點');

        let state = substituted;
        for (let turn = 2; turn <= 8; turn++) {
            const r = run(storage, turn, mentors, rosterOf([]), state, []);
            assert.isTrue(r.ran);
            if (!r.ran) return;
            assert.equals(null, r.state.pending, `第 ${turn} 回合不應重跳`);
            assert.equals(null, r.event, `第 ${turn} 回合不應提醒`);
            state = r.state;
        }
        // 重開畫面也不重跳
        const reopened = step(storage, 9, mentors, rosterOf([]), null, []);
        assert.equals(null, reopened.pending);
    });

    suite.test('開關關閉（預設）時不推算：不呼叫名冊、不寫任何本機資料、不亮紅點', () => {
        const storage = new MemoryStorage();
        let calls = 0;
        const r = run(storage, 1, mentorsOf(['G1']), (id) => { calls += 1; return rosterOf([])(id); }, null);
        assert.isFalse(r.ran);
        assert.equals(0, calls);
        assert.equals(0, storage.data.size);
        assert.isFalse(academyReplacementBadgeOf(null, storage));
    });

    suite.test('開關關閉時即使本機有延期紀錄，也不推算（紅點仍依開關為關）', () => {
        const storage = enabledStorage();
        const t1 = step(storage, 1, mentorsOf(['G1']), rosterOf([]), null);
        commitAcademyReplacementDeferrals(storage, applyAcademyReplacementChoice(t1, { kind: 'DEFER' }));
        storage.removeItem(ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY);
        const r = run(storage, 5, mentorsOf(['G1']), rosterOf([]), null);
        assert.isFalse(r.ran);
        assert.isFalse(academyReplacementBadgeOf(null, storage));
    });

    suite.test('dead 武將判空位：死亡的先生位子為空位', () => {
        assert.isFalse(isGeneralInRosterForVacancy({ status: 'dead' }));
        assert.isFalse(isGeneralInRosterForVacancy({ status: 'DEAD' }));
        assert.isFalse(isGeneralInRosterForVacancy(null));
        assert.isFalse(isGeneralInRosterForVacancy(undefined));

        const storage = enabledStorage();
        const statuses: Record<string, string> = { G1: 'dead' };
        const inRoster = (id: string) => isGeneralInRosterForVacancy({ status: statuses[id] ?? 'active' });
        const r = run(storage, 1, mentorsOf(['G1']), inRoster, null);
        assert.isTrue(r.ran);
        if (!r.ran) return;
        assert.equals(1, r.vacancyCount);
        assert.equals('G1', r.state.pending!.departedTeacherId);
    });

    suite.test('被俘或出征仍在位：不列空位', () => {
        for (const status of ['captive', 'expedition', 'borrowed', 'active']) {
            assert.isTrue(isGeneralInRosterForVacancy({ status }), `${status} 應視為在位`);
        }
        const storage = enabledStorage();
        const statuses: Record<string, string> = { G1: 'captive', G2: 'expedition' };
        const inRoster = (id: string) => isGeneralInRosterForVacancy({ status: statuses[id] ?? 'active' });
        const r = run(storage, 1, mentorsOf(['G1', 'G2']), inRoster, null);
        assert.isTrue(r.ran);
        if (!r.ran) return;
        assert.equals(0, r.vacancyCount);
        assert.equals(null, r.state.pending);
    });

    suite.test('教官卡（mentor-supcard-）永不列空位', () => {
        const storage = enabledStorage();
        const mentors = [{ generalId: 'G9', uid: `${ACADEMY_SUPPORT_MENTOR_UID_PREFIX}SUP_1` }];
        const r = run(storage, 1, mentors, rosterOf([]), null);
        assert.isTrue(r.ran);
        if (!r.ran) return;
        assert.equals(0, r.vacancyCount);
        assert.equals(null, r.state.pending);
    });

    return suite;
}

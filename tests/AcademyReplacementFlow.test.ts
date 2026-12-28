/**
 * 學府先生補位流程測試（AcademyReplacementFlow / AcademyReplacementStore）。
 * 涵蓋：老死觸發（單一位子）、其他原因不觸發、代課中（SUBSTITUTE_HINT）、applyChoice 四種選擇、
 * 排隊（待補由空位推算、一次只跳一位、下一回合才跳下一位）、延期小表（上限 6 筆、丟最舊）、
 * 延期到期提醒一次、紅點（告示當回合不亮、延期／關掉才亮、補上後消失）、
 * 延期本機存讀（壞資料當沒有）、開蒙資料變動不影響學府延期（不同 key）。純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import type { ReplacementCandidateInput } from '../assets/scripts/core/systems/nurture/AcademyReplacementTeacher';
import {
    ACADEMY_DEFERRAL_MAX,
    ACADEMY_DEFER_ROUNDS,
    ACADEMY_SUBSTITUTED_MARK,
    SUBSTITUTE_HINT_CODE,
    SUBSTITUTE_NAME_FALLBACK,
    SUBSTITUTE_NAME_KEY,
    applyAcademyReplacementChoice,
    createAcademyReplacementFlowState,
    deriveAcademyReplacementQueue,
    hasAcademyPendingBadge,
    tickAcademyReplacementRound,
    triggerAcademyDeparture,
    type AcademyDepartureInput,
    type AcademyDepartureReason,
    type AcademyReplacementFlowState,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementFlow';
import {
    ACADEMY_REPLACEMENT_DEFERRED_KEY,
    createMemoryKeyValueStore,
    parseAcademyDeferrals,
    readAcademyDeferrals,
    writeAcademyDeferrals,
    type AcademyReplacementKeyValueStore,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementStore';
import { SHARED_BASE_SAVE_KEYS } from '../assets/scripts/core/shared-base/SharedBaseTypes';

function gacha(id: string, isTeachingNow = false): ReplacementCandidateInput {
    return { id, kind: 'gacha_card', isTeachingNow };
}

function retired(id: string, age: number, isTeachingNow = false): ReplacementCandidateInput {
    return { id, kind: 'retired_general', isTeachingNow, age, specialty: '文' };
}

function active(id: string): ReplacementCandidateInput {
    return { id, kind: 'active_general', isTeachingNow: false };
}

function departure(
    departedTeacherId: string,
    candidates: ReplacementCandidateInput[],
    overrides: Partial<Pick<AcademyDepartureInput, 'reason' | 'hadSeat'>> = {},
): AcademyDepartureInput {
    return {
        departedTeacherId,
        reason: overrides.reason ?? 'OLD_AGE',
        hadSeat: overrides.hadSeat ?? true,
        candidates,
    };
}

/** 兩個固定的空位（有人選與代課皆可，視候選而定） */
const DEAD_1 = departure('DEAD-1', [gacha('G-1'), retired('R-1', 60)]);
const DEAD_2 = departure('DEAD-2', [gacha('G-8')]);
const DEAD_NO_PEOPLE = departure('DEAD-3', [active('A-1'), gacha('G-9', true)]);

/** 老死觸發一位先生（有人選） */
function openWithPeople(round = 1): AcademyReplacementFlowState {
    return triggerAcademyDeparture(createAcademyReplacementFlowState(round), DEAD_1);
}

/** 老死觸發一位先生（沒有人選 → 代課中） */
function substitutingNoPeople(round = 1): AcademyReplacementFlowState {
    return triggerAcademyDeparture(createAcademyReplacementFlowState(round), DEAD_NO_PEOPLE);
}

function tickState(s: AcademyReplacementFlowState, round: number, vacancies: AcademyDepartureInput[]) {
    return tickAcademyReplacementRound(s, round, vacancies);
}

function depsIds(s: AcademyReplacementFlowState): string[] {
    return Object.keys(s.deferrals);
}

export function createAcademyReplacementFlowSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementFlow 學府先生補位 (老死觸發、代課、延期、排隊)');

    // ── a. 老死觸發一次 ──────────────────────────────────────────────

    suite.test('a. 老死且有站位 → 建立補位狀態，列出人選（OPEN）並記錄 triggeredIds', () => {
        const s = openWithPeople(3);
        assert.isDefined(s.pending, '應建立補位狀態');
        const p = s.pending!;
        assert.equals('DEAD-1', p.departedTeacherId);
        assert.equals('OPEN', p.status);
        assert.lengthEquals(2, p.candidates);
        assert.equals('G-1', p.candidates[0].id, '轉蛋教官卡排在前');
        assert.equals('R-1', p.candidates[1].id);
        assert.equals(null, p.hintCode);
        assert.equals(null, p.substitute);
        assert.equals(null, p.decidedRound, '未選擇前 decidedRound 為 null');
        assert.lengthEquals(1, s.triggeredIds);
        assert.equals('DEAD-1', s.triggeredIds[0]);
    });

    suite.test('a2. 同一位先生第二次觸發（未結案）不建立新狀態，回原物件', () => {
        const s1 = openWithPeople();
        const s2 = triggerAcademyDeparture(s1, departure('DEAD-1', [gacha('G-7')]));
        assert.isTrue(s2 === s1, '同一位第二次觸發應回原狀態');
        assert.equals('G-1', s2.pending!.candidates[0].id, '人選不應被換掉');
        assert.lengthEquals(1, s2.triggeredIds);
    });

    suite.test('a3. 同一位先生已結案（FILLED）後再次觸發，仍不建立新狀態', () => {
        const s1 = applyAcademyReplacementChoice(openWithPeople(), { kind: 'PICK', teacherId: 'G-1' });
        assert.equals('FILLED', s1.pending!.status);
        const s2 = triggerAcademyDeparture(s1, departure('DEAD-1', [gacha('G-7')]));
        assert.isTrue(s2 === s1, '同一位不重複跳');
        assert.lengthEquals(1, s2.triggeredIds);
    });

    suite.test('a4. 單一告示槽：告示未結（OPEN 或代課中）時第二位不插隊，也不記入 triggeredIds', () => {
        const s1 = openWithPeople();
        const s2 = triggerAcademyDeparture(s1, DEAD_2);
        assert.isTrue(s2 === s1, 'OPEN 時不插隊');
        const s3 = applyAcademyReplacementChoice(s1, { kind: 'SUBSTITUTE' });
        const s4 = triggerAcademyDeparture(s3, DEAD_2);
        assert.isTrue(s4 === s3, '代課中時也不插隊');
        assert.lengthEquals(1, s4.triggeredIds);
    });

    suite.test('a5. 第一位結案（PICK）後，同回合第二位不跳；下一回合 tick 才跳第二位', () => {
        const vac = [DEAD_1, DEAD_2];
        const s1 = applyAcademyReplacementChoice(openWithPeople(), { kind: 'PICK', teacherId: 'G-1' });
        const same = tickState(s1, 1, vac);
        assert.equals(null, same.event);
        assert.equals('DEAD-1', same.state.pending!.departedTeacherId, '同回合仍是第一位的結案');
        assert.lengthEquals(1, same.state.triggeredIds, '同回合不跳第二位');

        const next = tickState(same.state, 2, vac);
        assert.equals('DEAD-2', next.state.pending!.departedTeacherId);
        assert.equals('OPEN', next.state.pending!.status);
        assert.lengthEquals(2, next.state.triggeredIds);
    });

    // ── a 排隊：待補由空位推算、一次只跳一位 ───────────────────────────

    suite.test('a6. 同回合兩位老死：兩個空位都進入待補推算；第一回合只跳第一位，處理後下一回合才跳第二位', () => {
        const vac = [DEAD_1, DEAD_2];
        const s0 = createAcademyReplacementFlowState(1);
        assert.equals('DEAD-1,DEAD-2', deriveAcademyReplacementQueue(s0, vac).join(','), '兩個空位都在待補');

        const t1 = tickState(s0, 1, vac);
        assert.equals('DEAD-1', t1.state.pending!.departedTeacherId, '第一回合跳第一位');
        assert.equals('OPEN', t1.state.pending!.status);
        assert.lengthEquals(1, t1.state.triggeredIds, '第二位尚未跳');
        assert.equals('DEAD-1,DEAD-2', deriveAcademyReplacementQueue(t1.state, vac).join(','), '待補仍含兩位');

        const choose = applyAcademyReplacementChoice(t1.state, { kind: 'SUBSTITUTE' });
        const sameRound = tickState(choose, 1, vac);
        assert.equals('DEAD-1', sameRound.state.pending!.departedTeacherId, '同回合不跳第二位');
        assert.equals('DEAD-2', deriveAcademyReplacementQueue(sameRound.state, vac).join(','), '第一位由代課頂著、已不在待補，第二位仍待補');

        const t2 = tickState(sameRound.state, 2, vac);
        assert.equals('DEAD-2', t2.state.pending!.departedTeacherId, '下一回合才跳第二位');
        assert.equals('OPEN', t2.state.pending!.status);
        assert.equals('DEAD-2', deriveAcademyReplacementQueue(t2.state, vac).join(','), '第一位由代課頂著，不再待補');
    });

    suite.test('a7. 待補推算：沒有人選（代課中）的空位也進入待補、同樣一次只跳一位', () => {
        const vac = [DEAD_NO_PEOPLE, DEAD_2];
        const t1 = tickState(createAcademyReplacementFlowState(1), 1, vac);
        assert.equals('SUBSTITUTING', t1.state.pending!.status, '無人選 → 代課中');
        assert.equals('SUBSTITUTE_HINT', t1.state.pending!.hintCode!);
        const t2 = tickState(t1.state, 2, vac);
        assert.equals('DEAD-2', t2.state.pending!.departedTeacherId, '代課中的告示於下一回合釋出，跳第二位');
    });

    suite.test('b. 戰死、被俘、投奔、調職、退役皆不建立狀態（回原物件）', () => {
        const reasons: AcademyDepartureReason[] = ['KIA', 'CAPTURED', 'DEFECTED', 'TRANSFERRED', 'RETIRED'];
        const start = createAcademyReplacementFlowState(1);
        for (const reason of reasons) {
            const s = triggerAcademyDeparture(start, departure('DEAD-X', [gacha('G-1')], { reason }));
            assert.isTrue(s === start, `原因 ${reason} 應無變化`);
            assert.equals(null, s.pending, `原因 ${reason} 不應有補位`);
            assert.lengthEquals(0, s.triggeredIds);
            assert.lengthEquals(0, deriveAcademyReplacementQueue(start, [departure('DEAD-X', [], { reason })]), `原因 ${reason} 不進待補`);
        }
    });

    suite.test('b2. 老死但離任教官沒有站位 → 不建立狀態', () => {
        const start = createAcademyReplacementFlowState(1);
        const s = triggerAcademyDeparture(start, departure('DEAD-3', [gacha('G-1')], { hadSeat: false }));
        assert.isTrue(s === start);
        assert.equals(null, s.pending);
        assert.lengthEquals(0, s.triggeredIds, '沒有站位不算觸發，不記錄');
    });

    // ── c. 代課中 ───────────────────────────────────────────────────

    suite.test('c. 人選為 0 → 代課中（SUBSTITUTING）、代碼 SUBSTITUTE_HINT、沒有人選卡', () => {
        const s = substitutingNoPeople();
        const p = s.pending!;
        assert.equals('SUBSTITUTING', p.status);
        assert.equals('SUBSTITUTE_HINT', SUBSTITUTE_HINT_CODE);
        assert.equals('SUBSTITUTE_HINT', p.hintCode!);
        assert.lengthEquals(0, p.candidates, '沒有人選卡');
        assert.isDefined(p.substitute);
        assert.equals('ui.kaimeng.observer_name', SUBSTITUTE_NAME_KEY);
        assert.equals('ui.kaimeng.observer_name', p.substitute!.nameKey);
        assert.equals('學府先生', SUBSTITUTE_NAME_FALLBACK);
        assert.equals('學府先生', p.substitute!.nameFallback);
        assert.isFalse(p.substitute!.specialtyBonus, '代課先生沒有專長加成');
    });

    suite.test('c2. 只有現役或帶課中的教官 → 同樣代課中', () => {
        const s = triggerAcademyDeparture(
            createAcademyReplacementFlowState(1),
            departure('DEAD-4', [active('A-1'), gacha('G-2', true), retired('R-9', 40, true)]),
        );
        assert.equals('SUBSTITUTING', s.pending!.status);
        assert.lengthEquals(0, s.pending!.candidates);
    });

    suite.test('c3. 有人選時 hintCode 與 substitute 皆為 null（OPEN）', () => {
        const p = openWithPeople().pending!;
        assert.equals(null, p.hintCode);
        assert.equals(null, p.substitute);
    });

    // ── d. applyChoice ──────────────────────────────────────────────

    suite.test('d1. 請這位來：指定人選在候選內 → FILLED，記下 chosenTeacherId 與 decidedRound，移出延期', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(4), { kind: 'PICK', teacherId: 'R-1' });
        assert.equals('FILLED', s.pending!.status);
        assert.equals('R-1', s.pending!.chosenTeacherId!);
        assert.equals(4, s.pending!.decidedRound!);
        assert.lengthEquals(0, depsIds(s), '無延期');
        assert.isFalse(hasAcademyPendingBadge(s), '紅點不亮');
    });

    suite.test('d2. 請這位來：指定人選不在候選內 → 拒絕，回原狀態', () => {
        const start = openWithPeople();
        const s = applyAcademyReplacementChoice(start, { kind: 'PICK', teacherId: 'NOT-HERE' });
        assert.isTrue(s === start, '拒絕時應回原物件');
        assert.equals('OPEN', s.pending!.status);
        assert.equals(null, s.pending!.chosenTeacherId);
    });

    suite.test('d3. 代課中時不能指定人選（沒有候選）→ 拒絕', () => {
        const start = substitutingNoPeople();
        const s = applyAcademyReplacementChoice(start, { kind: 'PICK', teacherId: 'G-9' });
        assert.isTrue(s === start);
        assert.equals('SUBSTITUTING', s.pending!.status);
    });

    suite.test('d4. 先請代課：改為代課中，帶 SUBSTITUTE_HINT 與代課先生資訊，延期表記「已請代課」', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(), { kind: 'SUBSTITUTE' });
        const p = s.pending!;
        assert.equals('SUBSTITUTING', p.status);
        assert.equals('SUBSTITUTE_HINT', p.hintCode!);
        assert.equals('學府先生', p.substitute!.nameFallback);
        assert.isFalse(p.substitute!.specialtyBonus);
        assert.equals(ACADEMY_SUBSTITUTED_MARK, s.deferrals['DEAD-1'], '已請代課記在既有延期表');
        assert.lengthEquals(1, depsIds(s));
    });

    suite.test('d5. 晚點再說：deferrals[位子] = 當前回合 + 4；告示仍 OPEN 但已決定；紅點亮', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        assert.equals(10 + ACADEMY_DEFER_ROUNDS, s.deferrals['DEAD-1']);
        assert.equals(14, s.deferrals['DEAD-1']);
        assert.lengthEquals(1, depsIds(s));
        assert.equals('OPEN', s.pending!.status);
        assert.equals(10, s.pending!.decidedRound!);
        assert.isTrue(hasAcademyPendingBadge(s), '延期 → 紅點亮');
    });

    suite.test('d6. 同一位再次晚點再說 → 覆寫為當時回合 + 4，仍只一筆', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' });
        assert.equals(14, s.deferrals['DEAD-1']);
        assert.lengthEquals(1, depsIds(s));
    });

    suite.test('d7. applyChoice 不修改傳入物件', () => {
        const start = openWithPeople(5);
        const snapshot = JSON.stringify(start);
        applyAcademyReplacementChoice(start, { kind: 'PICK', teacherId: 'G-1' });
        applyAcademyReplacementChoice(start, { kind: 'SUBSTITUTE' });
        applyAcademyReplacementChoice(start, { kind: 'DEFER' });
        applyAcademyReplacementChoice(start, { kind: 'DISMISS' });
        assert.equals(snapshot, JSON.stringify(start));
    });

    suite.test('d8. 已 FILLED 或無補位時，任何選擇都回原狀態', () => {
        const filled = applyAcademyReplacementChoice(openWithPeople(), { kind: 'PICK', teacherId: 'G-1' });
        assert.isTrue(applyAcademyReplacementChoice(filled, { kind: 'DEFER' }) === filled);
        assert.isTrue(applyAcademyReplacementChoice(filled, { kind: 'SUBSTITUTE' }) === filled);
        const none = createAcademyReplacementFlowState(1);
        assert.isTrue(applyAcademyReplacementChoice(none, { kind: 'DEFER' }) === none);
        assert.isTrue(applyAcademyReplacementChoice(none, { kind: 'DISMISS' }) === none);
    });

    suite.test('d9. 關掉告示沒選人（DISMISS）與晚點再說同樣處理：延期 4 回合、紅點亮', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DISMISS' });
        assert.equals(14, s.deferrals['DEAD-1']);
        assert.isTrue(hasAcademyPendingBadge(s));
    });

    // ── e. 延期提醒（到期跳回告示） ───────────────────────────────────

    suite.test('e. 延後 4 回合：未到期不提醒；到期回合重新跳出告示（REMINDER）一次，告示當回合不亮紅點', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        let events = 0;
        for (const r of [11, 12, 13]) {
            const t = tickState(s, r, [DEAD_1]);
            s = t.state;
            if (t.event !== null) events++;
            assert.equals(14, s.deferrals['DEAD-1'], `回合 ${r} 仍延期`);
        }
        assert.equals(0, events, '到期前不應有事件');

        const due = tickState(s, 14, [DEAD_1]);
        assert.isDefined(due.event);
        assert.equals('REMINDER', due.event!.kind);
        assert.equals('DEAD-1', due.event!.departedTeacherId);
        assert.equals('OPEN', due.state.pending!.status, '重新跳出告示');
        assert.equals('DEAD-1', due.state.pending!.departedTeacherId);
        assert.lengthEquals(0, depsIds(due.state), '到期後移出延期表');
        assert.isFalse(hasAcademyPendingBadge(due.state), '跳出告示的當回合不亮紅點');
    });

    suite.test('e2. 告示未處理期間不再重複跳窗（之後回合皆無事件）', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        let reminders = 0;
        for (let r = 11; r <= 30; r++) {
            const t = tickState(s, r, [DEAD_1]);
            s = t.state;
            if (t.event !== null && t.event.kind === 'REMINDER') reminders++;
        }
        assert.equals(1, reminders, '整段期間只提醒一次');
        assert.equals('OPEN', s.pending!.status, '告示未結案');
        assert.isFalse(hasAcademyPendingBadge(s), '告示期間不重複亮紅點');
    });

    suite.test('e3. 到期那次 tick 若超過到期回合（跳過回合）仍只提醒一次', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        const t1 = tickState(s, 20, [DEAD_1]);
        assert.isDefined(t1.event);
        assert.equals('REMINDER', t1.event!.kind);
        const t2 = tickState(t1.state, 21, [DEAD_1]);
        assert.equals(null, t2.event);
    });

    suite.test('e4. 結案（PICK）後延期不再提醒', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        s = applyAcademyReplacementChoice(s, { kind: 'PICK', teacherId: 'G-1' });
        const t = tickState(s, 20, [DEAD_1]);
        assert.equals(null, t.event);
        assert.lengthEquals(0, depsIds(t.state));
        assert.isFalse(hasAcademyPendingBadge(t.state));
    });

    suite.test('e5. 無延期、無告示時 tick 只更新回合，不回事件；告示未決定時不釋出', () => {
        const none = tickState(createAcademyReplacementFlowState(1), 9, []);
        assert.equals(9, none.state.round);
        assert.equals(null, none.event);
        const open = tickState(openWithPeople(1), 9, [DEAD_1]);
        assert.equals(null, open.event, '沒有延期不提醒');
        assert.equals('OPEN', open.state.pending!.status, '未決定的告示不釋出');
        assert.lengthEquals(0, depsIds(open.state));
    });

    // ── q. 排隊、延期小表、紅點 ──────────────────────────────────────

    suite.test('q1. 第一位在告示、第二位老死：第二位不遺失，第一位延期後第二位才跳', () => {
        const vac = [DEAD_1, DEAD_2];
        const t1 = tickState(createAcademyReplacementFlowState(1), 1, [DEAD_1]);
        assert.equals('DEAD-1', t1.state.pending!.departedTeacherId);
        // 第二位此時老死，空位清單多出一位
        const t2 = tickState(t1.state, 1, vac);
        assert.equals('DEAD-1', t2.state.pending!.departedTeacherId, '告示未處理，不插隊');
        assert.equals('DEAD-1,DEAD-2', deriveAcademyReplacementQueue(t2.state, vac).join(','), '第二位仍在待補');

        const deferred = applyAcademyReplacementChoice(t2.state, { kind: 'DEFER' });
        const t3 = tickState(deferred, 2, vac);
        assert.equals('DEAD-2', t3.state.pending!.departedTeacherId, '下一回合跳第二位');
        assert.equals(5, t3.state.deferrals['DEAD-1'], 'DEAD-1 延期到 5（1 + 4）');
        assert.isTrue(hasAcademyPendingBadge(t3.state));
        assert.equals('DEAD-1,DEAD-2', deriveAcademyReplacementQueue(t3.state, vac).join(','));

        // 第二位處理後：同回合不釋出；下一回合釋出，延期到期的第一位重新跳出
        const done = applyAcademyReplacementChoice(t3.state, { kind: 'PICK', teacherId: 'G-8' });
        const t4 = tickState(done, 2, vac);
        assert.equals(null, t4.event, '同回合不釋出');
        assert.equals('DEAD-2', t4.state.pending!.departedTeacherId, '同回合仍是第二位的結案');
        const t5 = tickState(t4.state, 5, vac);
        assert.equals('REMINDER', t5.event!.kind);
        assert.equals('DEAD-1', t5.event!.departedTeacherId);
    });

    suite.test('q2. 第一位延期中、第二位老死：第二位不遺失，之後會被跳到', () => {
        const vac = [DEAD_1, DEAD_2];
        let s = tickState(createAcademyReplacementFlowState(1), 1, [DEAD_1]).state;
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' });
        s = tickState(s, 2, vac).state; // 釋出第一位告示，跳第二位
        assert.equals('DEAD-2', s.pending!.departedTeacherId);
        // 第二位也延期
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' });
        assert.equals(6, s.deferrals['DEAD-2']);
        assert.equals(5, s.deferrals['DEAD-1']);

        // 到期回合，第一位先跳（同一回合只跳一位）
        s = tickState(s, 5, vac).state;
        assert.equals('DEAD-1', s.pending!.departedTeacherId, '第一位延期到期');
        s = applyAcademyReplacementChoice(s, { kind: 'SUBSTITUTE' });
        s = tickState(s, 6, vac).state;
        assert.equals('DEAD-2', s.pending!.departedTeacherId, '第二位延期到期後被跳到');
    });

    suite.test('q3. 同回合兩位都延期 → 延期小表兩筆；寫入後以 Store 讀回，兩位都在、待補仍含兩位', () => {
        const vac = [DEAD_1, DEAD_2];
        let s = tickState(createAcademyReplacementFlowState(1), 1, vac).state;
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' }); // DEAD-1 → 5
        s = tickState(s, 2, vac).state;                          // 跳 DEAD-2
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' }); // DEAD-2 → 6
        assert.equals(5, s.deferrals['DEAD-1']);
        assert.equals(6, s.deferrals['DEAD-2']);

        const store = createMemoryKeyValueStore();
        assert.isTrue(writeAcademyDeferrals(store, s.deferrals));
        // 模擬重新載入：只剩延期小表
        const restored = createAcademyReplacementFlowState(3, readAcademyDeferrals(store));
        assert.equals(JSON.stringify(s.deferrals), JSON.stringify(restored.deferrals), '讀回一致');
        assert.equals('DEAD-1,DEAD-2', deriveAcademyReplacementQueue(restored, vac).join(','), '待補仍含兩位');
        assert.isTrue(hasAcademyPendingBadge(restored), '紅點亮');
    });

    suite.test('q4. 位子補上（不再空缺）→ 待補與紅點都消失', () => {
        let s = tickState(createAcademyReplacementFlowState(1), 1, [DEAD_1]).state;
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' });
        assert.isTrue(hasAcademyPendingBadge(s));
        // 位子在別處被補上，空位清單不再有 DEAD-1
        const t = tickState(s, 2, []);
        assert.lengthEquals(0, depsIds(t.state), '延期表清掉已補上的位子');
        assert.isFalse(hasAcademyPendingBadge(t.state), '紅點消失');
        assert.lengthEquals(0, deriveAcademyReplacementQueue(t.state, []), '待補消失');
    });

    suite.test('q5. 延期表上限 ACADEMY_DEFERRAL_MAX：第 7 筆進來丟最舊一筆', () => {
        assert.equals(6, ACADEMY_DEFERRAL_MAX, '上限為 6');
        const seats: AcademyDepartureInput[] = [];
        const table: Record<string, number> = {};
        for (let i = 1; i <= 6; i++) {
            seats.push(departure(`DEAD-${i}`, [gacha(`G-${i}`)]));
            table[`DEAD-${i}`] = 101 + i; // 遠於本測試的回合，不會到期
        }
        seats.push(departure('DEAD-7', [gacha('G-7')]));
        const triggered = Object.keys(table);
        let s: AcademyReplacementFlowState = { ...createAcademyReplacementFlowState(1, table), triggeredIds: triggered };
        s = tickState(s, 1, seats).state;
        assert.equals('DEAD-7', s.pending!.departedTeacherId, '第 7 位進入告示');
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' });
        assert.lengthEquals(ACADEMY_DEFERRAL_MAX, depsIds(s), '上限 6 筆');
        assert.equals(undefined, s.deferrals['DEAD-1'], '最舊的 DEAD-1 被丟掉');
        assert.equals(5, s.deferrals['DEAD-7'], '新進的 DEAD-7 在');
        assert.equals(103, s.deferrals['DEAD-2'], 'DEAD-2 保留');
    });

    // ── f. 延期存讀（本機，注入式） ─────────────────────────────────

    suite.test('f1. 寫入後讀回一致；寫空表會移除 key', () => {
        const store = createMemoryKeyValueStore();
        const t = { 'DEAD-1': 14 };
        assert.isTrue(writeAcademyDeferrals(store, t));
        assert.equals('academy_replacement_deferred_v1', ACADEMY_REPLACEMENT_DEFERRED_KEY);
        assert.isTrue(store.data.has('academy_replacement_deferred_v1'), '以預設 key 存');
        assert.equals(JSON.stringify(t), store.data.get('academy_replacement_deferred_v1')!, 'JSON 字串存放');
        assert.equals(JSON.stringify(t), JSON.stringify(readAcademyDeferrals(store)), '讀回一致');

        assert.isTrue(writeAcademyDeferrals(store, {}));
        assert.isFalse(store.data.has('academy_replacement_deferred_v1'), '空表會移除');
        assert.lengthEquals(0, Object.keys(readAcademyDeferrals(store)));
    });

    suite.test('f2. 壞 JSON、非物件、陣列、null 字面、壞值 → 當沒有延期，不丟例外', () => {
        const bad = ['{not json', '', 'null', '"x"', '42', '[1,2]', 'true', '{"DEAD-1":"14"}', '{"DEAD-1":14.5}', '{"":3}', '{"DEAD-1":14,"X":null}'];
        for (const raw of bad) {
            const store = createMemoryKeyValueStore();
            store.set('academy_replacement_deferred_v1', raw);
            assert.doesNotThrow(() => readAcademyDeferrals(store), `讀 ${raw} 不應丟例外`);
            assert.equals(0, Object.keys(readAcademyDeferrals(store)).length, `壞資料 ${raw} 應當沒有延期`);
            const s = createAcademyReplacementFlowState(1, readAcademyDeferrals(store));
            assert.isFalse(hasAcademyPendingBadge(s), `壞資料 ${raw} 不亮紅點`);
        }
    });

    suite.test('f3. 舊版單筆格式（teacherId…）→ 當沒有延期', () => {
        const old = JSON.stringify({ teacherId: 'DEAD-1', deferredUntilRound: 14, reminded: false, pendingBadge: false });
        assert.equals(0, Object.keys(parseAcademyDeferrals(old)).length);
        const ok = parseAcademyDeferrals(JSON.stringify({ 'DEAD-1': 14, 'DEAD-2': 15 }));
        assert.equals(14, ok['DEAD-1']);
        assert.equals(15, ok['DEAD-2']);
    });

    suite.test('f4. 儲存層讀寫丟例外 → 讀回 {}、寫回 false，皆不往外拋', () => {
        const throwing: AcademyReplacementKeyValueStore = {
            get: () => { throw new Error('boom'); },
            set: () => { throw new Error('quota'); },
            remove: () => { throw new Error('boom'); },
        };
        assert.equals(0, Object.keys(readAcademyDeferrals(throwing)).length);
        assert.isFalse(writeAcademyDeferrals(throwing, { 'DEAD-1': 14 }));
        assert.isFalse(writeAcademyDeferrals(throwing, {}));
    });

    suite.test('f5. 讀到的紀錄型別正確（位子編號字串、回合整數）', () => {
        const store = createMemoryKeyValueStore();
        writeAcademyDeferrals(store, { 'DEAD-7': 21 });
        const t = readAcademyDeferrals(store);
        assert.equals(21, t['DEAD-7']);
        assert.equals('number', typeof t['DEAD-7']);
    });

    suite.test('f6. 寫入時超過上限 → 只留最新 6 筆', () => {
        const store = createMemoryKeyValueStore();
        const big: Record<string, number> = {};
        for (let i = 1; i <= 8; i++) big[`DEAD-${i}`] = i;
        writeAcademyDeferrals(store, big);
        const t = readAcademyDeferrals(store);
        assert.lengthEquals(ACADEMY_DEFERRAL_MAX, Object.keys(t));
        assert.equals(undefined, t['DEAD-1']);
        assert.equals(8, t['DEAD-8']);
    });

    // ── g. 開蒙後延期還在 ───────────────────────────────────────────

    const KAIMENG_SIM_KEYS: ReadonlyArray<string> = [SHARED_BASE_SAVE_KEYS.lineage, 'kaimeng_observer_clock_v1'];

    suite.test('g. 學府延期 key 與開蒙 key 分開；開蒙資料寫入／清除不影響學府延期讀取', () => {
        const store = createMemoryKeyValueStore();
        const t = { 'DEAD-1': 14 };
        assert.isTrue(writeAcademyDeferrals(store, t));
        const before = JSON.stringify(readAcademyDeferrals(store));
        const rawBefore = store.data.get(ACADEMY_REPLACEMENT_DEFERRED_KEY);

        for (const k of KAIMENG_SIM_KEYS) {
            assert.isTrue(ACADEMY_REPLACEMENT_DEFERRED_KEY !== k, '學府 key 不可與開蒙 key 相同');
        }
        assert.isFalse(ACADEMY_REPLACEMENT_DEFERRED_KEY.includes('kaimeng'), '學府 key 不含開蒙字樣');
        assert.isFalse(ACADEMY_REPLACEMENT_DEFERRED_KEY.includes('lineage'), '學府 key 不含傳承（開蒙所在根鍵）字樣');

        // 模擬開蒙資料變動：寫入、覆寫、清除
        store.set(SHARED_BASE_SAVE_KEYS.lineage, JSON.stringify({ kaimeng: [{ id: 'K-1' }] }));
        store.set('kaimeng_observer_clock_v1', JSON.stringify({ 'K-1': 12 }));
        assert.equals(before, JSON.stringify(readAcademyDeferrals(store)), '開蒙寫入後學府延期不變');

        store.set(SHARED_BASE_SAVE_KEYS.lineage, '{"broken');
        store.remove(SHARED_BASE_SAVE_KEYS.lineage);
        store.remove('kaimeng_observer_clock_v1');
        assert.equals(before, JSON.stringify(readAcademyDeferrals(store)), '開蒙清除後學府延期仍在');
        assert.equals(rawBefore, store.data.get(ACADEMY_REPLACEMENT_DEFERRED_KEY), '學府 key 原字串不變');

        // 學府延期寫回不碰開蒙 key
        store.set(SHARED_BASE_SAVE_KEYS.lineage, 'KAIMENG_MARK');
        writeAcademyDeferrals(store, {});
        assert.equals('KAIMENG_MARK', store.data.get(SHARED_BASE_SAVE_KEYS.lineage)!, '學府清除延期不動開蒙 key');
    });

    suite.test('g2. 開蒙資料變動後仍可從學府延期繼續提醒（端到端）', () => {
        const store = createMemoryKeyValueStore();
        const s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        writeAcademyDeferrals(store, s.deferrals);

        // 模擬重新進入：開蒙資料被改動
        store.set(SHARED_BASE_SAVE_KEYS.lineage, JSON.stringify({ kaimeng: [] }));
        store.remove('kaimeng_observer_clock_v1');

        // 重新載入學府延期，繼續在第 14 回合提醒
        const restored = createAcademyReplacementFlowState(13, readAcademyDeferrals(store));
        assert.equals(14, restored.deferrals['DEAD-1'], '延期應還在');
        const t = tickState(restored, 14, [DEAD_1]);
        assert.isDefined(t.event);
        assert.equals('REMINDER', t.event!.kind);
    });

    // ── h. 已請代課持久化（延期小表記 ACADEMY_SUBSTITUTED_MARK） ─────────

    /** 寫入 Store 再讀回，模擬重載 */
    function reloadAfterWrite(s: AcademyReplacementFlowState, store = createMemoryKeyValueStore()): AcademyReplacementFlowState {
        assert.isTrue(writeAcademyDeferrals(store, s.deferrals), '寫入應成功');
        return createAcademyReplacementFlowState(s.round, readAcademyDeferrals(store));
    }

    suite.test('h1. 選請代課 → 寫入延期表 → Store 讀回後，該位子不再出現在待補、不再跳窗', () => {
        const store = createMemoryKeyValueStore();
        const s = applyAcademyReplacementChoice(openWithPeople(1), { kind: 'SUBSTITUTE' });
        const restored = reloadAfterWrite(s, store);
        assert.equals(ACADEMY_SUBSTITUTED_MARK, restored.deferrals['DEAD-1'], '讀回仍是已請代課');
        assert.lengthEquals(0, deriveAcademyReplacementQueue(restored, [DEAD_1]), '待補不含已請代課的位子');
        assert.isTrue(triggerAcademyDeparture(restored, DEAD_1) === restored, '直接觸發也不再建立告示');

        const t = tickState(restored, 2, [DEAD_1]);
        assert.equals(null, t.state.pending, '重載後不跳告示');
        assert.equals(null, t.event, '不提醒');
        // 同一 session 內也不重跳
        const inSession = tickState(s, 2, [DEAD_1]);
        assert.equals(null, inSession.state.pending, '同 session 同位子不重跳');
        assert.equals(null, inSession.event);
    });

    suite.test('h2. 已請代課不亮紅點（選請代課後與重載後 pendingBadge 皆 false）', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(1), { kind: 'SUBSTITUTE' });
        assert.isFalse(hasAcademyPendingBadge(s), '選請代課不亮紅點');
        assert.isFalse(hasAcademyPendingBadge(reloadAfterWrite(s)), '重載後仍不亮紅點');
    });

    suite.test('h3. 真先生上位（位子不再空缺）→ 已請代課記錄清掉；之後再有空位才可再跳', () => {
        const store = createMemoryKeyValueStore();
        const sub = applyAcademyReplacementChoice(openWithPeople(1), { kind: 'SUBSTITUTE' });
        const restored = reloadAfterWrite(sub, store);
        // 真先生上位：空位清單不再有 DEAD-1
        const filled = tickState(restored, 2, []);
        const cleared = reloadAfterWrite(filled.state, store);
        assert.lengthEquals(0, depsIds(cleared), '已請代課記錄清掉');
        assert.isFalse(store.data.has(ACADEMY_REPLACEMENT_DEFERRED_KEY), '空表移除 key');
        assert.isFalse(hasAcademyPendingBadge(cleared), '紅點不亮');

        // 之後若又出現空位（同位子重新空缺，重載後的狀態），可再跳
        const again = tickState(cleared, 3, [DEAD_1]);
        assert.isDefined(again.state.pending, '有空位才可再跳');
        assert.equals('DEAD-1', again.state.pending!.departedTeacherId);
    });

    suite.test('h4. 已請代課與其他仍待補的位子互不影響（小表多筆）', () => {
        const store = createMemoryKeyValueStore();
        const sub = applyAcademyReplacementChoice(openWithPeople(1), { kind: 'SUBSTITUTE' });
        const vac = [DEAD_1, DEAD_2];
        const t2 = tickState(sub, 2, vac);
        assert.equals('DEAD-2', t2.state.pending!.departedTeacherId, '第二位仍會跳');
        const deferred = applyAcademyReplacementChoice(t2.state, { kind: 'DEFER' });
        assert.equals(ACADEMY_SUBSTITUTED_MARK, deferred.deferrals['DEAD-1'], '第一位仍是已請代課');
        assert.equals(2 + ACADEMY_DEFER_ROUNDS, deferred.deferrals['DEAD-2'], '第二位延期');
        assert.isTrue(hasAcademyPendingBadge(deferred), '第二位延期才亮紅點');

        const restored = reloadAfterWrite(deferred, store);
        assert.equals('DEAD-2', deriveAcademyReplacementQueue(restored, vac).join(','), '待補只剩延期中的第二位');

        const t6 = tickState(restored, 2 + ACADEMY_DEFER_ROUNDS, vac);
        assert.equals('REMINDER', t6.event!.kind);
        assert.equals('DEAD-2', t6.event!.departedTeacherId, '到期提醒的是第二位');
        assert.equals(ACADEMY_SUBSTITUTED_MARK, t6.state.deferrals['DEAD-1'], '提醒第二位不動第一位記錄');
        assert.isFalse(t6.state.pending!.departedTeacherId === 'DEAD-1', '已請代課的第一位不跳');
        const done = applyAcademyReplacementChoice(t6.state, { kind: 'PICK', teacherId: 'G-8' });
        // 第二位結案後已補上，空位清單只剩第一位（已請代課）
        const t7 = tickState(done, 2 + ACADEMY_DEFER_ROUNDS + 1, [DEAD_1]);
        assert.equals(null, t7.state.pending, '第二位結案後無告示');
        assert.lengthEquals(0, deriveAcademyReplacementQueue(t7.state, [DEAD_1]), '待補不含已請代課位子');
        assert.isFalse(hasAcademyPendingBadge(t7.state), '只剩已請代課，紅點不亮');
    });

    suite.test('h5. 壞資料含已請代課值時當作沒有記錄，不丟例外，位子可照常跳', () => {
        const bad = ['{"DEAD-1":-1.5}', '{"DEAD-1":"-1"}', '{"":-1}', '{"DEAD-1":-1,"X":null}', '{not json'];
        for (const raw of bad) {
            const store = createMemoryKeyValueStore();
            store.set(ACADEMY_REPLACEMENT_DEFERRED_KEY, raw);
            let r!: AcademyReplacementFlowState;
            assert.doesNotThrow(() => {
                r = createAcademyReplacementFlowState(1, readAcademyDeferrals(store));
            }, `讀 ${raw} 不應丟例外`);
            assert.lengthEquals(0, depsIds(r), `壞資料 ${raw} 當沒有記錄`);
            assert.isFalse(hasAcademyPendingBadge(r), `壞資料 ${raw} 不亮紅點`);
            const t = tickState(r, 2, [DEAD_1]);
            assert.equals('DEAD-1', t.state.pending!.departedTeacherId, `壞資料 ${raw} 位子照常跳`);
        }
    });

    return suite;
}

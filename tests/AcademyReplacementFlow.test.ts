/**
 * 學府先生補位流程測試（AcademyReplacementFlow / AcademyReplacementStore）。
 * 涵蓋：老死觸發一次、其他原因不觸發、代課中（SUBSTITUTE_HINT）、applyChoice 三種選擇、
 * 延期 4 回合後提醒一次、之後只剩 pendingBadge、延期本機存讀（壞資料當沒有）、
 * 開蒙資料變動不影響學府延期（不同 key）。純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import type { ReplacementCandidateInput } from '../assets/scripts/core/systems/nurture/AcademyReplacementTeacher';
import {
    ACADEMY_DEFER_ROUNDS,
    SUBSTITUTE_HINT_CODE,
    SUBSTITUTE_NAME_FALLBACK,
    SUBSTITUTE_NAME_KEY,
    applyAcademyReplacementChoice,
    createAcademyReplacementFlowState,
    tickAcademyReplacementRound,
    triggerAcademyDeparture,
    type AcademyDepartureInput,
    type AcademyDepartureReason,
    type AcademyReplacementFlowState,
    type ReplacementDeferral,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementFlow';
import {
    ACADEMY_REPLACEMENT_DEFERRED_KEY,
    createMemoryKeyValueStore,
    parseAcademyDeferral,
    readAcademyDeferral,
    writeAcademyDeferral,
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

/** 老死觸發一位先生（有人選） */
function openWithPeople(round = 1): AcademyReplacementFlowState {
    return triggerAcademyDeparture(
        createAcademyReplacementFlowState(round),
        departure('DEAD-1', [gacha('G-1'), retired('R-1', 60)]),
    );
}

/** 老死觸發一位先生（沒有人選 → 代課中） */
function substitutingNoPeople(round = 1): AcademyReplacementFlowState {
    return triggerAcademyDeparture(
        createAcademyReplacementFlowState(round),
        departure('DEAD-2', [active('A-1'), gacha('G-9', true)]),
    );
}

function deferralOf(state: AcademyReplacementFlowState): ReplacementDeferral {
    if (state.deferral === null) throw new Error('應有延期紀錄');
    return state.deferral;
}

/** 模擬開蒙的本機資料（與學府 key 分開） */
const KAIMENG_SIM_KEYS: ReadonlyArray<string> = [SHARED_BASE_SAVE_KEYS.lineage, 'kaimeng_observer_clock_v1'];

export function createAcademyReplacementFlowSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementFlow 學府先生補位 (老死觸發、代課、延期)');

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

    suite.test('a4. 單一補位槽：未結案（OPEN 或代課中）時第二位不另開，也不記入 triggeredIds', () => {
        const s1 = openWithPeople();
        const s2 = triggerAcademyDeparture(s1, departure('DEAD-2', [gacha('G-8')]));
        assert.isTrue(s2 === s1, 'OPEN 時不另開');
        const s3 = applyAcademyReplacementChoice(s1, { kind: 'SUBSTITUTE' });
        const s4 = triggerAcademyDeparture(s3, departure('DEAD-2', [gacha('G-8')]));
        assert.isTrue(s4 === s3, '代課中時也不另開');
        assert.lengthEquals(1, s4.triggeredIds);
    });

    suite.test('a5. 第一位結案（PICK）後，第二位老死可以觸發', () => {
        const s1 = applyAcademyReplacementChoice(openWithPeople(), { kind: 'PICK', teacherId: 'G-1' });
        const s2 = triggerAcademyDeparture(s1, departure('DEAD-2', [gacha('G-8')]));
        assert.equals('DEAD-2', s2.pending!.departedTeacherId);
        assert.equals('OPEN', s2.pending!.status);
        assert.lengthEquals(2, s2.triggeredIds);
    });

    // ── b. 其他原因不建立狀態 ────────────────────────────────────────

    suite.test('b. 戰死、被俘、投奔、調職、退役皆不建立狀態（回原物件）', () => {
        const reasons: AcademyDepartureReason[] = ['KIA', 'CAPTURED', 'DEFECTED', 'TRANSFERRED', 'RETIRED'];
        const start = createAcademyReplacementFlowState(1);
        for (const reason of reasons) {
            const s = triggerAcademyDeparture(start, departure('DEAD-X', [gacha('G-1')], { reason }));
            assert.isTrue(s === start, `原因 ${reason} 應無變化`);
            assert.equals(null, s.pending, `原因 ${reason} 不應有補位`);
            assert.lengthEquals(0, s.triggeredIds);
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

    suite.test('d1. 請這位來：指定人選在候選內 → FILLED，記下 chosenTeacherId，清除延期', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(), { kind: 'PICK', teacherId: 'R-1' });
        assert.equals('FILLED', s.pending!.status);
        assert.equals('R-1', s.pending!.chosenTeacherId!);
        assert.equals(null, s.deferral);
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

    suite.test('d4. 先請代課：改為代課中，帶 SUBSTITUTE_HINT 與代課先生資訊，清除延期', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(), { kind: 'SUBSTITUTE' });
        const p = s.pending!;
        assert.equals('SUBSTITUTING', p.status);
        assert.equals('SUBSTITUTE_HINT', p.hintCode!);
        assert.equals('學府先生', p.substitute!.nameFallback);
        assert.isFalse(p.substitute!.specialtyBonus);
        assert.equals(null, s.deferral);
    });

    suite.test('d5. 晚點再說：deferredUntilRound = 當前回合 + 4，reminded=false，pendingBadge=false，補位仍 OPEN', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        const d = deferralOf(s);
        assert.equals(10 + ACADEMY_DEFER_ROUNDS, d.deferredUntilRound);
        assert.equals(14, d.deferredUntilRound);
        assert.isFalse(d.reminded);
        assert.isFalse(d.pendingBadge);
        assert.equals('DEAD-1', d.teacherId);
        assert.equals('OPEN', s.pending!.status);
    });

    suite.test('d6. 延期中再次晚點再說 → 依當時回合重算並重置 reminded', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        s = tickAcademyReplacementRound(s, 12).state;
        s = applyAcademyReplacementChoice(s, { kind: 'DEFER' });
        const d = deferralOf(s);
        assert.equals(16, d.deferredUntilRound);
        assert.isFalse(d.reminded);
    });

    suite.test('d7. applyChoice 不修改傳入物件', () => {
        const start = openWithPeople(5);
        const snapshot = JSON.stringify(start);
        applyAcademyReplacementChoice(start, { kind: 'PICK', teacherId: 'G-1' });
        applyAcademyReplacementChoice(start, { kind: 'SUBSTITUTE' });
        applyAcademyReplacementChoice(start, { kind: 'DEFER' });
        assert.equals(snapshot, JSON.stringify(start));
    });

    suite.test('d8. 已 FILLED 或無補位時，任何選擇都回原狀態', () => {
        const filled = applyAcademyReplacementChoice(openWithPeople(), { kind: 'PICK', teacherId: 'G-1' });
        assert.isTrue(applyAcademyReplacementChoice(filled, { kind: 'DEFER' }) === filled);
        assert.isTrue(applyAcademyReplacementChoice(filled, { kind: 'SUBSTITUTE' }) === filled);
        const none = createAcademyReplacementFlowState(1);
        assert.isTrue(applyAcademyReplacementChoice(none, { kind: 'DEFER' }) === none);
    });

    // ── e. 延期提醒 ─────────────────────────────────────────────────

    suite.test('e. 延後 4 回合：未到期不提醒；到期當回合提醒一次（reminded=true、REMINDER 事件）', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        let events = 0;
        for (const r of [11, 12, 13]) {
            const t = tickAcademyReplacementRound(s, r);
            s = t.state;
            if (t.event !== null) events++;
            assert.isFalse(deferralOf(s).reminded, `回合 ${r} 尚未提醒`);
        }
        assert.equals(0, events, '到期前不應有事件');

        const due = tickAcademyReplacementRound(s, 14);
        assert.isDefined(due.event);
        assert.equals('REMINDER', due.event!.kind);
        assert.equals('DEAD-1', due.event!.departedTeacherId);
        assert.isTrue(deferralOf(due.state).reminded);
        assert.isTrue(deferralOf(due.state).pendingBadge);
        s = due.state;
    });

    suite.test('e2. 提醒之後不再跳窗，只剩 pendingBadge（之後回合皆無事件）', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        let reminders = 0;
        for (let r = 11; r <= 30; r++) {
            const t = tickAcademyReplacementRound(s, r);
            s = t.state;
            if (t.event !== null && t.event.kind === 'REMINDER') reminders++;
        }
        assert.equals(1, reminders, '整段期間只提醒一次');
        const d = deferralOf(s);
        assert.isTrue(d.reminded);
        assert.isTrue(d.pendingBadge, '小紅點持續');
        assert.equals('OPEN', s.pending!.status, '延期提醒不結案');
    });

    suite.test('e3. 到期那次 tick 若超過到期回合（跳過回合）仍只提醒一次', () => {
        const s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        const t1 = tickAcademyReplacementRound(s, 20);
        assert.isDefined(t1.event);
        const t2 = tickAcademyReplacementRound(t1.state, 21);
        assert.equals(null, t2.event);
    });

    suite.test('e4. 結案（PICK）後延期不再提醒', () => {
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        s = applyAcademyReplacementChoice(s, { kind: 'PICK', teacherId: 'G-1' });
        const t = tickAcademyReplacementRound(s, 20);
        assert.equals(null, t.event);
        assert.equals(null, t.state.deferral);
    });

    suite.test('e5. 無延期或無補位時 tick 只更新回合，不回事件', () => {
        const none = tickAcademyReplacementRound(createAcademyReplacementFlowState(1), 9);
        assert.equals(9, none.state.round);
        assert.equals(null, none.event);
        const open = tickAcademyReplacementRound(openWithPeople(1), 9);
        assert.equals(null, open.event, '沒有延期不提醒');
        assert.equals(null, open.state.deferral);
    });

    // ── f. 延期存讀（本機，注入式） ─────────────────────────────────

    suite.test('f1. 寫入後讀回一致；寫 null 會移除', () => {
        const store = createMemoryKeyValueStore();
        const d: ReplacementDeferral = { teacherId: 'DEAD-1', deferredUntilRound: 14, reminded: false, pendingBadge: false };
        assert.isTrue(writeAcademyDeferral(store, d));
        assert.equals('academy_replacement_deferred_v1', ACADEMY_REPLACEMENT_DEFERRED_KEY);
        assert.isTrue(store.data.has('academy_replacement_deferred_v1'), '以預設 key 存');
        assert.equals(JSON.stringify(d), store.data.get('academy_replacement_deferred_v1')!, 'JSON 字串存放');
        assert.equals(JSON.stringify(d), JSON.stringify(readAcademyDeferral(store)), '讀回一致');

        assert.isTrue(writeAcademyDeferral(store, null));
        assert.isFalse(store.data.has('academy_replacement_deferred_v1'), 'null 會移除');
        assert.equals(null, readAcademyDeferral(store));
    });

    suite.test('f2. 壞 JSON、非物件、陣列、null 字面 → 當沒有延期，不丟例外', () => {
        const bad = ['{not json', '', 'null', '"x"', '42', '[1,2]', 'true'];
        for (const raw of bad) {
            const store = createMemoryKeyValueStore();
            store.set('academy_replacement_deferred_v1', raw);
            assert.doesNotThrow(() => readAcademyDeferral(store), `讀 ${raw} 不應丟例外`);
            assert.equals(null, readAcademyDeferral(store), `壞資料 ${raw} 應當沒有延期`);
        }
    });

    suite.test('f3. 缺欄位或型別不符 → 當沒有延期', () => {
        const cases: string[] = [
            JSON.stringify({ deferredUntilRound: 14, reminded: false, pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', reminded: false, pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', deferredUntilRound: 14, pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', deferredUntilRound: 14, reminded: false }),
            JSON.stringify({ teacherId: '', deferredUntilRound: 14, reminded: false, pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', deferredUntilRound: '14', reminded: false, pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', deferredUntilRound: 14.5, reminded: false, pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', deferredUntilRound: 14, reminded: 'no', pendingBadge: false }),
            JSON.stringify({ teacherId: 'D', deferredUntilRound: 14, reminded: false, pendingBadge: 1 }),
        ];
        for (const raw of cases) {
            assert.equals(null, parseAcademyDeferral(raw), `應拒收：${raw}`);
        }
        const ok = parseAcademyDeferral(JSON.stringify({ teacherId: 'D', deferredUntilRound: 14, reminded: true, pendingBadge: true }));
        assert.isDefined(ok);
        assert.isTrue(ok!.reminded);
    });

    suite.test('f4. 儲存層讀寫丟例外 → 讀回 null、寫回 false，皆不往外拋', () => {
        const throwing: AcademyReplacementKeyValueStore = {
            get: () => { throw new Error('boom'); },
            set: () => { throw new Error('quota'); },
            remove: () => { throw new Error('boom'); },
        };
        assert.equals(null, readAcademyDeferral(throwing));
        const d: ReplacementDeferral = { teacherId: 'D', deferredUntilRound: 14, reminded: false, pendingBadge: false };
        assert.isFalse(writeAcademyDeferral(throwing, d));
        assert.isFalse(writeAcademyDeferral(throwing, null));
    });

    suite.test('f5. 讀到的紀錄型別正確（數字、布林、字串）', () => {
        const store = createMemoryKeyValueStore();
        writeAcademyDeferral(store, { teacherId: 'DEAD-7', deferredUntilRound: 21, reminded: true, pendingBadge: true });
        const d = readAcademyDeferral(store);
        assert.isDefined(d);
        assert.equals('DEAD-7', d!.teacherId);
        assert.equals(21, d!.deferredUntilRound);
        assert.isTrue(d!.reminded);
        assert.isTrue(d!.pendingBadge);
    });

    // ── g. 開蒙後延期還在 ───────────────────────────────────────────

    suite.test('g. 學府延期 key 與開蒙 key 分開；開蒙資料寫入／清除不影響學府延期讀取', () => {
        const store = createMemoryKeyValueStore();
        const d: ReplacementDeferral = { teacherId: 'DEAD-1', deferredUntilRound: 14, reminded: true, pendingBadge: true };
        assert.isTrue(writeAcademyDeferral(store, d));
        const before = JSON.stringify(readAcademyDeferral(store));
        const rawBefore = store.data.get(ACADEMY_REPLACEMENT_DEFERRED_KEY);

        for (const k of KAIMENG_SIM_KEYS) {
            assert.isTrue(ACADEMY_REPLACEMENT_DEFERRED_KEY !== k, '學府 key 不可與開蒙 key 相同');
        }
        assert.isFalse(ACADEMY_REPLACEMENT_DEFERRED_KEY.includes('kaimeng'), '學府 key 不含開蒙字樣');
        assert.isFalse(ACADEMY_REPLACEMENT_DEFERRED_KEY.includes('lineage'), '學府 key 不含傳承（開蒙所在根鍵）字樣');

        // 模擬開蒙資料變動：寫入、覆寫、清除
        store.set(SHARED_BASE_SAVE_KEYS.lineage, JSON.stringify({ kaimeng: [{ id: 'K-1' }] }));
        store.set('kaimeng_observer_clock_v1', JSON.stringify({ 'K-1': 12 }));
        assert.equals(before, JSON.stringify(readAcademyDeferral(store)), '開蒙寫入後學府延期不變');

        store.set(SHARED_BASE_SAVE_KEYS.lineage, '{"broken');
        store.remove(SHARED_BASE_SAVE_KEYS.lineage);
        store.remove('kaimeng_observer_clock_v1');
        assert.equals(before, JSON.stringify(readAcademyDeferral(store)), '開蒙清除後學府延期仍在');
        assert.equals(rawBefore, store.data.get(ACADEMY_REPLACEMENT_DEFERRED_KEY), '學府 key 原字串不變');

        // 學府延期寫回不碰開蒙 key
        store.set(SHARED_BASE_SAVE_KEYS.lineage, 'KAIMENG_MARK');
        writeAcademyDeferral(store, null);
        assert.equals('KAIMENG_MARK', store.data.get(SHARED_BASE_SAVE_KEYS.lineage)!, '學府清除延期不動開蒙 key');
    });

    suite.test('g2. 開蒙資料變動後仍可從學府延期繼續提醒（端到端）', () => {
        const store = createMemoryKeyValueStore();
        let s = applyAcademyReplacementChoice(openWithPeople(10), { kind: 'DEFER' });
        writeAcademyDeferral(store, s.deferral);

        // 模擬重新進入：開蒙資料被改動
        store.set(SHARED_BASE_SAVE_KEYS.lineage, JSON.stringify({ kaimeng: [] }));
        store.remove('kaimeng_observer_clock_v1');

        // 重新載入學府延期，繼續在第 14 回合提醒
        const restored = createAcademyReplacementFlowState(13, readAcademyDeferral(store));
        assert.isDefined(restored.deferral, '延期應還在');
        const t = tickAcademyReplacementRound({ ...s, deferral: restored.deferral, round: 13 }, 14);
        assert.isDefined(t.event);
        assert.equals('REMINDER', t.event!.kind);
    });

    return suite;
}

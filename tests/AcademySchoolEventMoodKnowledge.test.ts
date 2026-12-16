/**
 * AcademySchoolEventMoodKnowledge — 學府隨機事件的「心情」與「學識點」後果（PROG-2-12273）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    SchoolEventContext,
    SchoolRandomEvent,
    parseSchoolRandomEvents,
    settleSchoolEvent,
} from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { readKnowledgeLedger, readSnapshotKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import eventsJson from '../assets/resources/data/life-school-random-events.json';

const MOOD = ACADEMY_GROWTH_RULES.mood;

const ADMISSION = {
    worldSeed: 'world-school-mood', clanUuid: 'clan-mood', childId: 'child-mood',
    academyId: AcademyId.YINGCHUAN, admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    controlMode: AcademyControlMode.MANUAL, childAge: 16,
};

function ctx(extra: Partial<SchoolEventContext> = {}): SchoolEventContext {
    return { season: 'spring', age: 15, childOrigin: 'biological', doneEventIds: [], mentorBond: {}, stats: {}, ...extra };
}

function event(opt: Record<string, unknown>): SchoolRandomEvent {
    const parsed = parseSchoolRandomEvents({
        events: [{
            id: 'e1',
            trigger: { season: 'any', minAge: 15, maxAge: 18, childOrigin: 'any' },
            title: { 'zh-TW': 't' }, description: { 'zh-TW': 'd' },
            options: [{ id: 'o', label: { 'zh-TW': 'l' }, mentorBondDelta: {}, statDelta: {}, ...opt }],
        }],
    });
    assert.equals(0, parsed.errors.length, parsed.errors.join('；'));
    return parsed.events[0];
}

export function createAcademySchoolEventMoodKnowledgeSuite(): TestSuite {
    const suite = new TestSuite('AcademySchoolEventMoodKnowledge (學府事件心情與學識點)');

    suite.test('心情：加減正確，結果夾在上下限內', () => {
        const up = settleSchoolEvent(event({ moodDelta: 5 }), 'o', ctx({ mood: 50 }));
        assert.equals(55, up.mood);
        assert.equals(5, up.moodApplied);
        const down = settleSchoolEvent(event({ moodDelta: -5 }), 'o', ctx({ mood: 50 }));
        assert.equals(45, down.mood);
        assert.equals(-5, down.moodApplied);
        const cap = settleSchoolEvent(event({ moodDelta: 10 }), 'o', ctx({ mood: MOOD.max - 3 }));
        assert.equals(MOOD.max, cap.mood);
        assert.equals(3, cap.moodApplied, '被上限吃掉的部分不算');
        const floor = settleSchoolEvent(event({ moodDelta: -10 }), 'o', ctx({ mood: MOOD.min + 4 }));
        assert.equals(MOOD.min, floor.mood);
        assert.equals(-4, floor.moodApplied);
    });

    suite.test('心情：缺值用初始值，仍落在五階範圍內', () => {
        const r = settleSchoolEvent(event({ moodDelta: 4 }), 'o', ctx());
        assert.equals(MOOD.initial + 4, r.mood);
        const tiers = MOOD.tiers.map((t) => t.minMood);
        assert.isTrue(r.mood >= Math.min(...tiers) && r.mood <= MOOD.max);
        assert.equals(5, MOOD.tiers.length, '心情五階');
    });

    suite.test('學識點：加減正確，餘額不低於 0', () => {
        const up = settleSchoolEvent(event({ knowledgeDelta: 3 }), 'o', ctx({ knowledgePoints: 4 }));
        assert.equals(7, up.knowledgePoints);
        assert.equals(3, up.knowledgeApplied);
        const down = settleSchoolEvent(event({ knowledgeDelta: -2 }), 'o', ctx({ knowledgePoints: 5 }));
        assert.equals(3, down.knowledgePoints);
        const floor = settleSchoolEvent(event({ knowledgeDelta: -9 }), 'o', ctx({ knowledgePoints: 4 }));
        assert.equals(0, floor.knowledgePoints, '不會變負');
        assert.equals(-4, floor.knowledgeApplied);
        const none = settleSchoolEvent(event({ knowledgeDelta: -3 }), 'o', ctx());
        assert.equals(0, none.knowledgePoints);
        assert.equals(0, none.knowledgeApplied);
    });

    suite.test('舊事件沒有兩個欄位：好感、屬性、完成清單與舊版一致，心情與學識點不變', () => {
        const old = event({ mentorBondDelta: { wu_qi: 5 }, statDelta: { charm: 2 } });
        const r = settleSchoolEvent(old, 'o', ctx({ mood: 70, knowledgePoints: 6, stats: { charm: 10 }, mentorBond: { wu_qi: 1 } }));
        assert.equals(6, r.mentorBond['wu_qi']);
        assert.equals(12, r.stats['charm']);
        assert.equals('e1', r.doneEventIds.join(','));
        assert.equals(70, r.mood);
        assert.equals(0, r.moodApplied);
        assert.equals(6, r.knowledgePoints);
        assert.equals(0, r.knowledgeApplied);
        assert.isTrue(old.options[0].moodDelta === undefined && old.options[0].knowledgeDelta === undefined);
    });

    suite.test('純函式：不改輸入的事件與狀態', () => {
        const ev = event({ moodDelta: 3, knowledgeDelta: 2 });
        const c = ctx({ mood: 50, knowledgePoints: 1, stats: { charm: 1 }, mentorBond: { wu_qi: 1 } });
        const evBefore = JSON.stringify(ev);
        const cBefore = JSON.stringify(c);
        settleSchoolEvent(ev, 'o', c);
        assert.equals(evBefore, JSON.stringify(ev));
        assert.equals(cBefore, JSON.stringify(c));
    });

    suite.test('解析：非整數的心情或學識點會被擋下，事件被略過並回報', () => {
        for (const bad of [{ moodDelta: 1.5 }, { knowledgeDelta: '2' }, { moodDelta: null }]) {
            const parsed = parseSchoolRandomEvents({
                events: [{
                    id: 'bad', trigger: { season: 'any', minAge: 15, maxAge: 18, childOrigin: 'any' },
                    title: { 'zh-TW': 't' }, description: { 'zh-TW': 'd' },
                    options: [{ id: 'o', label: { 'zh-TW': 'l' }, mentorBondDelta: {}, statDelta: {}, ...bad }],
                }],
            });
            assert.equals(0, parsed.events.length);
            assert.equals(1, parsed.errors.length);
        }
    });

    suite.test('資料：補了後果的事件全部通過解析，幅度小（心情 ±6 內、學識點 1～3）', () => {
        const parsed = parseSchoolRandomEvents(eventsJson);
        assert.equals(0, parsed.errors.length, parsed.errors.join('；'));
        let moodCount = 0;
        let knowCount = 0;
        for (const e of parsed.events) {
            for (const o of e.options) {
                if (o.moodDelta !== undefined) {
                    moodCount++;
                    assert.isTrue(Math.abs(o.moodDelta) >= 1 && Math.abs(o.moodDelta) <= 6, `${e.id}/${o.id} 心情 ${o.moodDelta}`);
                }
                if (o.knowledgeDelta !== undefined) {
                    knowCount++;
                    assert.isTrue(o.knowledgeDelta >= 1 && o.knowledgeDelta <= 3, `${e.id}/${o.id} 學識點 ${o.knowledgeDelta}`);
                }
            }
        }
        assert.isTrue(moodCount >= 10 && knowCount >= 5, `心情 ${moodCount} 筆、學識點 ${knowCount} 筆`);
    });

    suite.test('接線：選項寫回心情與學識點帳本；舊事件不動這兩個欄位；存檔往返相容', () => {
        const base = createAcademySnapshot(ADMISSION);
        const pendingOf = (eventId: string, optionIds: string[]): AcademyStateSnapshot => ({
            ...JSON.parse(JSON.stringify(base)), mood: 50,
            pendingInterrupt: 'SCHOOL_EVENT', schoolEventPending: eventId, interruptOptions: optionIds,
        });
        // school_rnd_24 group_study：心情 +2、學識點 +2
        const pending = pendingOf('school_rnd_24', ['all_night', 'group_study', 'trust_luck']);
        const before = readSnapshotKnowledgeLedger(pending).balance;
        const frozen = JSON.stringify(pending);
        const next = resolveAcademyAction(pending, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'group_study' });
        assert.equals(frozen, JSON.stringify(pending), '輸入快照不被改動');
        assert.equals(52, next.mood);
        assert.equals(before + 2, readSnapshotKnowledgeLedger(next).balance);
        assert.equals(true, next.academyPointsMigrated);
        const roundTrip = JSON.parse(JSON.stringify(next));
        assert.equals(52, roundTrip.mood);
        assert.equals(before + 2, readKnowledgeLedger(roundTrip.knowledgeLedger).balance);
        // 心情下限：選項 -5 但心情只剩 2，結果停在下限
        const low = { ...pendingOf('school_rnd_24', ['all_night']), mood: 2 };
        assert.equals(MOOD.min, resolveAcademyAction(low, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'all_night' }).mood);
        // 舊事件（school_rnd_01 沒有兩種後果）＋舊存檔（沒有 mood 與帳本欄位）：兩個欄位仍缺值
        const legacy = pendingOf('school_rnd_01', ['try_lift', 'ask_form']) as unknown as Record<string, unknown>;
        delete legacy.mood;
        delete legacy.knowledgeLedger;
        const after = resolveAcademyAction(legacy as unknown as AcademyStateSnapshot, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'try_lift' });
        assert.isTrue(after.mood === undefined, '舊事件不會憑空寫入心情');
        assert.isTrue(after.knowledgeLedger === undefined, '舊事件不會憑空建立帳本');
    });

    return suite;
}

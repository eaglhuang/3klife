/**
 * AcademyOutingLinkage.test.ts — 出遊事件的勁敵互動與連鎖段推進（PROG-2-11963）。
 */
import { assert, TestSuite } from './TestRunner';
import { settleOutingLinkage, ACADEMY_OUTING_LINKAGE_RULES } from '../assets/scripts/core/systems/nurture/AcademyOutingLinkage';
import outingEvents from '../assets/resources/data/academy-outing-events.json';

export function createAcademyOutingLinkageSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingLinkage (出遊勁敵互動與連鎖推進)');

    suite.test('同學府勁敵：敵意 +1、好感不變、相遇次數 +1', () => {
        const r = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0 });
        assert.equals('ACAD_YINGCHUAN', r.rivalSchoolId);
        assert.equals(1, r.hostilityDelta);
        assert.equals(0, r.bondDelta);
        assert.equals(1, r.rivalRecords.ACAD_YINGCHUAN.meetCount);
        assert.equals(1, r.rivalRecords.ACAD_YINGCHUAN.hostility);
    });

    suite.test('別間學府勁敵：好感 +1、敵意不變', () => {
        const r = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_JIANGDONG', seasonIndex: 0 });
        assert.equals(1, r.bondDelta);
        assert.equals(0, r.hostilityDelta);
        assert.equals(1, r.rivalRecords.ACAD_YINGCHUAN.bond);
    });

    suite.test('累計與上限：連遇多次夾在 max，次數照算，不改傳入物件', () => {
        const max = ACADEMY_OUTING_LINKAGE_RULES.rivalMeet.max;
        const start = { ACAD_YINGCHUAN: { bond: 0, hostility: max, meetCount: 3 } };
        const snapshot = JSON.stringify(start);
        const r = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0, rivalRecords: start });
        assert.equals(max, r.rivalRecords.ACAD_YINGCHUAN.hostility);
        assert.equals(0, r.hostilityDelta);
        assert.equals(4, r.rivalRecords.ACAD_YINGCHUAN.meetCount);
        assert.equals(snapshot, JSON.stringify(start));
    });

    suite.test('連鎖段：季節符合且可觸發就推進並記入已觸發清單', () => {
        const r = settleOutingLinkage({ eventId: 'spring_12', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0 });
        assert.equals('CAT_1', r.chainSegmentId);
        assert.equals(1, r.chainTriggered.length);
        assert.equals('CAT_1', r.chainTriggered[0].segmentId);
        assert.equals(0, r.chainTriggered[0].seasonIndex);
    });

    suite.test('連鎖段：已觸發過或季節不符就不推進', () => {
        const done = settleOutingLinkage({
            eventId: 'spring_12', playerSchoolId: 'X', seasonIndex: 0,
            chainTriggered: [{ segmentId: 'CAT_1', seasonIndex: 0 }],
        });
        assert.equals(null, done.chainSegmentId);
        assert.equals(1, done.chainTriggered.length);
        const wrong = settleOutingLinkage({ eventId: 'spring_12', playerSchoolId: 'X', seasonIndex: 1 });
        assert.equals(null, wrong.chainSegmentId);
        assert.equals(0, wrong.chainTriggered.length);
    });

    suite.test('資料完整：每則帶欄位的事件都能結算出對應結果', () => {
        let n = 0;
        for (const e of outingEvents.outingEvents as unknown as { id: string; season: string; rivalSchoolId?: string; triggersChainSegmentId?: string }[]) {
            if (!e.rivalSchoolId && !e.triggersChainSegmentId) continue;
            n += 1;
            const seasonIndex = outingEvents.seasons.indexOf(e.season);
            const r = settleOutingLinkage({ eventId: e.id, playerSchoolId: 'NONE', seasonIndex });
            if (e.rivalSchoolId) assert.equals(e.rivalSchoolId, r.rivalSchoolId, `${e.id} 勁敵`);
            if (e.triggersChainSegmentId) assert.equals(e.triggersChainSegmentId, r.chainSegmentId, `${e.id} 連鎖`);
        }
        assert.isTrue(n >= 4, `至少 4 則互動事件，目前 ${n}`);
    });

    suite.test('不帶欄位或不存在的事件：原樣回傳', () => {
        const base = { ACAD_YINGCHUAN: { bond: 2, hostility: 1, meetCount: 1 } };
        for (const id of ['spring_01', 'no_such_event']) {
            const r = settleOutingLinkage({ eventId: id, playerSchoolId: 'X', seasonIndex: 0, rivalRecords: base });
            assert.equals(null, r.rivalSchoolId);
            assert.equals(null, r.chainSegmentId);
            assert.equals(JSON.stringify(base), JSON.stringify(r.rivalRecords));
        }
    });

    return suite;
}

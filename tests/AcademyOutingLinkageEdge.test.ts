/**
 * AcademyOutingLinkageEdge.test.ts — settleOutingLinkage 邊界條件（PROG-2-12031，接續 PROG-2-11963 / #4158）。
 *
 * 涵蓋：勁敵紀錄為空、連鎖段資料與目錄對不上、同一回合連續出遊兩次、舊存檔 rivalRecords 為 undefined。
 * 純邏輯測試，不接畫面。
 */
import { assert, TestSuite } from './TestRunner';
import { settleOutingLinkage } from '../assets/scripts/core/systems/nurture/AcademyOutingLinkage';
import { getAcademyEventChains } from '../assets/scripts/core/systems/nurture/AcademyEventChain';
import outingEvents from '../assets/resources/data/academy-outing-events.json';

interface OutingEventRow {
    id: string;
    season: string;
    rivalSchoolId?: string;
    triggersChainSegmentId?: string;
}

const EVENT_ROWS = outingEvents.outingEvents as unknown as OutingEventRow[];

export function createAcademyOutingLinkageEdgeSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingLinkage 邊界 (PROG-2-12031)');

    suite.test('勁敵紀錄是空的（{}）：同學府與別學府各自從零建立紀錄', () => {
        const same = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0, rivalRecords: {} });
        assert.equals(1, same.rivalRecords.ACAD_YINGCHUAN.hostility);
        assert.equals(0, same.rivalRecords.ACAD_YINGCHUAN.bond);
        assert.equals(1, same.rivalRecords.ACAD_YINGCHUAN.meetCount);
        assert.equals(1, same.hostilityDelta);
        assert.equals(0, same.bondDelta);

        const other = settleOutingLinkage({ eventId: 'summer_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 1, rivalRecords: {} });
        assert.equals('ACAD_JIANGDONG', other.rivalSchoolId);
        assert.equals(1, other.rivalRecords.ACAD_JIANGDONG.bond);
        assert.equals(0, other.rivalRecords.ACAD_JIANGDONG.hostility);
        assert.equals(1, other.rivalRecords.ACAD_JIANGDONG.meetCount);
        assert.equals(1, other.bondDelta);
        assert.equals(0, other.hostilityDelta);
    });

    suite.test('連鎖段目錄與出遊事件對得上：每個 triggersChainSegmentId 都存在、且季節相符', () => {
        const segments = new Map<string, { season: number }>();
        for (const chain of getAcademyEventChains()) {
            for (const seg of chain.segments) segments.set(seg.id, { season: seg.season });
        }
        const seasons = (outingEvents as unknown as { seasons: string[] }).seasons;
        let checked = 0;
        for (const e of EVENT_ROWS) {
            if (!e.triggersChainSegmentId) continue;
            checked += 1;
            const seg = segments.get(e.triggersChainSegmentId);
            assert.isTrue(seg !== undefined, `${e.id} 指向的連鎖段 ${e.triggersChainSegmentId} 不存在於 academy-event-chains.json`);
            assert.equals(seasons.indexOf(e.season), seg!.season, `${e.id} 季節與連鎖段 ${e.triggersChainSegmentId} 的季節不符`);
        }
        assert.isTrue(checked >= 2, `至少 2 則帶連鎖段的出遊事件，目前 ${checked}`);
    });

    suite.test('連鎖段不可觸發（已在本季觸發過）時：不推進、清單不重複、segmentId 為 null', () => {
        const first = settleOutingLinkage({ eventId: 'spring_12', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0 });
        assert.equals('CAT_1', first.chainSegmentId);
        const second = settleOutingLinkage({
            eventId: 'spring_12',
            playerSchoolId: 'ACAD_YINGCHUAN',
            seasonIndex: 0,
            chainTriggered: first.chainTriggered,
        });
        assert.equals(null, second.chainSegmentId);
        assert.equals(1, second.chainTriggered.length);
    });

    suite.test('同一回合連續出遊兩次：勁敵相遇次數累加、連鎖段只推進一次', () => {
        const a = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0 });
        const b = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0, rivalRecords: a.rivalRecords });
        assert.equals(2, b.rivalRecords.ACAD_YINGCHUAN.meetCount);
        assert.equals(2, b.rivalRecords.ACAD_YINGCHUAN.hostility);
        assert.equals(1, b.hostilityDelta);

        const c = settleOutingLinkage({ eventId: 'spring_12', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0 });
        const d = settleOutingLinkage({ eventId: 'spring_12', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0, chainTriggered: c.chainTriggered });
        assert.equals(null, d.chainSegmentId);
        assert.equals(1, d.chainTriggered.length);
    });

    suite.test('同一回合連續出遊：傳入的已觸發清單與紀錄物件都不被改寫', () => {
        const triggered = [{ segmentId: 'CAT_1', seasonIndex: 0 }];
        const records = { ACAD_YINGCHUAN: { bond: 0, hostility: 1, meetCount: 1 } };
        const before = JSON.stringify({ triggered, records });
        settleOutingLinkage({ eventId: 'spring_12', playerSchoolId: 'X', seasonIndex: 0, chainTriggered: triggered, rivalRecords: records });
        settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0, rivalRecords: records });
        assert.equals(before, JSON.stringify({ triggered, records }));
    });

    suite.test('舊存檔：rivalRecords 與 chainTriggered 皆為 undefined 時仍可結算', () => {
        const rival = settleOutingLinkage({ eventId: 'spring_11', playerSchoolId: 'ACAD_YINGCHUAN', seasonIndex: 0, rivalRecords: undefined });
        assert.equals(1, rival.rivalRecords.ACAD_YINGCHUAN.hostility);
        assert.equals(1, rival.rivalRecords.ACAD_YINGCHUAN.meetCount);

        const chain = settleOutingLinkage({
            eventId: 'spring_12',
            playerSchoolId: 'ACAD_YINGCHUAN',
            seasonIndex: 0,
            rivalRecords: undefined,
            chainTriggered: undefined,
            seasonEventDoneIds: undefined,
        });
        assert.equals('CAT_1', chain.chainSegmentId);
        assert.equals(1, chain.chainTriggered.length);
        assert.equals(null, chain.rivalSchoolId);
        assert.equals(0, Object.keys(chain.rivalRecords).length);
    });

    return suite;
}

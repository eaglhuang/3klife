import { adoptOrphan, type OrphanEventPayload } from '../assets/scripts/core/systems/OrphanAdoptionModel';
import { TestSuite, assert } from './TestRunner';

export function createOrphanAdoptionModelSuite(): TestSuite {
    const suite = new TestSuite('OrphanAdoptionModel');

    const sampleEvent: OrphanEventPayload = {
        eventId: 'orphan_opening_01',
        gender: 'male',
        appearanceId: 'youth_m_02',
        initialAge: 5,
    };

    suite.test('孤兒入家跟家主姓，全名 2～4 字且無家學奧義', () => {
        const roster = new Set(['趙雲', '張飛']);
        const res = adoptOrphan('orphan_1', '趙', '小機', roster, sampleEvent);
        assert.isTrue(res.ok, '應收容成功');
        if (res.ok) {
            assert.equals(res.orphan.surname, '趙');
            assert.equals(res.orphan.fullName, '趙小機');
            assert.equals(res.orphan.hasFamilyArt, false);
            assert.equals(res.orphan.ritualDone, false);
        }
    });

    suite.test('孤兒取名不可與名冊重名，且全名需 2～4 字', () => {
        const roster = new Set(['趙雲']);
        const dup = adoptOrphan('orphan_2', '趙', '雲', roster, sampleEvent);
        assert.isFalse(dup.ok);
        if (!dup.ok) assert.equals(dup.reason, 'DUPLICATE_NAME');

        const tooLong = adoptOrphan('orphan_3', '諸葛', '小孔明', roster, sampleEvent);
        assert.isFalse(tooLong.ok);
        if (!tooLong.ok) assert.equals(tooLong.reason, 'INVALID_NAME_LENGTH');
    });

    suite.run();
    return suite;
}

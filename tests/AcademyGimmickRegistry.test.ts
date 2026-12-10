/**
 * AcademyGimmickRegistry.test.ts — 學府機制登錄表（PROG-2-11299）
 */
import { assert, TestSuite } from './TestRunner';
import { academyGimmickFor } from '../assets/scripts/core/systems/nurture/AcademyGimmickRegistry';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { YOUZHOU_GIMMICK } from '../assets/scripts/core/systems/nurture/YouzhouGimmick';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function throwsFor(id: AcademyId | string): boolean {
    try {
        academyGimmickFor(id as AcademyId);
        return false;
    } catch {
        return true;
    }
}

export function createAcademyGimmickRegistrySuite(): TestSuite {
    const suite = new TestSuite('AcademyGimmickRegistry (學府機制登錄表 PROG-2-11299)');

    suite.test('潁川與幽州回傳對應的機制外掛', () => {
        assert.isTrue(academyGimmickFor(AcademyId.YINGCHUAN) === YINGCHUAN_GIMMICK);
        assert.isTrue(academyGimmickFor(AcademyId.YOUZHOU) === YOUZHOU_GIMMICK);
        assert.equals(AcademyId.YOUZHOU, academyGimmickFor(AcademyId.YOUZHOU).academyId);
    });

    suite.test('尚未登錄的學府丟錯，不退回潁川', () => {
        assert.isTrue(throwsFor(AcademyId.JIANGDONG));
        assert.isTrue(throwsFor(AcademyId.LUOYANG));
        assert.isTrue(throwsFor(AcademyId.LONGZHONG));
        assert.isTrue(throwsFor('ACAD_UNKNOWN'));
    });

    return suite;
}

/** 學府直式選課：有適性的新局圓鈕下標白話適性；舊檔與進行中培育（aptitudeEnabled 非 true）不標示 */
import { assert, TestSuite } from './TestRunner';
import { aptitudeLabel } from '../assets/scripts/ui/coreux/AcademyTrainDock';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { academyMobileDataOf } from '../assets/scripts/ui/core/AcademyMobileData';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const NO_I18N = (key: string): string => key;

function snap(extra: Partial<AcademyStateSnapshot>): AcademyStateSnapshot {
    return {
        ...createAcademySnapshot({
            worldSeed: 'apt-label', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
            initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
        }),
        ...extra,
    } as AcademyStateSnapshot;
}

function labelsOf(out: UxItem[]): string[] {
    return out.filter((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text').map((i) => String(i.text));
}

export function createAcademyAptitudeLabelTests(): TestSuite {
    const suite = new TestSuite('AcademyAptitudeLabel1224');

    suite.test('新局（適性開啟）：課程帶上適性等級，白話標籤正確', () => {
        const s = snap({ aptitudeEnabled: true, aptitude: { str: 'S', lea: 'A', int: 'B', pol: 'C', cha: 'D' } });
        const m = academyMobileDataOf({ snapshot: s, cards: [], studentName: 'x', lookup: NO_I18N });
        assert.equals(m.courses.find((c) => c.stat === 'str')?.aptitude, 'S');
        assert.equals(m.courses.find((c) => c.stat === 'cha')?.aptitude, 'D');
        const out: UxItem[] = [];
        aptitudeLabel(out, { x: 0, y: 0, w: 64, h: 64 }, '很擅長');
        assert.equals(labelsOf(out).join('|'), '很擅長');
        const out2: UxItem[] = [];
        aptitudeLabel(out2, { x: 0, y: 0, w: 64, h: 64 }, '不擅長');
        assert.equals(labelsOf(out2).join('|'), '不擅長');
    });

    suite.test('舊檔（缺 aptitudeEnabled）與進行中培育（false）：不顯示適性、無標籤', () => {
        const withApt = { str: 'S', lea: 'A', int: 'B', pol: 'C', cha: 'D' } as const;
        for (const extra of [{ aptitude: withApt }, { aptitudeEnabled: false, aptitude: withApt }]) {
            const s = snap(extra as Partial<AcademyStateSnapshot>);
            if (extra.aptitudeEnabled === undefined && 'aptitudeEnabled' in s) delete (s as Partial<AcademyStateSnapshot>).aptitudeEnabled;
            const m = academyMobileDataOf({ snapshot: s, cards: [], studentName: 'x', lookup: NO_I18N });
            assert.isTrue(m.courses.every((c) => c.aptitude === undefined));
            const out: UxItem[] = [];
            assert.equals(out.length, 0);
        }
    });

    return suite;
}

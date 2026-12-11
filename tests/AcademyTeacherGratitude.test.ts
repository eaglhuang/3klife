/**
 * AcademyTeacherGratitude.test.ts — 結業師恩（羈絆最高教官）挑選、存檔欄位與遷移、道場轉接測試。
 */
import { TestSuite, assert } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';
import { pickTeacherGratitude, readTeacherGratitude } from '../assets/scripts/core/systems/nurture/AcademyTeacherGratitude';
import { settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { ACADEMY_YEARS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { GameAcademySaveStore, normalizeAcademyRecord, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { buildLineageAcademyInput } from '../assets/scripts/core/systems/LineageAcademyBridge';

const CHILD = { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
const TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'normal' } as unknown as GameTimeState;

function snap(): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'gratitude-test', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { str: 150, lea: 150, int: 150, pol: 150, cha: 150 }, controlMode: AcademyControlMode.MANUAL,
    });
    let t = s;
    for (let i = 0; i < 6; i++) t = tallyYearTrain(t, 'str');
    t = tallyYearRing(t, 'str');
    return { ...t, learnedTactics: ['TAC_A'], learnedTraits: ['TRT_A'] };
}

function memoryPort(initial: PersistedAcademyRecord | null = null): AcademyRecordPort & { current: PersistedAcademyRecord | null } {
    const port = {
        current: initial,
        getAcademyRecord() { return this.current; },
        setAcademyRecord(r: PersistedAcademyRecord | null) { this.current = r; },
        gameTime: TIME,
    };
    return port;
}

export function createAcademyTeacherGratitudeSuite(): TestSuite {
    const suite = new TestSuite('AcademyTeacherGratitude (結業師恩)');

    suite.test('挑選羈絆最高的教官；同分取 mentorId 較小者；全為 0 或無教官回傳 null', () => {
        const top = pickTeacherGratitude([{ mentorId: 'm1', bond: 60 }, { mentorId: 'm2', bond: 80 }, { mentorId: 'm3', bond: 70 }]);
        assert.equals('m2', top?.mentorId as string);
        assert.equals(80, top?.bond as number);
        const tie = pickTeacherGratitude([{ mentorId: 'b', bond: 50 }, { mentorId: 'a', bond: 50 }]);
        assert.equals('a', tie?.mentorId as string);
        assert.equals(null, pickTeacherGratitude([{ mentorId: 'x', bond: 0 }]));
        assert.equals(null, pickTeacherGratitude([]));
    });

    suite.test('readTeacherGratitude：缺值、壞值回傳 null，合法值原樣還原（羈絆夾在 0～100）', () => {
        assert.equals(null, readTeacherGratitude(undefined));
        assert.equals(null, readTeacherGratitude({ mentorId: '', bond: 10 }));
        assert.equals(null, readTeacherGratitude({ mentorId: 'm1', bond: 0 }));
        const ok = readTeacherGratitude({ mentorId: 'm1', bond: 250 });
        assert.equals('m1', ok?.mentorId as string);
        assert.equals(100, ok?.bond as number);
    });

    suite.test('結算結果帶出師恩：羈絆最高的教官', () => {
        const r = settleAcademyGraduation(CHILD, snap(), {
            year: ACADEMY_YEARS,
            prayerMentors: [],
            mentorBonds: { m1: 60, m2: 85 },
        });
        assert.equals('m2', r.teacherGratitude?.mentorId as string);
        assert.equals(85, r.teacherGratitude?.bond as number);
    });

    suite.test('存檔：寫入師恩後可讀回；後續寫入未帶欄位時沿用既有值', () => {
        const port = memoryPort();
        const store = new GameAcademySaveStore(port);
        store.write({ committed: snap(), before: null, action: null, acknowledged: true, teacherGratitude: { mentorId: 'm2', bond: 85 } });
        assert.equals('m2', store.read()?.teacherGratitude?.mentorId as string);
        store.write({ committed: snap(), before: null, action: null, acknowledged: true });
        assert.equals(85, store.read()?.teacherGratitude?.bond as number);
    });

    suite.test('遷移：舊存檔缺師恩欄位讀回 null（預設為空），不影響紀錄其他內容', () => {
        const old = {
            committed: snap(), before: null, action: null, acknowledged: true, frozenGameTime: TIME,
        };
        const normalized = normalizeAcademyRecord(old, TIME);
        assert.isTrue(normalized !== null);
        assert.equals(null, normalized?.teacherGratitude as null);
        assert.isTrue(normalized?.committed.childId === 'k');
    });

    suite.test('道場轉接：師恩進輸入並啟動；沒有師恩時維持空輸入', () => {
        const r = buildLineageAcademyInput({ teacherGratitude: { mentorId: 'm2', bond: 85 } });
        assert.isTrue(r.active);
        assert.equals('m2', r.teacherGratitude?.mentorId as string);
        const none = buildLineageAcademyInput({ general: { id: 'g' } });
        assert.isFalse(none.active);
        assert.equals(null, none.teacherGratitude);
    });

    return suite;
}

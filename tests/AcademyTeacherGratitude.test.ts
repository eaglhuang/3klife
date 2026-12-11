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
import { normalizeAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { BOND_HARD_MAX, computeMentorGratitude } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import { migrateAcademyTeacherGratitude, migratePlayerSaveRaw } from '../assets/scripts/core/storage/PlayerSaveMigrations';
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

    suite.test('師恩羈絆上限與教官羈絆共用同一常數', () => {
        assert.equals(BOND_HARD_MAX, readTeacherGratitude({ mentorId: 'm1', bond: 9999 })?.bond as number);
        assert.equals(BOND_HARD_MAX, pickTeacherGratitude([{ mentorId: 'm1', bond: 9999 }])?.bond as number);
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

    suite.test('結業清掉學府紀錄之後，師恩還在武將身上（含存檔讀回）', async () => {
        const adapter = new MemoryStorageAdapter();
        const make = (): GameSession => {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
            session.setSaveService(new PlayerSaveService(adapter));
            session.setRandomSource(() => 0.4);
            return session;
        };
        const graduated = {
            ...snap(), graduated: true, yearTrainByStat: {},
            mentorGratitude: computeMentorGratitude({ m1: 60, m2: 85 }),
        } as unknown as AcademyStateSnapshot;
        const first = make();
        first.setAcademyRecord(normalizeAcademyRecord({ committed: graduated, before: null, action: null, acknowledged: true, frozenGameTime: TIME }, TIME));
        assert.isTrue(first.academyRecord !== null);
        assert.isTrue((await first.graduateFromAcademy('k', graduated)) !== null);
        // 學府紀錄已清
        assert.equals(null, first.academyRecord);
        const g = first.roster.find((x) => x.id === 'k')!;
        assert.equals('m2', g.academyTeacherGratitude?.mentorId as string);
        assert.equals(85, g.academyTeacherGratitude?.bond as number);
        // 重新讀檔後仍在，且學府紀錄仍是空的
        const second = make();
        assert.isTrue(await second.load());
        assert.equals(null, second.academyRecord);
        assert.equals('m2', second.roster.find((x) => x.id === 'k')!.academyTeacherGratitude?.mentorId as string);
        // 道場轉接讀得到
        const input = buildLineageAcademyInput({ general: second.roster.find((x) => x.id === 'k') });
        assert.equals('m2', input.teacherGratitude?.mentorId as string);
    });

    suite.test('遷移：舊存檔學府紀錄裡的師恩搬到武將身上；武將已有師恩不覆蓋；冪等', () => {
        const oldSave = {
            saveVersion: '1.1.0',
            roster: [{ id: 'k', name: '少主' }, { id: 'z', name: '路人' }],
            academy: { committed: { childId: 'k' }, before: null, action: null, acknowledged: true, teacherGratitude: { mentorId: 'm2', bond: 85 } },
        };
        const migrated = migrateAcademyTeacherGratitude(oldSave);
        assert.isFalse('teacherGratitude' in (migrated.academy as Record<string, unknown>));
        const roster = migrated.roster as Array<Record<string, any>>;
        assert.equals('m2', roster[0].academyTeacherGratitude.mentorId as string);
        assert.equals(85, roster[0].academyTeacherGratitude.bond as number);
        assert.isTrue(roster[1].academyTeacherGratitude === undefined);
        // 冪等
        const again = migrateAcademyTeacherGratitude(migrated);
        assert.equals(JSON.stringify(migrated), JSON.stringify(again));
        // 武將已有師恩：不覆蓋
        const keep = migrateAcademyTeacherGratitude({
            roster: [{ id: 'k', academyTeacherGratitude: { mentorId: 'm9', bond: 70 } }],
            academy: { committed: { childId: 'k' }, teacherGratitude: { mentorId: 'm2', bond: 85 } },
        });
        assert.equals('m9', (keep.roster as Array<Record<string, any>>)[0].academyTeacherGratitude.mentorId as string);
        // 經總入口 migratePlayerSaveRaw 也會搬
        const viaEntry = migratePlayerSaveRaw({ ...oldSave, academy: { ...oldSave.academy } } as Record<string, unknown>);
        assert.equals('m2', (viaEntry.roster as Array<Record<string, any>>)[0].academyTeacherGratitude.mentorId as string);
        // 學府紀錄正規化後不再帶師恩欄位
        const normalized = normalizeAcademyRecord({ committed: snap(), before: null, action: null, acknowledged: true, frozenGameTime: TIME, teacherGratitude: { mentorId: 'm2', bond: 85 } }, TIME);
        assert.isFalse('teacherGratitude' in (normalized as unknown as Record<string, unknown>));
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

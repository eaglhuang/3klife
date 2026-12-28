/**
 * 學府先生補位純函式測試（AcademyReplacementTeacher）。
 * 涵蓋：轉蛋教官卡（不因年齡觸發、kind 標記）、退役教官 elder 門檻（55，取自 GeneralAging）、
 * 3 位上限與排序、無人選（NO_CANDIDATE）、現役武將不列入、同 id 去重、離任者本人不重列、純函式不改輸入。
 * 純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import {
    pickAcademyReplacementTeachers,
    type AcademyReplacementInput,
    type ReplacementCandidateInput,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementTeacher';
import { LIFE_GROWTH_STAGE_STARTS } from '../assets/scripts/core/systems/GeneralAging';

function gacha(id: string, isTeachingNow = false): ReplacementCandidateInput {
    return { id, kind: 'gacha_card', isTeachingNow };
}

function retired(id: string, age: number, isTeachingNow = false): ReplacementCandidateInput {
    return { id, kind: 'retired_general', isTeachingNow, age, specialty: '文' };
}

function active(id: string): ReplacementCandidateInput {
    return { id, kind: 'active_general', isTeachingNow: false };
}

function run(candidates: ReplacementCandidateInput[], departedTeacherId?: string) {
    const input: AcademyReplacementInput = { candidates, departedTeacherId };
    return pickAcademyReplacementTeachers(input);
}

export function createAcademyReplacementTeacherSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementTeacher 學府先生補位 (老死觸發人選)');

    suite.test('門檻取自 GeneralAging 的 elder 成長階段起點（值 55）', () => {
        const hit = LIFE_GROWTH_STAGE_STARTS.find(([stage]) => stage === 'elder');
        assert.isDefined(hit, 'GeneralAging 應有 elder 階段');
        assert.equals(55, hit![1], 'elder 門檻應為 55');
    });

    suite.test('a. 轉蛋教官卡不在帶課、過 60 年仍在候選：kind 為 gacha_card，標 steady_looks 與 unknown_age，不因年齡觸發', () => {
        const r = run([gacha('G-001')]);
        assert.equals('OK', r.reason);
        assert.lengthEquals(1, r.teachers);
        const t = r.teachers[0];
        assert.equals('gacha_card', t.kind);
        assert.equals('G-001', t.id);
        if (t.kind !== 'gacha_card') throw new Error('應為 gacha_card');
        assert.equals('unknown_age', t.ageMark, '年齡顯示 kind 標記');
        assert.equals('steady_looks', t.captionMark, '小字 kind 標記');
        assert.isFalse('isNearOld' in t, '轉蛋卡不帶年齡旗標');
        assert.isFalse('age' in t, '轉蛋卡不帶 age 數值');
    });

    suite.test('a2. 轉蛋教官卡正在帶課：不列入，回 NO_CANDIDATE', () => {
        const r = run([gacha('G-001', true)]);
        assert.lengthEquals(0, r.teachers);
        assert.equals('NO_CANDIDATE', r.reason);
    });

    suite.test('b. 退役教官 age 達 55（elder）時 isNearOld=true；54 時為 false', () => {
        const atThreshold = run([retired('R-055', 55)]);
        const t55 = atThreshold.teachers[0];
        assert.equals('retired_general', t55.kind);
        if (t55.kind !== 'retired_general') throw new Error('應為 retired_general');
        assert.equals(55, t55.age);
        assert.isTrue(t55.isNearOld, '55 歲 isNearOld 應為 true');

        const below = run([retired('R-054', 54)]);
        const t54 = below.teachers[0];
        if (t54.kind !== 'retired_general') throw new Error('應為 retired_general');
        assert.isFalse(t54.isNearOld, '54 歲 isNearOld 應為 false');
        assert.equals('文', t54.specialty);
    });

    suite.test('c. 候選超過 3 位時只回 3 位；先轉蛋卡（依 id）再退役（依 id）', () => {
        const r = run([
            retired('R-B', 60),
            gacha('G-C'),
            retired('R-A', 70),
            gacha('G-A'),
            gacha('G-B'),
        ]);
        assert.equals('OK', r.reason);
        assert.lengthEquals(3, r.teachers);
        assert.equals('G-A', r.teachers[0].id);
        assert.equals('G-B', r.teachers[1].id);
        assert.equals('G-C', r.teachers[2].id, '只取前 3，退役者不進來');
    });

    suite.test('c2. 排序確定：退役教官依 id 字典序，不因輸入順序改變', () => {
        const r1 = run([retired('R-2', 58), retired('R-1', 62)]);
        const r2 = run([retired('R-1', 62), retired('R-2', 58)]);
        assert.equals('R-1', r1.teachers[0].id);
        assert.equals('R-2', r1.teachers[1].id);
        assert.equals(JSON.stringify(r1), JSON.stringify(r2), '同一批候選不論輸入順序結果一致');
    });

    suite.test('d. 全部帶課或清單空 → 回空陣列與 NO_CANDIDATE', () => {
        const allBusy = run([gacha('G-1', true), retired('R-1', 60, true)]);
        assert.lengthEquals(0, allBusy.teachers);
        assert.equals('NO_CANDIDATE', allBusy.reason);

        const empty = run([]);
        assert.lengthEquals(0, empty.teachers);
        assert.equals('NO_CANDIDATE', empty.reason);
    });

    suite.test('e. 現役武將不列入（kind 為 active_general 時輸出不含）', () => {
        const r = run([active('A-1'), active('A-2'), retired('R-1', 56)]);
        assert.lengthEquals(1, r.teachers);
        assert.equals('R-1', r.teachers[0].id);
        assert.isFalse(r.teachers.some(t => t.id === 'A-1' || t.id === 'A-2'), '現役不得出現');
    });

    suite.test('e2. 只有現役武將 → NO_CANDIDATE', () => {
        const r = run([active('A-1')]);
        assert.lengthEquals(0, r.teachers);
        assert.equals('NO_CANDIDATE', r.reason);
    });

    suite.test('f. 同一教官重複出現時只列一次', () => {
        const r = run([gacha('G-1'), gacha('G-1'), retired('R-1', 60), retired('R-1', 60)]);
        assert.lengthEquals(2, r.teachers);
        assert.equals('G-1', r.teachers[0].id);
        assert.equals('R-1', r.teachers[1].id);
    });

    suite.test('離任者本人不再列為人選（departedTeacherId）', () => {
        const r = run([retired('R-DEAD', 70), retired('R-LIVE', 57)], 'R-DEAD');
        assert.lengthEquals(1, r.teachers);
        assert.equals('R-LIVE', r.teachers[0].id);
    });

    suite.test('純函式：不修改輸入陣列', () => {
        const candidates: ReplacementCandidateInput[] = [retired('R-2', 60), gacha('G-1'), retired('R-1', 61)];
        const snapshot = JSON.stringify(candidates);
        run(candidates, 'X-1');
        assert.equals(snapshot, JSON.stringify(candidates), '輸入不應被排序或改寫');
    });

    return suite;
}

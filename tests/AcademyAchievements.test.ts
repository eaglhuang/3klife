/**
 * AcademyAchievements.test.ts — 學府成就（設定完整性、四語系、純函式解鎖判定）測試。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_ACHIEVEMENT_CONFIG,
    findNewlyUnlockedAcademyAchievements,
    type AcademyAchievementRecord,
} from '../assets/scripts/core/systems/nurture/AcademyAchievements';

const LANGS = ['zh-TW', 'zh-CN', 'ja', 'en'] as const;
const ACADEMIES = ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_JIANGDONG', 'ACAD_LUOYANG', 'ACAD_LONGZHONG'];

function record(over: Partial<AcademyAchievementRecord> = {}): AcademyAchievementRecord {
    return {
        academyId: 'ACAD_YINGCHUAN',
        grade: 'C',
        midtermPerfect: false,
        flawlessYear: false,
        colorCircleLinks: 0,
        mentorBondMax: 0,
        graduatedSchoolIds: ['ACAD_YINGCHUAN'],
        sGradeSchoolIds: [],
        totalGraduations: 1,
        ...over,
    };
}

function idsOf(r: AcademyAchievementRecord, unlocked: readonly string[] = []): string[] {
    return findNewlyUnlockedAcademyAchievements(r, unlocked);
}

export function createAcademyAchievementsSuite(): TestSuite {
    const suite = new TestSuite('AcademyAchievements (學府成就)');
    const list = ACADEMY_ACHIEVEMENT_CONFIG.achievements;

    suite.test('設定檔共 20 筆，id 不重複且有 ach.academy. 前綴', () => {
        assert.equals(20, list.length);
        const ids = new Set(list.map((a) => a.id));
        assert.equals(list.length, ids.size);
        for (const a of list) assert.isTrue(a.id.startsWith('ach.academy.'), a.id);
    });

    suite.test('每個成就都有 zh-TW／zh-CN／ja 的名稱與說明，且不是空字串', () => {
        for (const a of list) {
            for (const lang of LANGS) {
                assert.isTrue(typeof a.name[lang] === 'string' && a.name[lang].trim().length > 0, `${a.id} name ${lang}`);
                assert.isTrue(typeof a.desc[lang] === 'string' && a.desc[lang].trim().length > 0, `${a.id} desc ${lang}`);
            }
        }
    });

    suite.test('每個學府都有一個 S 評級專屬成就，且 academyId 都是合法學府', () => {
        for (const academy of ACADEMIES) {
            const hit = list.filter((a) => a.condition.type === 'academyGrade' && a.condition.academyId === academy);
            assert.equals(1, hit.length, `${academy} 專屬成就數`);
        }
    });

    suite.test('一般結業（C）只解鎖初次結業與不離不棄', () => {
        const got = idsOf(record({ grade: 'C' }));
        assert.equals(JSON.stringify(['ach.academy.first_graduation', 'ach.academy.grade_c']), JSON.stringify(got));
    });

    suite.test('拿到 S 會解鎖榜首之光、優等生、穩紮穩打與該學府的 S 成就', () => {
        const got = idsOf(record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'] }));
        assert.isTrue(got.includes('ach.academy.first_s_grade'));
        assert.isTrue(got.includes('ach.academy.grade_a'));
        assert.isTrue(got.includes('ach.academy.grade_b'));
        assert.isTrue(got.includes('ach.academy.yingchuan_s'));
        assert.isFalse(got.includes('ach.academy.youzhou_s'));
        assert.isFalse(got.includes('ach.academy.grade_c'));
    });

    suite.test('A 評級不會解鎖 S 或 C 專屬成就', () => {
        const got = idsOf(record({ grade: 'A' }));
        assert.isTrue(got.includes('ach.academy.grade_a'));
        assert.isFalse(got.includes('ach.academy.first_s_grade'));
        assert.isFalse(got.includes('ach.academy.grade_c'));
    });

    suite.test('期中滿分與全年零失敗各自獨立判定', () => {
        assert.isTrue(idsOf(record({ midtermPerfect: true })).includes('ach.academy.midterm_perfect'));
        assert.isFalse(idsOf(record({ midtermPerfect: false })).includes('ach.academy.midterm_perfect'));
        assert.isTrue(idsOf(record({ flawlessYear: true })).includes('ach.academy.flawless_year'));
        assert.isFalse(idsOf(record({ flawlessYear: false })).includes('ach.academy.flawless_year'));
    });

    suite.test('彩圈連出 2 次不解鎖，3 次解鎖彩圈三連，5 次兩個都解鎖', () => {
        assert.isFalse(idsOf(record({ colorCircleLinks: 2 })).includes('ach.academy.ring_three'));
        assert.isTrue(idsOf(record({ colorCircleLinks: 3 })).includes('ach.academy.ring_three'));
        const five = idsOf(record({ colorCircleLinks: 5 }));
        assert.isTrue(five.includes('ach.academy.ring_three'));
        assert.isTrue(five.includes('ach.academy.ring_five'));
    });

    suite.test('教官羈絆 49 不解鎖師生情深，50 解鎖；100 解鎖知己相交', () => {
        assert.isFalse(idsOf(record({ mentorBondMax: 49 })).includes('ach.academy.mentor_bond_half'));
        assert.isTrue(idsOf(record({ mentorBondMax: 50 })).includes('ach.academy.mentor_bond_half'));
        assert.isFalse(idsOf(record({ mentorBondMax: 99 })).includes('ach.academy.mentor_bond_max'));
        assert.isTrue(idsOf(record({ mentorBondMax: 100 })).includes('ach.academy.mentor_bond_max'));
    });

    suite.test('五間學府全部結業解鎖遊學五院；重複計同一學府不算', () => {
        const four = ACADEMIES.slice(0, 4);
        assert.isFalse(idsOf(record({ graduatedSchoolIds: [...four, four[0]] })).includes('ach.academy.all_five_schools'));
        assert.isTrue(idsOf(record({ graduatedSchoolIds: ACADEMIES })).includes('ach.academy.all_five_schools'));
    });

    suite.test('S 評級學府數 3／5 分別解鎖三榜有名與五院皆魁', () => {
        const three = idsOf(record({ sGradeSchoolIds: ACADEMIES.slice(0, 3) }));
        assert.isTrue(three.includes('ach.academy.three_s_schools'));
        assert.isFalse(three.includes('ach.academy.five_s_schools'));
        assert.isTrue(idsOf(record({ sGradeSchoolIds: ACADEMIES })).includes('ach.academy.five_s_schools'));
    });

    suite.test('累計結業 1 與 10 次分別解鎖初出茅廬與桃李滿門', () => {
        assert.isTrue(idsOf(record({ totalGraduations: 1 })).includes('ach.academy.first_graduation'));
        assert.isFalse(idsOf(record({ totalGraduations: 9 })).includes('ach.academy.ten_graduations'));
        assert.isTrue(idsOf(record({ totalGraduations: 10 })).includes('ach.academy.ten_graduations'));
    });

    suite.test('已解鎖的成就不會再次回傳', () => {
        const r = record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'], colorCircleLinks: 3 });
        const first = idsOf(r);
        assert.isTrue(first.length > 0);
        const second = idsOf(r, first);
        assert.equals(0, second.length);
    });

    suite.test('回傳順序與設定檔順序一致，且只包含新解鎖的成就', () => {
        const got = idsOf(record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'] }), ['ach.academy.first_graduation']);
        const order = list.map((a) => a.id);
        const sorted = [...got].sort((x, y) => order.indexOf(x) - order.indexOf(y));
        assert.equals(JSON.stringify(sorted), JSON.stringify(got));
        assert.isFalse(got.includes('ach.academy.first_graduation'));
    });

    return suite;
}

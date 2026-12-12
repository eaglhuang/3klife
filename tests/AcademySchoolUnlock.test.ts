/**
 * AcademySchoolUnlock — 學府開放判定純邏輯測試。
 * 門檻為 PM 暫定（academy-school-unlock.json），本測試驗證判定規則與資料格式，不驗數值是否合理。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SCHOOL_UNLOCK_ORDER,
    ACADEMY_SCHOOL_UNLOCK_RULES,
    evaluateAcademySchoolUnlock,
    evaluateAllAcademySchoolUnlocks,
    parseAcademySchoolUnlockRules,
    type AcademySchoolUnlockRules,
} from '../assets/scripts/core/systems/nurture/AcademySchoolUnlock';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import schoolUnlockJson from '../assets/resources/data/academy-school-unlock.json';

const ZERO = { year: 0, fame: 0, graduatedCount: 0 };
const ALL_OK = { year: 99, fame: 99999, graduatedCount: 99 };

export function createAcademySchoolUnlockSuite(): TestSuite {
    const suite = new TestSuite('AcademySchoolUnlock (學府開放判定)');

    suite.test('JSON 涵蓋五所學府，且與列舉 ID 一致', () => {
        const keys = Object.keys((schoolUnlockJson as { schools: Record<string, unknown> }).schools).sort();
        const expected = Object.values(AcademyId).slice().sort();
        assert.equals(expected.join(','), keys.join(','), '學府 key 與 AcademyId 不一致');
        assert.equals(5, ACADEMY_SCHOOL_UNLOCK_ORDER.length, '顯示順序應有五所');
    });

    suite.test('每所學府門檻皆為非負整數', () => {
        for (const id of ACADEMY_SCHOOL_UNLOCK_ORDER) {
            const rule = ACADEMY_SCHOOL_UNLOCK_RULES[id];
            assert.isTrue(!!rule, `缺少 ${id} 門檻`);
            for (const v of [rule!.minYear, rule!.minFame, rule!.minGraduated]) {
                assert.isTrue(Number.isInteger(v) && v >= 0, `${id} 門檻不是非負整數：${v}`);
            }
        }
    });

    suite.test('門檻漸進：後開放的學府各項門檻不低於前一所', () => {
        for (let i = 1; i < ACADEMY_SCHOOL_UNLOCK_ORDER.length; i++) {
            const prev = ACADEMY_SCHOOL_UNLOCK_RULES[ACADEMY_SCHOOL_UNLOCK_ORDER[i - 1]]!;
            const cur = ACADEMY_SCHOOL_UNLOCK_RULES[ACADEMY_SCHOOL_UNLOCK_ORDER[i]]!;
            assert.isTrue(cur.minYear >= prev.minYear, `${ACADEMY_SCHOOL_UNLOCK_ORDER[i]} minYear 低於前一所`);
            assert.isTrue(cur.minFame >= prev.minFame, `${ACADEMY_SCHOOL_UNLOCK_ORDER[i]} minFame 低於前一所`);
            assert.isTrue(cur.minGraduated >= prev.minGraduated, `${ACADEMY_SCHOOL_UNLOCK_ORDER[i]} minGraduated 低於前一所`);
        }
    });

    suite.test('潁川為基礎學府，零進度即開放且無缺口', () => {
        const st = evaluateAcademySchoolUnlock(AcademyId.YINGCHUAN, ZERO);
        assert.isTrue(st.open, '潁川應開放');
        assert.equals(0, st.gaps.length, '潁川不應有缺口');
    });

    suite.test('幽州零進度：未開放，三項缺口都列出且 shortBy 正確', () => {
        const rule = ACADEMY_SCHOOL_UNLOCK_RULES[AcademyId.YOUZHOU]!;
        const st = evaluateAcademySchoolUnlock(AcademyId.YOUZHOU, ZERO);
        assert.isFalse(st.open, '幽州不應開放');
        assert.equals(3, st.gaps.length, '應有三項缺口');
        const byKind = new Map(st.gaps.map((g) => [g.kind, g]));
        assert.equals(rule.minYear, byKind.get('year')!.shortBy, 'year shortBy');
        assert.equals(rule.minFame, byKind.get('fame')!.shortBy, 'fame shortBy');
        assert.equals(rule.minGraduated, byKind.get('graduated')!.shortBy, 'graduated shortBy');
    });

    suite.test('只差名聲：缺口只剩 fame，且 shortBy 為差額', () => {
        const rule = ACADEMY_SCHOOL_UNLOCK_RULES[AcademyId.JIANGDONG]!;
        const st = evaluateAcademySchoolUnlock(AcademyId.JIANGDONG, {
            year: rule.minYear,
            fame: rule.minFame - 7,
            graduatedCount: rule.minGraduated,
        });
        assert.isFalse(st.open, '名聲不足不應開放');
        assert.equals(1, st.gaps.length, '只應剩一項缺口');
        assert.equals('fame', st.gaps[0].kind, '缺口種類');
        assert.equals(7, st.gaps[0].shortBy, 'shortBy 應為 7');
        assert.equals(rule.minFame - 7, st.gaps[0].current, 'current 應為目前名聲');
    });

    suite.test('達標即開放，超過門檻也開放', () => {
        for (const id of ACADEMY_SCHOOL_UNLOCK_ORDER) {
            const rule = ACADEMY_SCHOOL_UNLOCK_RULES[id]!;
            const exact = evaluateAcademySchoolUnlock(id, {
                year: rule.minYear,
                fame: rule.minFame,
                graduatedCount: rule.minGraduated,
            });
            assert.isTrue(exact.open, `${id} 剛好達標應開放`);
            assert.equals(0, exact.gaps.length, `${id} 剛好達標不應有缺口`);
        }
        assert.isTrue(evaluateAcademySchoolUnlock(AcademyId.LONGZHONG, ALL_OK).open, '全滿應開放');
    });

    suite.test('非法進度值（負數、NaN、小數）視為 0 或取整，不會誤開', () => {
        const st = evaluateAcademySchoolUnlock(AcademyId.YOUZHOU, {
            year: -5,
            fame: Number.NaN,
            graduatedCount: Number.POSITIVE_INFINITY,
        });
        assert.isFalse(st.open, '非法值不應開放幽州');
        const floored = evaluateAcademySchoolUnlock(AcademyId.YOUZHOU, {
            year: 2.9,
            fame: 100.9,
            graduatedCount: 1.2,
        });
        assert.isTrue(floored.open, '小數應取整後判定（2.9→2、100.9→100、1.2→1）');
    });

    suite.test('evaluateAll 回傳五筆，順序與顯示順序一致', () => {
        const all = evaluateAllAcademySchoolUnlocks(ZERO);
        assert.equals(5, all.length, '應回傳五筆');
        all.forEach((st, i) => assert.equals(ACADEMY_SCHOOL_UNLOCK_ORDER[i], st.academyId, `第 ${i} 筆 ID`));
        assert.isTrue(all[0].open, '第一筆潁川應開放');
        assert.isFalse(all[4].open, '零進度時隆中應未開放');
    });

    suite.test('可注入自訂門檻表（測試用）', () => {
        const rules: AcademySchoolUnlockRules = {
            [AcademyId.YOUZHOU]: { minYear: 1, minFame: 0, minGraduated: 0 },
        };
        assert.isFalse(evaluateAcademySchoolUnlock(AcademyId.YOUZHOU, ZERO, rules).open, '第 0 年未達 minYear 1');
        assert.isTrue(evaluateAcademySchoolUnlock(AcademyId.YOUZHOU, { ...ZERO, year: 1 }, rules).open, '第 1 年達標應開放');
        const missing = evaluateAcademySchoolUnlock(AcademyId.LUOYANG, ALL_OK, rules);
        assert.isFalse(missing.open, '表中無此學府應視為未開放');
        assert.equals(0, missing.gaps.length, '無門檻時不列缺口');
    });

    suite.test('parse：缺欄位或非物件的學府略過，欄位型別錯誤退回 0', () => {
        const parsed = parseAcademySchoolUnlockRules({
            schools: {
                ACAD_YOUZHOU: { minYear: '3', minFame: 50, minGraduated: -1 },
                ACAD_JIANGDONG: 'bad',
            },
        });
        assert.isTrue(parsed[AcademyId.YOUZHOU] !== undefined, '幽州應保留');
        assert.equals(0, parsed[AcademyId.YOUZHOU]!.minYear, '字串 minYear 應退回 0');
        assert.equals(50, parsed[AcademyId.YOUZHOU]!.minFame, 'minFame 應保留');
        assert.equals(0, parsed[AcademyId.YOUZHOU]!.minGraduated, '負數 minGraduated 應退回 0');
        assert.isTrue(parsed[AcademyId.JIANGDONG] === undefined, '非物件條目應略過');
        assert.equals(0, Object.keys(parseAcademySchoolUnlockRules(null)).length, 'null 應回空表');
    });

    return suite;
}

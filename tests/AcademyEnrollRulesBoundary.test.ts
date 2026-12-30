/**
 * 學府入學資格規則邊界測試（AcademyEnrollRules）。
 * 涵蓋：年齡 0、剛好門檻、門檻前一歲、負值、極大值、設定值 0、設定值負數／NaN／小數的退回與截斷。
 * 本模組沒有回合或陣列參數，因此不涵蓋「空陣列／超出回合範圍」情境。純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_ACADEMY_ENROLL_RULES,
    academyEnrollRules,
    checkEnrollAge,
    configureAcademyEnrollRules,
    enrollBlockReason,
    resetAcademyEnrollRules,
    shouldRecommendAncestor,
} from '../assets/scripts/core/systems/nurture/AcademyEnrollRules';

export function createAcademyEnrollRulesBoundarySuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollRules 邊界 (學府入學資格)');

    suite.test('年齡 0：未滿，還差 15 年；不建議先祖教官', () => {
        resetAcademyEnrollRules();
        const r = checkEnrollAge(0);
        assert.isFalse(r.ok, '0 歲不可入學');
        assert.equals(15, r.yearsShort, '0 歲還差 15 年');
        assert.isFalse(shouldRecommendAncestor(0));
    });

    suite.test('年齡剛好等於門檻 15：可入學，還差 0 年；建議先祖教官（≥ 門檻）', () => {
        resetAcademyEnrollRules();
        const r = checkEnrollAge(15);
        assert.isTrue(r.ok, '15 歲剛好可入學');
        assert.equals(0, r.yearsShort);
        assert.isTrue(shouldRecommendAncestor(15));
    });

    suite.test('門檻前一歲 14：不可入學，還差 1 年；不建議先祖教官', () => {
        resetAcademyEnrollRules();
        const r = checkEnrollAge(14);
        assert.isFalse(r.ok);
        assert.equals(1, r.yearsShort);
        assert.isFalse(shouldRecommendAncestor(14));
    });

    suite.test('小數年齡向下取整：14.99 視為 14 歲，15.5 視為 15 歲', () => {
        resetAcademyEnrollRules();
        assert.equals(1, checkEnrollAge(14.99).yearsShort);
        assert.isTrue(checkEnrollAge(15.5).ok);
    });

    suite.test('負值年齡：仍不可入學，還差年數照公式計算（-3 歲 → 還差 18 年）', () => {
        resetAcademyEnrollRules();
        const r = checkEnrollAge(-3);
        assert.isFalse(r.ok);
        assert.equals(18, r.yearsShort, '-3 歲距 15 歲還差 18 年');
        assert.isFalse(shouldRecommendAncestor(-1));
    });

    suite.test('極大值年齡：已滿，還差 0 年（不出現負的差距）', () => {
        resetAcademyEnrollRules();
        const r = checkEnrollAge(999);
        assert.isTrue(r.ok);
        assert.equals(0, r.yearsShort);
        assert.isTrue(shouldRecommendAncestor(999));
    });

    suite.test('設定 minEnrollAge = 0：年齡 0 即可入學', () => {
        resetAcademyEnrollRules();
        configureAcademyEnrollRules({ minEnrollAge: 0 });
        try {
            assert.equals(0, academyEnrollRules().minEnrollAge, '0 是合法設定值，不應退回預設');
            assert.isTrue(checkEnrollAge(0).ok);
            assert.equals(0, checkEnrollAge(0).yearsShort);
        } finally {
            resetAcademyEnrollRules();
        }
    });

    suite.test('設定值負數、NaN、Infinity：退回預設值', () => {
        resetAcademyEnrollRules();
        configureAcademyEnrollRules({
            minEnrollAge: -5,
            ancestorRecommendAge: Number.NaN,
            mentorSlotsBase: Number.POSITIVE_INFINITY,
        });
        try {
            const cfg = academyEnrollRules();
            assert.equals(DEFAULT_ACADEMY_ENROLL_RULES.minEnrollAge, cfg.minEnrollAge);
            assert.equals(DEFAULT_ACADEMY_ENROLL_RULES.ancestorRecommendAge, cfg.ancestorRecommendAge);
            assert.equals(DEFAULT_ACADEMY_ENROLL_RULES.mentorSlotsBase, cfg.mentorSlotsBase);
        } finally {
            resetAcademyEnrollRules();
        }
    });

    suite.test('設定值小數：向下取整（15.9 → 15）', () => {
        resetAcademyEnrollRules();
        configureAcademyEnrollRules({ minEnrollAge: 15.9, mentorSlotsBase: 2.7 });
        try {
            assert.equals(15, academyEnrollRules().minEnrollAge);
            assert.equals(2, academyEnrollRules().mentorSlotsBase);
        } finally {
            resetAcademyEnrollRules();
        }
    });

    suite.test('設定為空物件、null、undefined：全部退回預設值（等同空陣列式的空輸入）', () => {
        resetAcademyEnrollRules();
        const inputs: Array<Partial<typeof DEFAULT_ACADEMY_ENROLL_RULES> | null | undefined> = [{}, null, undefined];
        for (const raw of inputs) {
            configureAcademyEnrollRules(raw);
            assert.equals(DEFAULT_ACADEMY_ENROLL_RULES.minEnrollAge, academyEnrollRules().minEnrollAge);
            assert.equals(DEFAULT_ACADEMY_ENROLL_RULES.ancestorRecommendAge, academyEnrollRules().ancestorRecommendAge);
            assert.equals(DEFAULT_ACADEMY_ENROLL_RULES.mentorSlotsBase, academyEnrollRules().mentorSlotsBase);
        }
        resetAcademyEnrollRules();
    });

    suite.test('設定值 0：mentorSlotsBase = 0 合法保留（代表沒有基礎教官插槽）', () => {
        resetAcademyEnrollRules();
        configureAcademyEnrollRules({ mentorSlotsBase: 0 });
        try {
            assert.equals(0, academyEnrollRules().mentorSlotsBase);
        } finally {
            resetAcademyEnrollRules();
        }
    });

    suite.test('enrollBlockReason：未滿 15 → 缺入學令 → 缺教官 → null，依序優先', () => {
        resetAcademyEnrollRules();
        assert.equals('too_young', enrollBlockReason({ age: 14, tokens: 0, mentorCount: 0 }), '未滿 15 最優先');
        assert.equals('no_token', enrollBlockReason({ age: 15, tokens: 0, mentorCount: 0 }), '滿 15 缺令先於缺教官');
        assert.equals('no_mentor', enrollBlockReason({ age: 15, tokens: 1, mentorCount: 0 }), '有令無教官');
        assert.equals(null, enrollBlockReason({ age: 15, tokens: 1, mentorCount: 1 }), '條件齊全回 null');
    });

    return suite;
}

import {
    compatSymbolOf,
    computeMentorCompat,
    DEFAULT_LINEAGE_COMPAT_TABLE,
    mainStatTypeOf,
    MentorProfile,
    typeComplementBonus,
    validateLineageCompatTable,
} from '../assets/scripts/core/systems/LineageCompatTable';
import { TestSuite, assert } from './TestRunner';

function mentor(id: string, gender: 'male' | 'female', stats: MentorProfile['stats']): MentorProfile {
    return { id, gender, stats };
}

export function createLineageCompatTableSuite(): TestSuite {
    const suite = new TestSuite('LineageCompatTable');
    const cfg = DEFAULT_LINEAGE_COMPAT_TABLE;

    suite.test('主屬性取五項最高，同分取順序靠前者', () => {
        assert.equals('武勇' as const, mainStatTypeOf({ 武勇: 80, 智略: 60 }));
        assert.equals('智略' as const, mainStatTypeOf({ 武勇: 50, 智略: 90, 魅力: 70 }));
        assert.equals('武勇' as const, mainStatTypeOf({ 武勇: 70, 智略: 70 }));
        assert.equals('武勇' as const, mainStatTypeOf({}));
    });

    suite.test('類型互補：武勇×智略 +0.08、統率×政務 +0.06、魅力×任何 +0.03、同類型 +0.02', () => {
        assert.equals(0.08, typeComplementBonus('武勇', '智略', cfg));
        assert.equals(0.08, typeComplementBonus('智略', '武勇', cfg));
        assert.equals(0.06, typeComplementBonus('統率', '政務', cfg));
        assert.equals(0.03, typeComplementBonus('魅力', '武勇', cfg));
        assert.equals(0.03, typeComplementBonus('統率', '魅力', cfg));
        assert.equals(0.02, typeComplementBonus('統率', '統率', cfg));
        assert.equals(0, typeComplementBonus('武勇', '統率', cfg));
    });

    suite.test('符號門檻：◎≥0.08、○≥0.03、△≥−0.02、其餘為 ×', () => {
        assert.equals('◎', compatSymbolOf(0.08, cfg));
        assert.equals('○', compatSymbolOf(0.07, cfg));
        assert.equals('○', compatSymbolOf(0.03, cfg));
        assert.equals('△', compatSymbolOf(0.02, cfg));
        assert.equals('△', compatSymbolOf(-0.02, cfg));
        assert.equals('×', compatSymbolOf(-0.03, cfg));
    });

    suite.test('同性別不成組，同一人不成組', () => {
        const a = mentor('a', 'male', { 武勇: 80 });
        const b = mentor('b', 'male', { 智略: 80 });
        const r = computeMentorCompat({ a, b });
        assert.isFalse(r.valid);
        assert.equals(null, r.symbol);
        assert.isTrue(r.invalidReason !== null);

        const self = computeMentorCompat({ a, b: { ...a, gender: 'female' } });
        assert.isFalse(self.valid);
    });

    suite.test('武勇×智略一男一女、無關係：總修正 +0.08 給 ◎', () => {
        const r = computeMentorCompat({
            a: mentor('zhang-fei', 'male', { 武勇: 90, 智略: 30 }),
            b: mentor('zhuge', 'female', { 智略: 95, 武勇: 20 }),
        });
        assert.isTrue(r.valid);
        assert.equals('武勇' as const, r.mainTypeA!);
        assert.equals('智略' as const, r.mainTypeB!);
        assert.equals(0.08, r.total);
        assert.equals('◎', r.symbol!);
        assert.equals(null, r.relation);
        assert.equals(0, r.rareAwakenBonus);
    });

    suite.test('夫妻關係 +0.10 只計一次；同時有宿敵時取夫妻（優先序）', () => {
        const r = computeMentorCompat({
            a: mentor('m', 'male', { 統率: 80 }),
            b: mentor('f', 'female', { 政務: 80 }),
            relations: ['rival', 'couple'],
        });
        assert.equals('couple' as const, r.relation!);
        assert.equals(0.16, r.total);
        assert.equals('◎', r.symbol!);
    });

    suite.test('宿敵 −0.05 給 ×，但稀有覺醒 +0.05 並觸發宿敵聯手佳話（無詞條不發）', () => {
        const r = computeMentorCompat({
            a: mentor('m', 'male', { 武勇: 95 }),
            b: mentor('f', 'female', { 統率: 90 }),
            relations: ['rival'],
        });
        assert.equals(-0.05, r.total);
        assert.equals('×', r.symbol!);
        assert.equals(0.05, r.rareAwakenBonus);
        assert.equals(1, r.specialCombos.length);
        assert.equals('rival_joint', r.specialCombos[0].id);
        assert.equals(null, r.specialCombos[0].loreTermId);
    });

    suite.test('宿敵加上武勇×智略：0.08 − 0.05 = 0.03 給 ○', () => {
        const r = computeMentorCompat({
            a: mentor('m', 'male', { 武勇: 70 }),
            b: mentor('f', 'female', { 智略: 70 }),
            relations: ['rival'],
        });
        assert.equals(0.03, r.total);
        assert.equals('○', r.symbol!);
    });

    suite.test('同好加成計入加總，總修正夾在 ±compatCap（0.2）', () => {
        const r = computeMentorCompat({
            a: mentor('m', 'male', { 武勇: 90 }),
            b: mentor('f', 'female', { 智略: 90 }),
            relations: ['couple'],
            hobbyBonus: 0.06,
        });
        assert.equals(0.24, r.rawTotal);
        assert.equals(cfg.compatCap, r.total);
        assert.equals('◎', r.symbol!);
        assert.equals(3, r.items.length);
    });

    suite.test('文武之道：一位武勇≥90、另一位智略≥90 觸發（無詞條不發）', () => {
        const r = computeMentorCompat({
            a: mentor('m', 'male', { 武勇: 90 }),
            b: mentor('f', 'female', { 智略: 92 }),
        });
        const ids = r.specialCombos.map(c => c.id);
        assert.isTrue(ids.includes('wen_wu'));
        const low = computeMentorCompat({
            a: mentor('m', 'male', { 武勇: 89 }),
            b: mentor('f', 'female', { 智略: 92 }),
        });
        assert.isFalse(low.specialCombos.some(c => c.id === 'wen_wu'));
    });

    suite.test('載入檢查：缺欄位或門檻順序錯誤直接丟錯', () => {
        assert.throws(() => validateLineageCompatTable({ ...cfg, compatCap: 0 }));
        assert.throws(() => validateLineageCompatTable({ ...cfg, symbolThresholds: { '◎': 0.03, '○': 0.08, '△': -0.02 } }));
    });

    suite.run();
    return suite;
}

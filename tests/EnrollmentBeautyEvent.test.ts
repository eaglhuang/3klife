/**
 * EnrollmentBeautyEvent.test.ts — 入學當日女將保底（doc_spec_1495 §6.2／§6.5）
 */
import { assert, TestSuite } from './TestRunner';
import { ENROLLMENT_BEAUTY_FLAG, checkEnrollmentBeauty, enrollmentBeautyIdOf } from '../assets/scripts/core/systems/nurture/EnrollmentBeautyEvent';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const g = (id: string, gender: string, status = 'Active'): GeneralConfig => ({ id, name: id, gender, status } as unknown as GeneralConfig);
const rng = (): (() => number) => { let n = 0; return () => ((n++ * 0.37 + 0.11) % 1); };

export function createEnrollmentBeautyEventSuite(): TestSuite {
    const suite = new TestSuite('EnrollmentBeautyEvent (doc_spec_1495 §6.2)');

    suite.test('TC-ENR-01 名冊沒有在世女將：觸發一次民間美女，免費、不耗開蒙禮、不生成客卿', () => {
        const r = checkEnrollmentBeauty([g('a', '男'), g('b', '男')], 'kid-1', rng());
        assert.isTrue(r.triggered);
        assert.equals('triggered', r.reason);
        assert.equals(enrollmentBeautyIdOf('kid-1'), r.general!.id);
        assert.equals('女', r.general!.gender);
        assert.equals(0, r.feeSilver);
        assert.equals(0, r.giftConsumed);
        assert.isTrue(((r.general as unknown as { hiddenFlags: string[] }).hiddenFlags).includes(ENROLLMENT_BEAUTY_FLAG));
        assert.isFalse(r.general!.id.includes('guest'), '不是臨時客卿');
        assert.isTrue(r.lines.length >= 1 && r.lines.every((l) => !/AI|系統|血統|遺傳/.test(l)), '玩家文字無紅線詞');
    });

    suite.test('TC-ENR-02 已有在世女將不觸發；只有已故女將仍觸發', () => {
        assert.equals('has-female', checkEnrollmentBeauty([g('a', '男'), g('f', '女')], 'kid-1', rng()).reason);
        const dead = checkEnrollmentBeauty([g('a', '男'), g('f', '女', 'dead')], 'kid-1', rng());
        assert.isTrue(dead.triggered);
    });

    suite.test('TC-ENR-03 重讀存檔不重複：入冊後帶標記，再檢查不觸發（即使她已過世）', () => {
        const first = checkEnrollmentBeauty([g('a', '男')], 'kid-1', rng());
        const roster = [g('a', '男'), first.general!];
        const again = checkEnrollmentBeauty(roster, 'kid-1', rng());
        assert.isFalse(again.triggered);
        const deadRoster = [g('a', '男'), { ...first.general!, status: 'dead' } as GeneralConfig];
        const afterDeath = checkEnrollmentBeauty(deadRoster, 'kid-2', rng());
        assert.isFalse(afterDeath.triggered);
        assert.equals('already-done', afterDeath.reason);
    });

    return suite;
}

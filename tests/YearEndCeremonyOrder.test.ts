/**
 * YearEndCeremonyOrder.test.ts — 年終典禮與季報／信箱入口的疊放順序（PROG-2-10356）
 * 回歸：換年後典禮不可搶在季報前開（季報蓋住典禮、收下賞賜被遮罩擋住），信箱入口不可蓋在典禮上。
 */
import { assert, TestSuite } from './TestRunner';
import { mayRaiseAboveCeremony, shouldFallbackOpenCeremony } from '../assets/scripts/core/systems/YearEndCeremonyOrder';

export function createYearEndCeremonyOrderSuite(): TestSuite {
    const suite = new TestSuite('YearEndCeremonyOrder');
    suite.test('季報流程還沒走完：補開典禮要等', () => {
        assert.isFalse(shouldFallbackOpenCeremony({ pendingCeremonyYear: 1, ceremonyActive: false, seasonFlowPending: true }));
    });
    suite.test('季報流程已結束仍有待播年份：補開典禮', () => {
        assert.isTrue(shouldFallbackOpenCeremony({ pendingCeremonyYear: 1, ceremonyActive: false, seasonFlowPending: false }));
    });
    suite.test('沒有待播年份或典禮已開：不補開', () => {
        assert.isFalse(shouldFallbackOpenCeremony({ pendingCeremonyYear: 0, ceremonyActive: false, seasonFlowPending: false }));
        assert.isFalse(shouldFallbackOpenCeremony({ pendingCeremonyYear: 1, ceremonyActive: true, seasonFlowPending: false }));
    });
    suite.test('典禮顯示中信箱入口不可抬到典禮上方', () => {
        assert.isFalse(mayRaiseAboveCeremony(true));
        assert.isTrue(mayRaiseAboveCeremony(false));
    });
    return suite;
}

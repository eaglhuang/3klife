import { TestSuite, assert } from './TestRunner';
import { devResetQuotaAllowed } from '../assets/scripts/core/life/skillplay/DevQuotaGuard';

export function createDevQuotaGuardSuite(): TestSuite {
    const suite = new TestSuite('DevQuotaGuard resetQuota 守衛 (PROG-2-12179)');
    suite.test('非預覽模式：resetQuota=1 不生效', () => {
        assert.isFalse(devResetQuotaAllowed(false, '?lifeProto=open&skillPlay=smithing&resetQuota=1'));
    });
    suite.test('預覽模式：要同時有 lifeProto 與 resetQuota=1', () => {
        assert.isTrue(devResetQuotaAllowed(true, '?lifeProto=open&resetQuota=1'));
        assert.isFalse(devResetQuotaAllowed(true, '?resetQuota=1'));
        assert.isFalse(devResetQuotaAllowed(true, '?lifeProto=open'));
        assert.isFalse(devResetQuotaAllowed(true, '?lifeProto=open&resetQuota=0'));
    });
    return suite;
}

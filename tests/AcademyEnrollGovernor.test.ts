/** 子嗣正任內政主事時，入學鈕變灰並說明原因 */
import { assert, TestSuite } from './TestRunner';
import { academyFlowBugRig } from './AcademyFlowBugRig';

export function createAcademyEnrollGovernorSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollGovernor（主事中不能入學）');
    suite.test('鈕變灰、有原因；硬按也不扣入學令', async () => {
        const h = await academyFlowBugRig();
        const c = h.ctrl as unknown as { _deps: { isGovernor?: (id: string) => boolean; tokensLeft(): number }; _enrollModel(): { canEnroll: boolean; notice: string } };
        assert.isTrue(c._enrollModel().canEnroll, '前提：平常按得下去');
        c._deps.isGovernor = () => true;
        const tokens = c._deps.tokensLeft();
        const vm = c._enrollModel();
        assert.isFalse(vm.canEnroll);
        assert.isTrue(vm.notice.indexOf('主事') >= 0 || vm.notice.indexOf('governor') >= 0, vm.notice);
        assert.isFalse(await h.ctrl.enroll());
        assert.equals(tokens, c._deps.tokensLeft());
    });
    return suite;
}

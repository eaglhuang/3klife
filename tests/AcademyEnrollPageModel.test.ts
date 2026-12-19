/**
 * AcademyEnrollPageModel.test.ts — 學府入學直屏：資料轉換、翻頁範圍、直式排法的入學鈕。
 */
import { assert, TestSuite } from './TestRunner';
import { academyEnrollPageView, academyEnrollPager } from '../assets/scripts/ui/coreux/AcademyEnrollPageModel';
import { academyEnrollScreen } from '../assets/scripts/ui/coreux/AcademyEnrollLayout';
import type { EnrollChildInfo, EnrollViewModel } from '../assets/scripts/ui/core/AcademyFlowView';

const BASE_VM: EnrollViewModel = {
    childCount: 2,
    child: { id: 'kid_a', name: '郭小', age: 15, stats: { str: 1, lea: 2, int: 3, pol: 4, cha: 5 } as EnrollChildInfo['stats'] },
    childIndex: 1,
    yearsShort: 0,
    ancestorRecommended: false,
    mentorSlots: 2,
    mentors: [{ name: '鮑三娘', isAncestor: false }, { name: null, isAncestor: false }],
    guestTeaching: false,
    controlMode: 'MANUAL' as EnrollViewModel['controlMode'],
    tokens: 1,
    notice: '',
    canEnroll: true,
};

const CHILDREN = [{ id: 'kid_0', name: '甲' }, { id: 'kid_a', name: '郭小' }];

export function createAcademyEnrollPageModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollPageModel (學府入學直屏)');

    suite.test('入學資料：候選列標出目前序號，主角與入學鈕沿用控制器可否', () => {
        const view = academyEnrollPageView(BASE_VM, CHILDREN, '入學');
        assert.equals(2, view.candidates.length);
        assert.isTrue(!view.candidates[0].focus);
        assert.isTrue(view.candidates[1].focus);
        assert.equals('kid_a', view.heroId);
        assert.equals('郭小', view.heroName);
        assert.equals('入學', view.enrollLabel);
        assert.isTrue(view.enrollEnabled);
    });

    suite.test('傳承者空格給空字串，入學鈕停用時照控制器判定', () => {
        const view = academyEnrollPageView({ ...BASE_VM, canEnroll: false }, CHILDREN, '入學');
        assert.equals('鮑三娘|', view.lineageNames.join('|'));
        assert.isTrue(!view.enrollEnabled);
    });

    suite.test('沒有子嗣時英雄欄為空、候選為空，不會丟例外', () => {
        const view = academyEnrollPageView({ ...BASE_VM, child: null, childCount: 0, canEnroll: false }, [], '入學');
        assert.equals(0, view.candidates.length);
        assert.equals('', view.heroId);
    });

    suite.test('翻頁範圍：至少 1 頁，序號夾在範圍內', () => {
        assert.equals('0|1', [academyEnrollPager({ ...BASE_VM, childCount: 0, childIndex: 0 }).page, academyEnrollPager({ ...BASE_VM, childCount: 0, childIndex: 0 }).pages].join('|'));
        const p = academyEnrollPager({ ...BASE_VM, childCount: 3, childIndex: 2 });
        assert.equals('2|3', `${p.page}|${p.pages}`);
    });

    suite.test('直式排法：入學鈕帶 enroll 動作，停用狀態跟著資料走', () => {
        const on = academyEnrollScreen(390, 844, academyEnrollPageView(BASE_VM, CHILDREN, '入學'));
        assert.isTrue(on.frame.portrait);
        const btn = on.items.find((it) => it.k === 'button' && it.action === 'enroll');
        assert.isTrue(!!btn);
        assert.isTrue(btn!.k === 'button' && !btn!.disabled);

        const off = academyEnrollScreen(390, 844, academyEnrollPageView({ ...BASE_VM, canEnroll: false }, CHILDREN, '入學'));
        const btnOff = off.items.find((it) => it.k === 'button' && it.action === 'enroll');
        assert.isTrue(btnOff !== undefined && btnOff.k === 'button' && btnOff.disabled === true);
    });

    return suite;
}

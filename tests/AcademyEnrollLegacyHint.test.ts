import { TestSuite, assert } from './TestRunner';
import { enrollView, type EnrollViewModel } from '../assets/scripts/ui/core/AcademyFlowView';

function vm(extra: Partial<EnrollViewModel>): EnrollViewModel {
    return {
        childCount: 1,
        child: { id: 'c1', name: '少主', age: 15, stats: { str: 1, lea: 1, int: 1, pol: 1, cha: 1 } },
        childIndex: 0, yearsShort: 0, ancestorRecommended: false, mentorSlots: 1, mentors: [],
        guestTeaching: false, controlMode: 'MANUAL' as never, tokens: 1, notice: '', canEnroll: true,
        ...extra,
    } as EnrollViewModel;
}

export function createAcademyEnrollLegacyHintSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollLegacyHint');

    suite.test('有傳承提示：入學畫面提示列帶出戰法名與 Lv1', () => {
        const text = enrollView(vm({ legacyHints: ['火攻', '連環'] })).texts.acEnrollHint;
        assert.isTrue(text.includes('火攻') && text.includes('連環') && text.includes('Lv1'), `提示列：${text}`);
    });

    suite.test('沒有傳承提示：提示列沒有師承字樣、不留空行', () => {
        const none = enrollView(vm({ legacyHints: [] })).texts.acEnrollHint;
        const missing = enrollView(vm({})).texts.acEnrollHint;
        assert.equals('', none);
        assert.equals('', missing);
    });

    suite.test('和年齡提示並存時分兩行', () => {
        const text = enrollView(vm({ yearsShort: 1, legacyHints: ['火攻'] })).texts.acEnrollHint;
        assert.equals(2, text.split('\n').length);
    });

    return suite;
}

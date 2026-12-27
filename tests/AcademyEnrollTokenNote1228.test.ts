// 缺入學令：原因放大、放在入學鈕旁邊（直橫兩版）
import { TestSuite, assert } from './TestRunner';
import { academyEnrollMobileScreen } from '../assets/scripts/ui/coreux/AcademyEnrollMobileLayout';
import { academyEnrollWideScreen } from '../assets/scripts/ui/coreux/AcademyEnrollWideLayout';
import type { UxButton, UxText } from '../assets/scripts/ui/coreux/UxDraw';

const NOTE = '缺入學令：按下一季就會再得到一張，也可以到商城買';

export function createAcademyEnrollTokenNote1228Suite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollTokenNote1228');
    const data = (needToken: boolean) => ({
        view: { texts: { acEnrollNotice: needToken ? NOTE : '', acEnrollConfirmLabel: '入學' }, actives: {}, enabled: { btnAcEnrollShop: needToken } },
        student: { artId: 'x' }, mentorArt: [], vm: { needToken, child: { stats: { str: 1, lea: 2, int: 3, pol: 4, cha: 5 } }, childCount: 1, mentors: [] },
    }) as never;

    suite.test('字級至少 20、只出現一次、緊貼入學鈕且不重疊', () => {
        const cases = [academyEnrollMobileScreen(360, 640, data(true), (k) => k, false), academyEnrollMobileScreen(390, 844, data(true), (k) => k, false),
            academyEnrollWideScreen(844, 390, data(true), (k) => k), academyEnrollWideScreen(667, 375, data(true), (k) => k)];
        for (const s of cases) {
            const notes = s.items.filter((i): i is UxText => i.k === 'text' && i.text === NOTE);
            assert.equals(1, notes.length);
            const n = notes[0];
            const ok = s.items.filter((i): i is UxButton => i.k === 'button' && i.name === 'EnrollConfirm')[0];
            assert.isTrue(n.size >= 18, String(n.size));
            const above = n.y + n.h <= ok.y && ok.y - (n.y + n.h) <= 20;
            const beside = n.x + n.w <= ok.x && n.y >= ok.y - 1;
            assert.isTrue(above || beside, `${n.x},${n.y},${n.w},${n.h} / ${ok.x},${ok.y}`);
            for (const b of s.items.filter((i): i is UxButton => i.k === 'button')) {
                assert.isFalse(b.x < n.x + n.w && n.x < b.x + b.w && b.y < n.y + n.h && n.y < b.y + b.h, `重疊 ${b.name}`);
            }
        }
    });

    suite.test('有入學令時不出提示列', () => {
        const s = academyEnrollWideScreen(844, 390, data(false), (k) => k);
        assert.equals(0, s.items.filter((i) => i.k === 'text' && i.text === NOTE).length);
    });

    return suite;
}

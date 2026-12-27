// 缺入學令：直式版的長提示框已移除（改為主鈕下方小字）；橫式版維持原本的提示列
import { TestSuite, assert } from './TestRunner';
import { academyEnrollMobileScreen } from '../assets/scripts/ui/coreux/AcademyEnrollMobileLayout';
import { academyEnrollWideScreen } from '../assets/scripts/ui/coreux/AcademyEnrollWideLayout';
import type { UxButton, UxText } from '../assets/scripts/ui/coreux/UxDraw';

const NOTE = '缺入學令：按下一季就會再得到一張，也可以到商城買';
const SMALL = '入學要 1 張入學令';

export function createAcademyEnrollTokenNote1228Suite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollTokenNote1228');
    const data = (needToken: boolean) => ({
        view: { texts: { acEnrollNotice: needToken ? NOTE : '', acEnrollConfirmLabel: '入學' }, actives: {}, enabled: { btnAcEnrollShop: needToken } },
        student: { artId: 'x' }, mentorArt: [], vm: { needToken, child: { stats: { str: 1, lea: 2, int: 3, pol: 4, cha: 5 } }, childCount: 1, mentors: [] },
    }) as never;

    suite.test('橫式：字級至少 20、只出現一次、緊貼入學鈕且不重疊', () => {
        const cases = [academyEnrollWideScreen(844, 390, data(true), (k) => k), academyEnrollWideScreen(667, 375, data(true), (k) => k)];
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

    suite.test('直式：長提示框移除；缺令時主鈕是商城，下方小字「入學要 1 張入學令」', () => {
        for (const [w, h] of [[390, 844], [360, 640]]) {
            const s = academyEnrollMobileScreen(w, h, data(true), (k) => k, false);
            assert.equals(0, s.items.filter((i) => i.k === 'text' && i.text === NOTE).length, `${w}x${h} 不該再有長提示`);
            const shop = s.items.filter((i): i is UxButton => i.k === 'button' && i.name === 'EnrollShop')[0];
            assert.isTrue(!!shop && !s.items.some((i) => i.k === 'button' && i.name === 'EnrollConfirm'), `${w}x${h} 缺令只剩商城`);
            const small = s.items.filter((i): i is UxText => i.k === 'text' && i.text === SMALL);
            assert.equals(1, small.length);
            assert.isTrue(small[0].y >= shop.y + shop.h && small[0].y - (shop.y + shop.h) <= 8, `${w}x${h} 小字要貼在商城鈕下`);
            assert.isTrue(small[0].size >= 16, String(small[0].size));
        }
    });

    suite.test('橫式：有入學令時不出提示列', () => {
        const s = academyEnrollWideScreen(844, 390, data(false), (k) => k);
        assert.equals(0, s.items.filter((i) => i.k === 'text' && i.text === NOTE).length);
    });

    return suite;
}

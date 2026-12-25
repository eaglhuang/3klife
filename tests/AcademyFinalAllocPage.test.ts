/**
 * AcademyFinalAllocPage.test.ts — 期末加點新頁面：版面（直拿／橫拿）、推薦分配、+10、二次確認、長按停止。
 */
import { assert, TestSuite } from './TestRunner';
import { academyFinalAllocLayout } from '../assets/scripts/ui/coreux/AcademyFinalAllocLayout';
import { AcademyFinalAllocFlow, AcademyHoldRepeater } from '../assets/scripts/ui/core/AcademyFinalAllocFlow';
import { academyFinalAllocPageView } from '../assets/scripts/ui/core/AcademyFinalAllocPageModel';
import { createFinalAllocState, remainingPointsOf, resolveAcademyOugi } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocation';
import type { UxButton, UxItem, UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const ZH: Record<string, string> = {
    'ui.academy.finalalloc.title': '期末加點', 'ui.academy.finalalloc.remaining': '剩餘 {remaining}／{total} 點',
    'ui.academy.finalalloc.confirm': '確定分配', 'ui.academy.finalalloc.reset': '重來',
    'ui.academy.finalalloc.warn_yes': '仍要確定', 'ui.academy.finalalloc.warn_no': '繼續分配',
    'ui.academy.finalalloc.warn_unspent': '還有 {remaining} 點沒分配，沒分的點會留著買戰法。確定結束？',
    'ui.academy.finalalloc.ougi.locked_grade_too_low': '畢業評級 A 以上才能解鎖奧義', 'ui.ultimate.label': '奧義',
    'ui.nurture.stat.str': '武力', 'ui.nurture.stat.lea': '統率', 'ui.nurture.stat.int': '智力', 'ui.nurture.stat.pol': '政治', 'ui.nurture.stat.cha': '魅力',
};
const STATS = { str: 114, lea: 90, int: 80, pol: 70, cha: 60 };
const flowOf = (points: number): AcademyFinalAllocFlow => new AcademyFinalAllocFlow(
    STATS, createFinalAllocState({ skillPoints: 0, knowledgePoints: points }), resolveAcademyOugi({ grade: 'C' }),
);
const viewOf = (flow: AcademyFinalAllocFlow) => academyFinalAllocPageView(flow, {
    lookup: (k) => ZH[k] ?? k, studentPaths: ['sprites/generals/students/student_teen_m_full'], studentShadow: 's', pulse: new Set<string>(),
});
const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const overlap = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

export function createAcademyFinalAllocPageSuite(): TestSuite {
    const suite = new TestSuite('AcademyFinalAllocPage (期末加點頁)');

    suite.test('版面：375×812、412×892、812×375 不重疊、在安全區、鈕≥44、字≥16、只有一顆主鈕', () => {
        const tall = { left: 0, right: 0, top: 47, bottom: 34 };
        const cases: [number, number, typeof tall][] = [
            [375, 812, tall], [412, 892, tall], [812, 375, { left: 44, right: 44, top: 0, bottom: 34 }],
        ];
        const plain = flowOf(148);
        plain.add('str', 16);
        const warned = flowOf(3);
        warned.confirm();
        for (const [w, h, ins] of cases) for (const design of [1, w > h ? 1080 / h : 1920 / w]) for (const flow of [plain, warned]) {
            const tag = `${w}x${h}*${design.toFixed(2)}${flow.warning ? ' warn' : ''}`;
            const r = academyFinalAllocLayout(w * design, h * design, viewOf(flow), { left: ins.left * design, right: ins.right * design, top: ins.top * design, bottom: ins.bottom * design });
            const k = r.frame.scale / design;
            const inSafe = (i: UxRect): boolean => i.x * k >= ins.left - 0.01 && (i.x + i.w) * k <= w - ins.right + 0.01
                && i.y * k >= ins.top - 0.01 && (i.y + i.h) * k <= h - ins.bottom + 0.01;
            const bs = buttons(r.items);
            assert.equals(18, bs.length, `${tag} 鈕數`);
            assert.equals('BtnConfirm', bs.filter((b) => b.style === 'gold').map((b) => b.name).join(','), `${tag} 主鈕`);
            const texts = r.items.filter((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text');
            const icons = r.items.filter((i) => i.k === 'image' && i.path.indexOf('stat-icons') >= 0);
            assert.equals(5, icons.length, `${tag} 屬性圖示`);
            bs.forEach((b, i) => {
                assert.isTrue(inSafe(b), `${tag} ${b.name} 出安全區`);
                assert.isTrue(b.h * k >= 44 && b.w * k >= 44, `${tag} ${b.name} ${b.w * k}x${b.h * k}`);
                assert.isTrue(b.size! * k >= 14, `${tag} ${b.name} 字 ${b.size! * k}`);
                for (const c of bs.slice(i + 1)) assert.isFalse(overlap(b, c), `${tag} ${b.name} 疊 ${c.name}`);
                for (const t of [...texts, ...icons]) assert.isFalse(overlap(t, b), `${tag} ${b.name} 被壓到`);
            });
            texts.forEach((t, i) => {
                assert.isTrue(inSafe(t), `${tag} ${t.text} 出安全區`);
                assert.isTrue(t.size * k >= 16, `${tag} ${t.text} 字 ${t.size * k}`);
                for (const c of texts.slice(i + 1)) assert.isFalse(overlap(t, c), `${tag} ${t.text} 疊 ${c.text}`);
            });
            const img = r.items.find((i) => i.k === 'image' && i.path.indexOf('students') >= 0)!;
            assert.isTrue(img.h * k >= 100, `${tag} 立繪高 ${img.h * k}`);
            for (const t of [...texts, ...bs, ...icons]) assert.isFalse(overlap(img, t), `${tag} 立繪被蓋`);
        }
    });

    suite.test('推薦分配：平均分、把點分完、保留已點的、超過上限停在 30', () => {
        const f = flowOf(148);
        f.recommend();
        assert.equals(0, remainingPointsOf(f.state));
        assert.equals('30,30,30,29,29', [f.state.alloc.str, f.state.alloc.lea, f.state.alloc.int, f.state.alloc.pol, f.state.alloc.cha].join(','));
        const kept = flowOf(12);
        kept.add('cha', 8);
        kept.recommend();
        assert.equals(8, kept.state.alloc.cha);
        assert.equals(0, remainingPointsOf(kept.state));
        const over = flowOf(200);
        over.recommend();
        assert.equals(50, remainingPointsOf(over.state));
        assert.equals(false, viewOf(over).canRecommend);
    });

    suite.test('+10：一次加 10，不超過剩餘點與上限', () => {
        const f = flowOf(35);
        f.add('str', 10);
        assert.equals(10, f.state.alloc.str);
        f.add('str', 10);
        f.add('str', 10);
        f.add('str', 10);
        assert.equals(30, f.state.alloc.str);
        f.add('lea', 10);
        assert.equals(5, f.state.alloc.lea);
    });

    suite.test('二次確認：沒分完先提醒（鈕字換掉、不能推薦），再按才結束', () => {
        const f = flowOf(5);
        assert.equals('warn', f.confirm());
        const v = viewOf(f);
        assert.equals(true, v.warning);
        assert.equals('仍要確定', v.confirmLabel);
        assert.equals('繼續分配', v.resetLabel);
        assert.equals(false, v.canRecommend);
        assert.equals('done', f.confirm());
        assert.equals('推薦分配', v.recommendLabel);
    });

    suite.test('長按：過了延遲才連加、放開就停、加不動自己停、連加後放開不算單擊', () => {
        let queue: { id: number; fn: () => void }[] = [];
        let next = 1;
        const hold = new AcademyHoldRepeater(
            (fn) => { queue.push({ id: next, fn }); return next++; },
            (id) => { queue = queue.filter((q) => q.id !== id); },
        );
        const run = (): void => { queue.shift()?.fn(); };
        const f = flowOf(4);
        const step = (): boolean => { const before = f.state; f.add('int', 1); return before !== f.state; };

        hold.start(step);
        hold.stop();
        assert.equals(0, queue.length, '短按放開後沒有排程');
        assert.equals(false, hold.consumeClick(), '短按算單擊');

        hold.start(step);
        run();
        run();
        hold.stop();
        assert.equals(2, f.state.alloc.int);
        assert.equals(0, queue.length, '放開後停止');
        assert.equals(true, hold.consumeClick());

        hold.start(step);
        for (let i = 0; i < 10; i++) run();
        assert.equals(4, f.state.alloc.int);
        assert.equals(0, queue.length, '加不動就停');
    });

    return suite;
}

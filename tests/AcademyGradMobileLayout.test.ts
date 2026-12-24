/**
 * AcademyGradMobileLayout.test.ts — 學府畢業成績直式手機版：元素在畫面內、文字與按鈕不重疊、返回右上、收下右下且高 ≥ 60、橫式不走手機版。
 */
import { assert, TestSuite } from './TestRunner';
import { academyGradScreen, type AcademyGradView } from '../assets/scripts/ui/coreux/AcademyGradLayout';
import type { UxButton, UxItem, UxRect, UxText } from '../assets/scripts/ui/coreux/UxDraw';

const VIEW: AcademyGradView = {
    title: '學府・結業',
    subtitle: '學府・結業（第 36 回合）',
    heroName: '大喬',
    heroId: 'da-qiao',
    grade: 'B',
    scoreLabel: '結業評級分 596（B）',
    stats: [
        { label: '武力', value: 70, pct: 70 },
        { label: '統率', value: 64, pct: 64 },
        { label: '智力', value: 88, pct: 88 },
        { label: '政治', value: 52, pct: 52 },
        { label: '魅力', value: 91, pct: 91 },
    ],
    tactics: ['奇策', '空位', '空位'],
    tacticsLimit: '戰法（3 格）',
    factors: ['未取得', '未取得'],
    factorsLimit: '傳承因子（2 格）',
    closeLabel: '收下',
};

const SIZES: [number, number][] = [[390, 844], [412, 892], [360, 640], [360, 600]];

function overlap(a: UxRect, b: UxRect): boolean {
    const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return x > 0.5 && y > 0.5;
}

function buttons(items: UxItem[]): UxButton[] { return items.filter((i): i is UxButton => i.k === 'button'); }
function texts(items: UxItem[]): UxText[] { return items.filter((i): i is UxText => i.k === 'text'); }

export function createAcademyGradMobileLayoutSuite(): TestSuite {
    const suite = new TestSuite('AcademyGradMobileLayout (畢業成績手機版)');

    for (const [w, h] of SIZES) {
        suite.test(`${w}x${h}：元素都在畫面內、文字彼此與按鈕不重疊`, () => {
            const s = academyGradScreen(w, h, VIEW);
            assert.isTrue(s.frame.portrait);
            const { w: fw, h: fh } = s.frame;
            const rects: UxRect[] = [...texts(s.items), ...buttons(s.items)];
            for (const r of rects) {
                assert.isTrue(r.x >= -0.5 && r.y >= -0.5, `起點出界：${JSON.stringify(r)}`);
                assert.isTrue(r.x + r.w <= fw + 0.5 && r.y + r.h <= fh + 0.5, `超出畫面：${JSON.stringify(r)}`);
            }
            const ts = texts(s.items);
            for (let i = 0; i < ts.length; i++) {
                for (let j = i + 1; j < ts.length; j++) {
                    assert.isFalse(overlap(ts[i], ts[j]), `文字重疊：${ts[i].text} 與 ${ts[j].text}`);
                }
                for (const b of buttons(s.items)) {
                    assert.isFalse(overlap(ts[i], b), `文字與按鈕重疊：${ts[i].text} 與 ${b.name}`);
                }
            }
        });

        suite.test(`${w}x${h}：返回右上、收下右下且高 ≥ 60、字至少 14`, () => {
            const s = academyGradScreen(w, h, VIEW);
            const back = buttons(s.items).find((b) => b.name === 'GradBack');
            const close = buttons(s.items).find((b) => b.name === 'GradClose');
            assert.isTrue(!!back && !!close, '缺返回或收下鈕');
            const { safe } = s.frame;
            assert.equals('close', back!.action);
            assert.equals('close', close!.action);
            assert.isTrue(back!.x + back!.w >= safe.x + safe.w - 12, '返回不在右側');
            assert.isTrue(back!.y <= safe.y + 16, '返回不在上方');
            assert.isTrue(close!.x + close!.w >= safe.x + safe.w - 12, '收下不在右側');
            assert.isTrue(close!.y + close!.h >= safe.y + safe.h - 16, '收下不在下方');
            assert.isTrue(back!.h >= 60 && close!.h >= 60, '按鈕高小於 60');
            for (const t of texts(s.items)) assert.isTrue(t.size >= 14, `文字「${t.text}」小於 14`);
        });
    }

    suite.test('橫式不走手機版：沒有返回鈕，原版面的收下鈕仍在', () => {
        const s = academyGradScreen(1600, 816, VIEW);
        assert.isFalse(s.frame.portrait, '應為橫式');
        const names = buttons(s.items).map((b) => b.name);
        assert.isFalse(names.includes('GradBack'));
        assert.isTrue(names.includes('GradClose'));
    });

    return suite;
}

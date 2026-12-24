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

    for (const [w, h] of SIZES) {
        suite.test(`${w}x${h}：立繪寬＝畫面寬×1.4、等比、排在返回鈕之下；臉在中央且不被標題與返回擋住`, () => {
            const s = academyGradScreen(w, h, VIEW);
            const { w: fw } = s.frame;
            const idx = s.items.findIndex((i) => i.k === 'image' && !!i.portrait);
            assert.isTrue(idx >= 0, '缺立繪');
            const img = s.items[idx] as Extract<UxItem, { k: 'image' }>;
            const p = img.portrait!;
            assert.isTrue(Math.abs(p.w - fw * 1.4) < 0.5, `立繪寬不是畫面寬×1.4：${p.w} / ${fw}`);
            assert.isTrue(Math.abs(p.h - p.w * 1.5) < 0.5, '立繪高寬比不是 1.5');
            const back = s.items.findIndex((i) => i.k === 'button' && i.name === 'GradBack');
            assert.isTrue(idx < back, '立繪應排在返回鈕之下');
            const faceX = p.x + 0.527 * p.w;
            const faceTop = p.y + 0.153 * p.h;
            const face: UxRect = { x: faceX - p.w * 0.08, y: faceTop, w: p.w * 0.16, h: p.h * 0.08 };
            assert.isTrue(Math.abs(faceX - fw / 2) < 0.5, `臉不在中央：${faceX}`);
            const backBtn = s.items.find((i) => i.k === 'button' && i.name === 'GradBack') as UxButton;
            assert.isFalse(overlap(face, backBtn), '臉被返回鈕擋住');
            for (const t of texts(s.items)) if (t.size >= 21) assert.isFalse(overlap(face, t), `臉被標題擋住：${t.text}`);
            const stamp = s.items.find((i) => i.k === 'dot' && i.w === 82);
            if (stamp) assert.isFalse(overlap(face, stamp), '評級章擋臉');
            const opaque = s.items.filter((i) => i.k === 'box' && i.paint?.fill === '#ffffff');
            assert.isTrue(opaque.length >= 2, '資訊卡應為不透明');
        });
    }

    return suite;
}

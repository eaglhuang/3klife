/**
 * AcademyEventPageLongOption1226.test.ts — 季事件（回合 5/14/23 抽的同一個池）長選項不縮字、提示字有底卡。
 *
 * 四語全部季事件選項實際排一次：字要 ≥14 CSS px，而且文字要放得進按鈕（放不下時繪製端會自動縮字）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { academyEventPageLayout, type AcademyEventPageView } from '../assets/scripts/ui/coreux/AcademyEventPageLayout';
import { UX_LINE, uxLineCount, uxTextWidth, type UxButton, type UxItem, type UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const DATA = path.resolve(__dirname, '../assets/resources');
/** 打包版實拍：橫拿邏輯高 375 只佔畫面約 354 CSS px */
const LETTERBOX = 354 / 375;
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const ZERO = { left: 0, right: 0, top: 0, bottom: 0 };
const WIDE = { left: 44, right: 44, top: 0, bottom: 21 };

function readJson(file: string): any {
    return JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf-8'));
}

function textsOf(locale: string): Record<string, string> {
    const out: Record<string, string> = {};
    const walk = (node: Record<string, any>, prefix: string): void => {
        for (const [k, v] of Object.entries(node)) {
            if (v && typeof v === 'object') walk(v, `${prefix}${k}.`);
            else out[prefix + k] = v as string;
        }
    };
    walk(readJson(`i18n/${locale}.json`), '');
    for (const f of fs.readdirSync(path.join(DATA, 'i18n/parts')).filter((n) => n.endsWith(`.${locale}.json`))) walk(readJson(`i18n/parts/${f}`), '');
    return out;
}

const overlap = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

function check(w: number, h: number, insets: typeof ZERO, labels: string[], hint: string, tag: string): void {
    const view: AcademyEventPageView = {
        mode: 'pick', kicker: '季事件', title: '硯台結冰', scene: '', hint, labels, picked: null, confirmLabel: '就這個',
        studentPaths: ['sprites/generals/students/student_teen_m_chibi'], studentShadow: 'sprites/generals/shadow',
    };
    const r = academyEventPageLayout(w, h, view, insets);
    const k = r.frame.scale * (w > h ? LETTERBOX : 1);
    const bs = r.items.filter((i): i is UxButton => i.k === 'button');
    for (const b of bs.filter((x) => x.action !== 'confirm')) {
        const size = b.size!;
        assert.isTrue(size * k >= 14, `${tag} 字 ${(size * k).toFixed(1)} ${b.label}`);
        if (b.wrap) assert.isTrue(uxLineCount(b.label!, size, b.w - 16) * size * UX_LINE <= b.h - 8, `${tag} 按鈕不夠高 ${b.label}`);
        else assert.isTrue(uxTextWidth(b.label!, size) <= b.w - 12, `${tag} 單行放不下會被縮字 ${b.label}`);
    }
    const t = r.items.find((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text' && i.text === hint)!;
    assert.isTrue(!!t && t.size * k >= 14, `${tag} 提示字`);
    assert.isTrue(uxLineCount(hint, t.size, t.w) * t.size * UX_LINE <= t.h + 0.01, `${tag} 提示字放不下`);
    const card = r.items.find((i) => i.k === 'box' && i.style === 'paper' && i.x <= t.x && i.y <= t.y && i.x + i.w >= t.x + t.w && i.y + i.h >= t.y + t.h) as UxRect | undefined;
    assert.isTrue(!!card, `${tag} 提示字沒有底卡`);
    for (const b of bs) {
        assert.isFalse(overlap(card!, b), `${tag} 底卡壓到按鈕`);
        assert.isTrue(b.y + b.h <= r.frame.safe.y + r.frame.safe.h + 0.01, `${tag} 按鈕出界`);
        for (const c of bs) if (c !== b) assert.isFalse(overlap(b, c), `${tag} 兩鈕相疊`);
    }
    assert.isTrue(card!.y >= r.frame.safe.y, `${tag} 提示出界`);
}

export function createAcademyEventPageLongOptionSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventPageLongOption1226（季事件長選項）');
    const ids: string[] = readJson('data/academy-growth-rules.json').seasonEvent.pool.map((e: { id: string }) => e.id);
    const sweep = (sizes: [number, number][], insets: typeof ZERO): void => {
        for (const locale of LOCALES) {
            const t = textsOf(locale);
            const hint = t['ui.academy.int.hint.choice'];
            assert.isTrue(!!hint && ids.length > 0, `${locale} 缺資料`);
            for (const id of ids) {
                const labels = [t[`ui.academy.flow.season.${id}.a`], t[`ui.academy.flow.season.${id}.b`]];
                assert.isTrue(labels.every(Boolean), `${locale} ${id} 缺選項文字`);
                for (const [w, h] of sizes) check(w, h, insets, labels, hint, `${locale} ${id} ${w}x${h}`);
            }
        }
    };

    suite.test('橫拿 812x375／892x412：四語全部選項不縮字、提示字有底卡', () => sweep([[812, 375], [892, 412]], WIDE));
    suite.test('直拿 375x667／412x892：同樣成立', () => sweep([[375, 667], [412, 892]], ZERO));
    suite.test('短選項直拿、橫拿維持原樣：單行、左右並排、高 88', () => {
        for (const [w, h] of [[390, 844], [812, 375]]) {
            const view: AcademyEventPageView = { mode: 'pick', kicker: '季事件', title: '路邊的瘦貓', scene: '', hint: '請選一個', labels: ['分牠一半', '帶回宿舍'], picked: null, confirmLabel: '就這個', studentPaths: ['p'], studentShadow: 's' };
            const bs = academyEventPageLayout(w, h, view).items.filter((i): i is UxButton => i.k === 'button' && i.action !== 'confirm');
            assert.isTrue(bs.length === 2 && bs[0].y === bs[1].y && bs.every((b) => !b.wrap && b.h === 88), `${w}x${h}`);
        }
    });

    return suite;
}

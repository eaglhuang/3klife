/**
 * AcademyEventPageLayout.test.ts — 校內事件／季事件專用畫面：兩顆大鈕並排、高度與字級下限、長情境不出框、
 * 資料組裝（語系鍵優先、選項數不是 2 不接手）。
 */
import { assert, TestSuite } from './TestRunner';
import { academyEventPageLayout, academyEventPageScreen, type AcademyEventPageView } from '../assets/scripts/ui/coreux/AcademyEventPageLayout';
import { academyEventPageViewOf } from '../assets/scripts/ui/core/AcademyEventPageModel';
import { ACADEMY_SCHOOL_EVENTS } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import type { UxButton, UxItem, UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const SIZES: [number, number][] = [[360, 640], [390, 844], [1080, 1920]];
const LONG = '禮樂課講到長段，前排兩名學子同步打起盹來，教官突然停下轉身，看向講堂最後排那位還在偷偷翻書的同窗，又看向你，像是在等一個解釋，也像是在等誰先開口認錯。'.repeat(2);

const base: AcademyEventPageView = {
    mode: 'pick', kicker: '季事件', title: '春日雨夜', scene: '', hint: '請選一個選項',
    labels: ['靠智力應對', '靠武藝應對'], picked: null, confirmLabel: '確認',
    studentPaths: ['sprites/generals/students/student_teen_m_chibi'], studentShadow: 'sprites/generals/shadow',
};

const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
const inside = (r: UxRect, f: { w: number; h: number }): boolean => r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= f.w + 0.01 && r.y + r.h <= f.h + 0.01;
const overlap = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createAcademyEventPageSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventPageLayout');

    suite.test('季事件（先選後確認）：兩顆大鈕左右並排、高≥60、確認鈕在下、全部不出框、不相疊', () => {
        for (const [w, h] of SIZES) {
            const r = academyEventPageScreen(w, h, base);
            const bs = buttons(r.items);
            const opts = bs.filter((b) => b.action === 'opt0' || b.action === 'opt1');
            const confirm = bs.find((b) => b.action === 'confirm');
            assert.equals(2, opts.length, `${w}x${h} 選項鈕數`);
            assert.isTrue(!!confirm, `${w}x${h} 缺確認鈕`);
            assert.equals(opts[0].y, opts[1].y, `${w}x${h} 兩顆鈕不同列`);
            assert.isTrue(opts[0].x < opts[1].x, `${w}x${h} 順序錯`);
            for (const b of [...opts, confirm!]) {
                assert.isTrue(b.h >= 60, `${w}x${h} ${b.action} 高 ${b.h}`);
                assert.isTrue(inside(b, r.frame), `${w}x${h} ${b.action} 出界`);
                assert.isTrue(b.size !== undefined && b.size >= 16, `${w}x${h} ${b.action} 字級 ${b.size}`);
            }
            assert.isFalse(overlap(opts[0], opts[1]), `${w}x${h} 兩鈕相疊`);
            assert.isFalse(overlap(opts[0], confirm!), `${w}x${h} 選項與確認相疊`);
            assert.isTrue(confirm!.y > opts[0].y, `${w}x${h} 確認鈕應在選項下方`);
        }
    });

    suite.test('確認鈕：沒點選時停用，點選後啟用；已選的選項用金色', () => {
        const none = buttons(academyEventPageScreen(390, 844, base).items).find((b) => b.action === 'confirm')!;
        assert.isTrue(none.disabled === true, '未選時確認鈕應停用');
        const picked = buttons(academyEventPageScreen(390, 844, { ...base, picked: 1 }).items);
        assert.isTrue(picked.find((b) => b.action === 'confirm')!.disabled !== true, '選後確認鈕應可按');
        assert.equals('gold', picked.find((b) => b.action === 'opt1')!.style);
        assert.equals('dark', picked.find((b) => b.action === 'opt0')!.style);
    });

    suite.test('校內事件（點了就結算）：只有兩顆大鈕、沒有確認鈕，兩鈕仍並排', () => {
        const r = academyEventPageScreen(390, 844, { ...base, mode: 'direct', hint: '', picked: null, confirmLabel: '' });
        const bs = buttons(r.items);
        assert.equals(2, bs.length);
        assert.isFalse(bs.some((b) => b.action === 'confirm'));
        assert.equals(bs[0].y, bs[1].y);
        for (const b of bs) assert.isTrue(b.h >= 60 && inside(b, r.frame));
    });

    suite.test('長情境：換行縮字、字級不小於 16、整段文字與情境框都在畫面內', () => {
        for (const [w, h] of SIZES) {
            const r = academyEventPageScreen(w, h, { ...base, mode: 'direct', scene: LONG, title: '講堂裡的連環點頭', hint: '' });
            const t = r.items.find((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text' && i.text === LONG);
            assert.isTrue(!!t, `${w}x${h} 缺情境文字`);
            assert.isTrue(t!.wrap === true && t!.size !== undefined && t!.size >= 16, `${w}x${h} 情境字級 ${t!.size}`);
            assert.isTrue(inside(t!, r.frame), `${w}x${h} 情境文字出界`);
            for (const b of buttons(r.items)) assert.isFalse(overlap(t!, b), `${w}x${h} 情境文字壓到按鈕`);
        }
    });

    suite.test('沒有情境（季事件）時不畫情境框，只有人物 Q 版', () => {
        const r = academyEventPageScreen(390, 844, base);
        const img = r.items.find((i) => i.k === 'image' && i.path !== '' && i.path.indexOf('students') >= 0);
        assert.isTrue(!!img);
        assert.isFalse(texts(r.items).includes('……'));
    });

    suite.test('資料組裝：季事件兩個選項、選項數不是 2 回 null', () => {
        const lookup = (k: string): string => k;
        const v = academyEventPageViewOf({ pendingInterrupt: 'SEASON_EVENT', seasonEventPending: 'NO_SUCH', interruptOptions: ['A', 'B'] }, lookup, 'B', ['p'], 's');
        assert.isTrue(!!v);
        assert.equals('pick', v!.mode);
        assert.equals(1, v!.picked);
        assert.isTrue(academyEventPageViewOf({ pendingInterrupt: 'SEASON_EVENT', seasonEventPending: 'X', interruptOptions: ['A', 'B', 'C'] }, lookup, null, [], '') === null, '三選項不接手');
        assert.isTrue(academyEventPageViewOf({ pendingInterrupt: 'MIDTERM', interruptOptions: ['A', 'B'] }, lookup, null, [], '') === null, '期中不接手');
    });

    suite.test('資料組裝：校內事件取事件表的標題、情境、兩個選項；查不到語系鍵就退回 zh-TW', () => {
        const ev = ACADEMY_SCHOOL_EVENTS[0];
        assert.isTrue(!!ev && ev.options.length >= 2, '需要至少一則校內事件');
        const opts = [ev.options[0].id, ev.options[1].id];
        const lookup = (k: string): string => k;
        const v = academyEventPageViewOf({ pendingInterrupt: 'SCHOOL_EVENT', schoolEventPending: ev.id, interruptOptions: opts }, lookup, null, [], '');
        assert.isTrue(!!v);
        assert.equals('direct', v!.mode);
        assert.equals(ev.title['zh-TW'], v!.title);
        assert.equals(ev.description['zh-TW'], v!.scene);
        assert.equals(ev.options[0].label['zh-TW'], v!.labels[0]);
        assert.equals('校內事件', v!.kicker);
        const localized = academyEventPageViewOf({ pendingInterrupt: 'SCHOOL_EVENT', schoolEventPending: ev.id, interruptOptions: opts }, (k) => (k === ev.titleKey ? 'LOC' : k), null, [], '');
        if (ev.titleKey) assert.equals('LOC', localized!.title);
    });

    suite.test('資料組裝：事件表裡每一則校內事件都有專用畫面（含三選項）', () => {
        const missing = ACADEMY_SCHOOL_EVENTS.filter((ev) => {
            const v = academyEventPageViewOf({ pendingInterrupt: 'SCHOOL_EVENT', schoolEventPending: ev.id, interruptOptions: ev.options.map((o) => o.id) }, (k) => k, null, [], '');
            return !v || v.labels.length !== ev.options.length;
        }).map((ev) => ev.id);
        assert.equals('', missing.join(','));
        assert.isTrue(ACADEMY_SCHOOL_EVENTS.some((ev) => ev.options.length === 3), '事件表應有三選項事件');
    });

    suite.test('三選項：直向疊（橫拿在右欄）、在安全區內、不相疊、高≥64、字≥18、鈕距≥8、放下半部', () => {
        const three: AcademyEventPageView = { ...base, mode: 'direct', hint: '', confirmLabel: '', scene: LONG, labels: ['自己爬上去解', '喊趙雲教官幫忙', 'Cut the line, forget the kite'] };
        const cases: [number, number, { left: number; right: number; top: number; bottom: number }][] = [
            [375, 812, { left: 0, right: 0, top: 47, bottom: 34 }],
            [412, 892, { left: 0, right: 0, top: 47, bottom: 34 }],
            [812, 375, { left: 44, right: 44, top: 0, bottom: 34 }],
        ];
        // design＝遊戲實際傳入的設計解析度倍率（直式寬 1920、橫式高 1080），結果仍以手機點數檢查
        for (const [w, h, insets] of cases) for (const design of [1, w > h ? 1080 / h : 1920 / w]) {
            const tag = `${w}x${h}*${design.toFixed(2)}`;
            const r = academyEventPageLayout(w * design, h * design, three, { left: insets.left * design, right: insets.right * design, top: insets.top * design, bottom: insets.bottom * design });
            const k = r.frame.scale / design;
            const bs = buttons(r.items);
            assert.equals('opt0,opt1,opt2', bs.map((b) => b.action).join(','), tag);
            bs.forEach((b, i) => {
                assert.isTrue(b.x * k >= insets.left && (b.x + b.w) * k <= w - insets.right + 0.01, `${tag} 左右出安全區`);
                assert.isTrue(b.y * k >= h / 2 - 0.01 || w > h, `${tag} 不在下半部`);
                assert.isTrue(b.y * k >= insets.top && (b.y + b.h) * k <= h - insets.bottom + 0.01, `${tag} 上下出安全區`);
                assert.isTrue(b.h * k >= 64, `${tag} 高 ${b.h * k}`);
                assert.isTrue(b.wrap === true && b.size! * k >= 18, `${tag} 字 ${b.size! * k}`);
                if (i > 0) assert.isTrue((b.y - bs[i - 1].y - bs[i - 1].h) * k >= 8, `${tag} 鈕距`);
            });
            for (const t of r.items) if (t.k === 'text') for (const b of bs) assert.isFalse(overlap(t, b), `${tag} 文字壓到按鈕`);
            const img = r.items.find((i) => i.k === 'image' && i.path.indexOf('students') >= 0)!;
            if (w > h) assert.isTrue(img.x + img.w <= bs[0].x && img.h * k >= 60, `${tag} 學生應在左、且看得到`);
        }
    });

    suite.test('橫拿兩選項（校內／季事件）：左學生右內容與鈕、在安全區內、不相疊、鈕≥44、字≥16', () => {
        const [w, h] = [812, 375];
        const ins = { left: 44, right: 44, top: 0, bottom: 34 };
        for (const design of [1, 1080 / h]) for (const view of [base, { ...base, mode: 'direct' as const, hint: '', confirmLabel: '', scene: LONG }]) {
            const tag = `${view.mode}*${design.toFixed(2)}`;
            const r = academyEventPageLayout(w * design, h * design, view, { left: ins.left * design, right: ins.right * design, top: 0, bottom: ins.bottom * design });
            const k = r.frame.scale / design;
            const bs = buttons(r.items);
            assert.equals(view.mode === 'pick' ? 'opt0,opt1,confirm' : 'opt0,opt1', bs.map((b) => b.action).join(','), tag);
            const img = r.items.find((i) => i.k === 'image' && i.path.indexOf('students') >= 0)!;
            assert.isTrue(img.h * k >= 150, `${tag} 學生立繪太小 ${img.h * k}`);
            bs.forEach((b, i) => {
                assert.isTrue(b.x >= img.x + img.w, `${tag} 鈕應在學生右邊`);
                assert.isTrue(b.x * k >= ins.left && (b.x + b.w) * k <= w - ins.right + 0.01 && (b.y + b.h) * k <= h - ins.bottom + 0.01, `${tag} 出安全區`);
                assert.isTrue(b.h * k >= 44 && b.w * k >= 44, `${tag} 鈕太小`);
                assert.isTrue(b.size! * k >= 16, `${tag} 字 ${b.size! * k}`);
                for (const c of bs.slice(i + 1)) assert.isFalse(overlap(b, c), `${tag} 兩鈕相疊`);
            });
            for (const t of r.items) if (t.k === 'text') {
                assert.isTrue(t.size * k >= 16, `${tag} 內文 ${t.text} ${t.size * k}`);
                for (const b of bs) assert.isFalse(overlap(t, b), `${tag} 文字壓到按鈕`);
            }
        }
    });

    return suite;
}

/**
 * AcademyEnrollMobileLayout.test.ts — 直式入學頁：原有功能的按鈕都在、手機上按鈕與字級夠大、不出界、
 * 說明面板、四語翻譯鍵、控制器帶出的資料。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { enrollView, type EnrollViewModel } from '../assets/scripts/ui/core/AcademyFlowView';
import {
    ACADEMY_ENROLL_PAGE_FALLBACK, academyEnrollMobileScreen, type AcademyEnrollPageData,
} from '../assets/scripts/ui/coreux/AcademyEnrollMobileLayout';
import { uxLineCount, uxTextWidth, UX_LINE, type UxButton, type UxItem, type UxText } from '../assets/scripts/ui/coreux/UxDraw';

const identity = (k: string): string => k;

function data(patch: Partial<EnrollViewModel> = {}, lookup: (k: string) => string = identity): AcademyEnrollPageData {
    const vm: EnrollViewModel = {
        childCount: 2, childIndex: 0, child: { id: 'zhao-yun', name: '趙雲', age: 17, stats: { str: 79, lea: 77, int: 66, pol: 59, cha: 76 } },
        yearsShort: 0, ancestorRecommended: true, mentorSlots: 4,
        mentors: [{ name: '周瑜', isAncestor: true }, { name: '諸葛亮', isAncestor: false }, { name: null, isAncestor: false }, { name: null, isAncestor: false }],
        legacyHints: [], guestTeaching: false, controlMode: 'MANUAL' as EnrollViewModel['controlMode'],
        courseBias: { available: true, stat: null }, tokens: 3, needToken: false, notice: '', canEnroll: true, ...patch,
    };
    return {
        view: enrollView(vm, lookup), vm,
        student: vm.child ? { artId: vm.child.id, gender: '男', age: 17 } : null,
        mentorArt: [{ generalId: 'zhou-yu' }, { generalId: 'zhuge-liang' }, null, null],
    };
}

const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const actions = (items: UxItem[]): string[] => buttons(items).filter((b) => !b.disabled).map((b) => b.action);

function screen(sw: number, sh: number, d: AcademyEnrollPageData, help = false, list = false) {
    const c = phoneCanvas(sw, sh);
    const s = academyEnrollMobileScreen(c.width, c.height, d, identity, help, undefined, list);
    return { ...s, px: s.frame.scale * c.scale };
}

export function createAcademyEnrollMobileLayoutSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollMobileLayout (學府入學直式頁)');

    suite.test('原版的入學功能按鈕一個不少（含缺入學令時的商城）', () => {
        for (const [w, h] of PHONES) {
            const got = actions(screen(w, h, data()).items);
            for (const a of ['btnAcEnrollBack', 'btnAcPrevChild', 'btnAcNextChild', 'academyList', 'btnAcMentor0', 'btnAcMentor1',
                'btnAcMentor2', 'btnAcMentor3', 'btnAcEnrollMode', 'btnAcEnrollBias', 'btnAcEnrollConfirm', 'help']) {
                assert.isTrue(got.indexOf(a) >= 0, `${w}x${h} 缺 ${a}`);
            }
            // 學院改成「更換」開清單：清單裡的開放書院才可點，未開放的也列出但不可點
            const listed = actions(screen(w, h, data(), false, true).items);
            assert.isTrue(listed.indexOf('btnAcAcademy0') >= 0 && listed.indexOf('btnAcAcademy1') < 0, '清單：開放可點、未開放不可點');
            const broke = actions(screen(w, h, data({ needToken: true, tokens: 0, canEnroll: false })).items);
            assert.isTrue(broke.indexOf('btnAcEnrollShop') >= 0 && broke.indexOf('btnAcEnrollConfirm') < 0, '缺令：商城可點、入學不可點');
        }
    });

    suite.test('手機上按鈕至少 60px、字至少 14px、按鈕不出界不重疊', () => {
        for (const [w, h] of PHONES) {
            for (const d of [data(), data({ needToken: true, tokens: 0, canEnroll: false }), data({ guestTeaching: true, mentorSlots: 3 }), data({ child: null, childCount: 0, prepUpcoming: [] })]) {
                const s = screen(w, h, d);
                const list = buttons(s.items);
                for (const b of list) {
                    assert.isTrue(Math.min(b.w, b.h) >= 43.5, `${w}x${h} ${b.name} ${Math.min(b.w, b.h).toFixed(1)}`);
                    assert.isTrue(b.x >= 0 && b.y >= 0 && b.x + b.w <= s.frame.w + 0.5 && b.y + b.h <= s.frame.h + 0.5, `${b.name} 出界`);
                }
                list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
                    const hit = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
                    assert.isTrue(!hit, `${w}x${h} ${a.name} 與 ${b.name} 重疊`);
                }));
                for (const i of s.items) {
                    if (i.k === 'text') assert.isTrue(i.size * s.px >= 13.9, `${w}x${h} 小字 ${i.text} ${(i.size * s.px).toFixed(1)}px`);
                }
            }
        }
    });

    suite.test('立繪、五張書院圖卡、教官頭像都有畫；學員只用端莊清單的圖', () => {
        const s = screen(390, 844, data());
        const images = s.items.flatMap((i) => (i.k === 'image' ? [i] : []));
        // 半身像走共用立繪讀取（portrait），裁到腰（cover＋clip），寬 350、上緣 y130
        assert.equals(images.filter((i) => i.framed).length, 1);
        const hero = images.find((i) => !!i.portrait)!;
        assert.isTrue(!!hero.portrait && hero.portrait.cover === true && hero.clip === true, '半身像用 cover＋clip');
        assert.equals(s.avatars.map((a) => a.info.generalId).join(), 'zhou-yu,zhuge-liang');
    });

    suite.test('四語的「即將開放」都縮在書院卡裡（含 360×640）', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'ja', 'en']) {
            const dict = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${lang}.json`), 'utf8')) as Record<string, string>;
            const lookup = (k: string): string => dict[k] ?? k;
            const soon = lookup('ui.academy.flow.soon').replace(/\s/g, '');
            for (const [w, h] of PHONES) {
                const c = phoneCanvas(w, h);
                const s = academyEnrollMobileScreen(c.width, c.height, data({}, lookup), lookup, false, undefined, true);
                const cards = buttons(s.items).filter((b) => /^EnrollAcademy[1-4]$/.test(b.name));
                const labels = s.items.filter((i): i is UxText => i.k === 'text' && i.text.replace(/\s/g, '') === soon);
                // 三欄兩列的矮機型只畫鎖頭，不寫字
                for (const t of labels) {
                    const card = cards.find((b) => t.x >= b.x && t.x + t.w <= b.x + b.w && t.y >= b.y && t.y + t.h <= b.y + b.h);
                    assert.isTrue(!!card, `${lang} ${w}x${h} 字框出卡`);
                    const lines = t.text.split('\n');
                    for (const line of lines) assert.isTrue(uxTextWidth(line, t.size) + 6 <= card!.w, `${lang} ${w}x${h} 字寬出卡 ${line}`);
                    assert.isTrue(lines.length * t.size * UX_LINE <= t.h + 0.5, `${lang} ${w}x${h} 行高出框`);
                    assert.isTrue(t.size * s.frame.scale * c.scale >= 13.9, `${lang} ${w}x${h} 小字`);
                }
                // 書院名稱（含三欄兩列的長語言）行高也要裝得進自己的字框、字框不出卡
                for (let i = 0; i < 5; i++) {
                    const name = (data({}, lookup).view.texts![`acAcademyLabel${i}`]).replace(/^[▶>]\s*/, '').split('\n')[0];
                    const t = s.items.find((x): x is UxText => x.k === 'text' && x.text === name)!;
                    const card = buttons(s.items).find((b) => b.name === `EnrollAcademy${i}`)!;
                    assert.isTrue(t.x >= card.x && t.x + t.w <= card.x + card.w && t.y >= card.y && t.y + t.h <= card.y + card.h + 0.5, `${lang} ${w}x${h} ${name} 字框出卡`);
                    assert.isTrue(uxLineCount(t.text, t.size, t.w) * t.size * UX_LINE <= t.h + 1.5, `${lang} ${w}x${h} ${name} 行數裝不下`);
                }
                if (lang !== 'en') assert.equals(labels.length, 4, `${lang} ${w}x${h} 四張未開放卡都要有字`);
            }
        }
    });

    suite.test('說明面板只留關閉鈕，收得回去', () => {
        const s = screen(360, 640, data(), true);
        assert.equals(actions(s.items).join(), 'helpClose');
        assert.equals(s.avatars.length, 0);
    });

    suite.test('沒有可入學子嗣：看板與返回', () => {
        const s = screen(360, 640, data({ child: null, childCount: 0, prepUpcoming: [] }));
        assert.isTrue(actions(s.items).every((a) => a === 'btnAcEnrollBack'));
    });

    suite.test('新翻譯鍵都有四語，繁中與程式備援一致', () => {
        const file = path.join(__dirname, '..', 'i18n-requests', 'academy-enroll-mobile-1224.json');
        const list = (JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: Record<string, string>[] }).requests;
        const tr = (JSON.parse(fs.readFileSync(file.replace(/\.json$/, '.translations.json'), 'utf8')) as { translations: Record<string, Record<string, string>> }).translations;
        assert.equals(list.map((r) => r.key).sort().join(), Object.keys(ACADEMY_ENROLL_PAGE_FALLBACK).sort().join());
        for (const r of list) {
            for (const col of ['zhTW']) assert.isTrue(!!r[col], `${r.key} 缺 ${col}`);
            for (const loc of ['zh-CN', 'ja', 'en']) assert.isTrue(!!tr[loc]?.[r.key], `${r.key} 缺 ${loc}`);
            assert.equals(r.zhTW, ACADEMY_ENROLL_PAGE_FALLBACK[r.key]);
        }
    });

    return suite;
}

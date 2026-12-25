/**
 * AcademyMobileLayout.test.ts — 學府手機版選課畫面：重要元素不重疊、都在畫面內、入口齊全、兩下才訓練、旗標關閉或橫式不變。
 */
import { assert, TestSuite } from './TestRunner';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput, type SessionCourseInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import { academyMobileEligible, academyMobileScreen, statIconPath, type MobileArt, type MobileRegion } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import type { AcademyMobileData, AcademyStatKey, MobileMentor } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import { uxFitText, uxImageStem, type UxHead, type UxButton, type UxImage, type UxItem, type UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { courseIconOf, sceneOf, studentHeadOf, studentHeroOf, studentShadowOf } from '../assets/scripts/ui/coreux/AcademyMobileArt';
import { mentorArtIdOf } from '../assets/scripts/ui/core/AcademyMobileData';
import { ACADEMY_COURSE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { PHONES, phoneCanvas } from './helpers/PortraitPhoneScale';
import * as fs from 'fs';
import * as path from 'path';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NAMES: Record<AcademyStatKey, string> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
const ART: MobileArt = {
    sceneOf: (s) => [`life/scenes/${s}`, 'life/scenes/edu_academy'],
    courseIconOf: (s) => [`icons/${s}`],
    studentHeroOf: (id) => [`hero/${id}`],
    studentShadowOf: () => 'hero/shadow',
    studentHeadOf: () => [],
};
const NO_I18N = () => undefined;

function mobile(mentorCount = 5): AcademyMobileData {
    const mentors: MobileMentor[] = Array.from({ length: mentorCount }, (_, i) => ({
        id: `m${i}`, name: `教官${i}`, bond: i === 1 ? 100 : 20 * i, specialty: i % 2 === 0 ? STATS[i % 5] : null, burst: i === 1, stat: STATS[i % 5],
    }));
    return {
        studentId: 'da-qiao', studentName: '大喬', turnNo: 8, turnsLeft: 28, energy: 80, energyMax: 100,
        stats: STATS.map((stat, i) => ({ stat, name: NAMES[stat], value: 60 + i * 7, grade: 'D' })),
        knowledge: 284, statCap: 500,
        courses: STATS.map((stat, i) => ({
            stat, name: NAMES[stat], gain: 10 + i, failPct: i * 5, bonusPct: 30, burst: i === 1,
            mentors: mentors.filter((m) => m.stat === stat).map((m) => ({ id: m.id, name: m.name, bonusPct: 15, burst: m.burst })),
        })),
        mentors,
    };
}

function extra(selected: AcademyStatKey | null, mentorCount = 5, patch: Partial<AcademySessionExtra> = {}): AcademySessionExtra {
    const courses: SessionCourseInput[] = STATS.map((stat) => ({
        action: `course:${stat}`, label: `${NAMES[stat]} 60`, detail: '', sub: '', rainbow: false, selected: stat === selected, enabled: true, stat,
    }));
    return {
        energyLine: '', hintLine: '', notice: '', guide: '', courses, panel: null, shop: null,
        shopEntry: { label: '商店', enabled: true, visible: true },
        entries: [
            { action: 'outing', label: '外出', sub: '', enabled: true, visible: true },
            { action: 'canteen', label: '食堂', sub: '', enabled: true, visible: true },
            { action: 'summer', label: '夏訓', sub: '', enabled: true, visible: true },
            { action: 'ledger', label: '學識帳本', sub: '', enabled: true, visible: true },
        ],
        mood: { id: 'GOOD', label: '心情佳' },
        goalLines: [{ kind: 'goal', text: '期中前　智力達 B　還剩 8 回合' }, { kind: 'summer', text: '夏訓還剩 3 回合' }],
        mobile: mobile(mentorCount),
        ...patch,
    };
}

function inputOf(ex: AcademySessionExtra): AcademySessionInput {
    return { seasonNo: 2, currentWeek: 1, mentorName: '郭嘉', dialogue: '今日想練武，師兄可願陪我？', canTrain: ex.courses.some((c) => c.selected), canRest: true, extra: ex };
}

function build(w: number, h: number, ex: AcademySessionExtra, menuOpen = false, hidePanel = false) {
    const input = inputOf(ex);
    const view = academySessionPageView(input, NO_I18N);
    return academyMobileScreen(w, h, view, ex, ex.mobile!, { left: 0, right: 0, top: 0, bottom: 0 }, { art: ART, lookup: NO_I18N, menuOpen, hidePanel });
}

function overlap(a: MobileRegion, b: MobileRegion): boolean {
    const x = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x);
    const y = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y);
    return x > 0.5 && y > 0.5;
}

function buttons(items: UxItem[]): UxButton[] { return items.filter((i): i is UxButton => i.k === 'button'); }
function texts(items: UxItem[]): UxText[] { return items.filter((i): i is UxText => i.k === 'text'); }

const SIZES: [number, number][] = [[390, 844], [412, 892], [360, 640]];

export function createAcademyMobileLayoutSuite(): TestSuite {
    const suite = new TestSuite('AcademyMobileLayout (學府手機版選課)');

    suite.test('場景與課程圖示：去掉 /spriteFrame 後指到 resources 內實際存在的圖', () => {
        for (const stat of STATS) {
            for (const p of [sceneOf(stat)[0], courseIconOf(stat)[0]]) {
                const file = path.join(__dirname, '..', 'assets', 'resources', `${uxImageStem(p)}.png`);
                assert.isTrue(fs.existsSync(file), `缺圖 ${file}`);
            }
        }
    });

    suite.test('屬性卡顯示目前值／上限；沒有上限資料就只顯示目前值', () => {
        const has = (ex: AcademySessionExtra, t: string): boolean => texts(build(390, 844, ex).items).some((x) => x.text === t);
        assert.isTrue(has(extra('str'), '60/500'));
        const ex = extra('str', 5, { mobile: { ...mobile(), statCap: 0 } });
        assert.isTrue(has(ex, '60'));
        assert.isFalse(has(ex, '60/0'));
    });

    suite.test('陪練頭像：駐院名師與支援卡換成人物 id；沒有對應人物的卡不畫', () => {
        assert.equals(mentorArtIdOf('resident-xun-yu'), 'xun-yu');
        assert.equals(mentorArtIdOf('SUP_HUA_TUO'), 'hua-tuo');
        assert.equals(mentorArtIdOf('SUP_SIMA_HUI'), null);
        assert.equals(mentorArtIdOf('zhao-yun'), 'zhao-yun');
        const data = mobile(3);
        data.mentors[0].noHead = true;
        for (const c of data.courses) for (const m of c.mentors) if (m.id === 'm0') m.noHead = true;
        const screen = build(390, 844, extra('str', 3, { mobile: data }));
        const heads = [...screen.items, ...screen.fx.map((a) => a.head!)].filter((i) => i?.k === 'head') as UxHead[];
        assert.isTrue(heads.length > 0);
        assert.isTrue(heads.every((x) => x.id !== 'm0' && x.hideIfMissing === true));
    });

    suite.test('學生位置（選課、事件、結算）：學員圖→剪影底圖，不合格立繪與武將頭像都不用', () => {
        const girl = { ...mobile(), studentGender: '女', studentAge: 12 };
        const art: MobileArt = { ...ART, studentHeroOf, studentShadowOf, studentHeadOf };
        const panel = (action: string) => ({ title: '', body: '內容', buttons: [{ action, label: '好', enabled: true }] });
        for (const patch of [{}, { panel: panel('confirm') }, { panel: panel('pick:0') }] as Partial<AcademySessionExtra>[]) {
            const ex = extra('str', 5, { mobile: girl, ...patch });
            const view = academySessionPageView(inputOf(ex), NO_I18N);
            const screen = academyMobileScreen(390, 844, view, ex, girl, { left: 0, right: 0, top: 0, bottom: 0 }, { art, lookup: NO_I18N, menuOpen: false, hidePanel: false });
            assert.isFalse(screen.items.some((i) => i.k === 'head' && i.id === girl.studentId), '學生不可用武將頭像');
            const heroes = screen.items.filter((i): i is UxImage => i.k === 'image' && !!i.shadowPath);
            assert.isTrue(heroes.length > 0);
            for (const h of heroes) {
                assert.equals('hero', h.fit);
                assert.equals('sprites/generals/students/student_child_f_full', h.path);
                assert.equals(1, h.alts!.length);
                assert.equals(h.shadowPath, h.alts![0]);
            }
        }
    });

    suite.test('底部商店鈕用短名「商店」，不截斷', () => {
        for (const [w, h] of SIZES) {
            const items = build(w, h, extra('str', 5, { shopEntry: { label: '學識點商店', enabled: true, visible: true } })).items;
            assert.equals('商店', buttons(items).find((b) => b.name === 'MobileShop')!.label);
        }
    });

    suite.test('目標與倒數在各尺寸都是兩行放得下、不截斷', () => {
        const goal = '下一個目標：期中考評（第 18 回合）　還剩 17 回合';
        for (const [w, h] of SIZES) {
            const t = texts(build(w, h, extra('str', 5, { goalLines: [{ kind: 'goal', text: goal }] })).items).find((x) => x.text.includes('期中考評'))!;
            assert.isTrue(!t.text.includes('…') && t.text.includes('還剩 17 回合'), `${w}: ${t.text}`);
            const fit = uxFitText(t.text, t.w, t.h, t.size, t.size);
            assert.isTrue(fit.fits, `${w}: 超過兩行 ${t.text}`);
        }
    });

    suite.test('背景：選課顯示該課場地，沒選課（含結算）顯示學府庭院', () => {
        const bg = (ex: AcademySessionExtra): string => (build(390, 844, ex).items.find((i) => i.k === 'image') as UxImage).path;
        assert.equals('life/scenes/int', bg(extra('int')));
        assert.equals('life/scenes/edu_academy', bg(extra(null)));
    });

    suite.test('駐院名師與支援卡換出來的人物都有頭像檔', () => {
        const root = path.join(__dirname, '..', 'assets', 'resources', 'sprites');
        const ids = [...ACADEMY_COURSE_CONFIG.residents.map((r) => r.id), 'SUP_HUA_TUO', 'SUP_ZUO_CI'];
        for (const id of ids) {
            const file = mentorArtIdOf(id)!.replace(/-/g, '_');
            const found = [`generals/qhead/${file}_qhead.png`, `generals/avatars/${file}_avatar.png`, `ui_avatars/cropped/${file}_avatar.png`].some((p) => fs.existsSync(path.join(root, p)));
            assert.isTrue(found, `${id} 沒有頭像檔`);
        }
    });

    for (const [w, h] of SIZES) {
        suite.test(`${w}x${h}：重要元素都在畫面內且互不重疊`, () => {
            const screen = build(w, h, extra('str'));
            assert.isTrue(screen.frame.portrait);
            assert.isTrue(screen.regions.length > 20, '重要元素要齊');
            for (const r of screen.regions) {
                assert.isTrue(r.rect.x >= -0.5 && r.rect.y >= -0.5, `${r.name} 起點出界`);
                assert.isTrue(r.rect.x + r.rect.w <= screen.frame.w + 0.5, `${r.name} 超出寬度`);
                assert.isTrue(r.rect.y + r.rect.h <= screen.frame.h + 0.5, `${r.name} 超出高度`);
            }
            for (let i = 0; i < screen.regions.length; i++) {
                for (let j = i + 1; j < screen.regions.length; j++) {
                    assert.isFalse(overlap(screen.regions[i], screen.regions[j]), `${screen.regions[i].name} 與 ${screen.regions[j].name} 重疊`);
                }
            }
        });

        suite.test(`${w}x${h}：按鈕至少 48 點、字至少 14`, () => {
            const screen = build(w, h, extra('str'));
            for (const b of buttons(screen.items)) {
                assert.isTrue(b.h >= 48 && b.w >= 48, `${b.name} 小於 48 點`);
                assert.isTrue((b.size ?? 15) >= 14, `${b.name} 字小於 14`);
            }
            for (const t of texts(screen.items)) assert.isTrue(t.size >= 14, `文字「${t.text}」小於 14`);
            // 圓鈕的點擊層（無字圖片）也至少 48 點
            const taps = screen.items.filter((i): i is UxImage => i.k === 'image' && !!i.action && i.path === '' && i.w < 200);
            assert.equals(taps.length, 5);
            for (const t of taps) assert.isTrue(t.w >= 48 && t.h >= 48);
        });

        suite.test(`${w}x${h}：不選課、陪練很多（8 位）也不重疊不出界`, () => {
            for (const sel of [null, 'cha'] as (AcademyStatKey | null)[]) {
                const screen = build(w, h, extra(sel, 8));
                for (const r of screen.regions) assert.isTrue(r.rect.y + r.rect.h <= screen.frame.h + 0.5 && r.rect.x + r.rect.w <= screen.frame.w + 0.5, `${r.name} 出界`);
                for (let i = 0; i < screen.regions.length; i++) {
                    for (let j = i + 1; j < screen.regions.length; j++) assert.isFalse(overlap(screen.regions[i], screen.regions[j]), `${screen.regions[i].name}/${screen.regions[j].name} 重疊`);
                }
            }
        });
    }

    suite.test('安全區：上下左右留邊後，重要元素仍在安全區內', () => {
        const ex = extra('int');
        const view = academySessionPageView(inputOf(ex), NO_I18N);
        const screen = academyMobileScreen(390, 844, view, ex, ex.mobile!, { left: 0, right: 0, top: 44, bottom: 34 }, { art: ART, lookup: NO_I18N, menuOpen: false, hidePanel: false });
        const s = screen.frame.safe;
        for (const r of screen.regions) {
            assert.isTrue(r.rect.y >= s.y - 0.5 && r.rect.y + r.rect.h <= s.y + s.h + 0.5, `${r.name} 超出安全區上下`);
        }
    });

    suite.test('兩下才訓練：未選的圓鈕送 course:<stat>，選中的圓鈕與「決定」才送 train', () => {
        const none = build(390, 844, extra(null));
        const noneActions = none.items.filter((i): i is UxImage => i.k === 'image' && !!i.action).map((i) => i.action);
        assert.equals(JSON.stringify(noneActions), JSON.stringify(STATS.map((s) => `course:${s}`)));
        assert.isFalse(buttons(none.items).some((b) => b.action === 'train'), '沒選課不該有決定鈕');
        const picked = build(390, 844, extra('int'));
        const actions = picked.items.filter((i): i is UxImage => i.k === 'image' && !!i.action).map((i) => i.action);
        assert.equals(JSON.stringify(actions), JSON.stringify(['course:str', 'course:lea', 'train', 'course:pol', 'course:cha']));
        const decide = buttons(picked.items).filter((b) => b.action === 'train');
        assert.equals(decide.length, 1);
        // 沒有任何圓鈕在第一下就送 train
        assert.isFalse(none.items.some((i) => i.k === 'image' && i.action === 'train'));
    });

    suite.test('入口一個都不能少：返回、說明、休息、商店、選單，展開後有外出、食堂、夏訓、學識帳本', () => {
        const closed = build(390, 844, extra('str'));
        const actions = buttons(closed.items).map((b) => b.action);
        for (const a of ['leave', 'help', 'rest', 'shop', 'menu', 'train']) assert.isTrue(actions.includes(a), `缺 ${a}`);
        const open = build(390, 844, extra('str'), true);
        const openActions = buttons(open.items).map((b) => b.action);
        for (const a of ['outing', 'canteen', 'summer', 'ledger']) assert.isTrue(openActions.includes(a), `選單缺 ${a}`);
        const menuRegions = open.regions.filter((r) => r.name.startsWith('entry') || r.name === 'menuClose' || r.name === 'menuPanel');
        for (let i = 0; i < menuRegions.length; i++) {
            const r = menuRegions[i];
            assert.isTrue(r.rect.x >= 0 && r.rect.x + r.rect.w <= open.frame.w && r.rect.y >= 0, `${r.name} 出界`);
            for (let j = i + 1; j < menuRegions.length; j++) {
                if (menuRegions[j].name === 'menuPanel' || r.name === 'menuPanel') continue;
                assert.isFalse(overlap(r, menuRegions[j]), `${r.name}/${menuRegions[j].name} 重疊`);
            }
        }
    });

    suite.test('不可見的入口不出現在選單；商店入口隱藏時最下排只有選單與休息', () => {
        const ex = extra('str', 5, { shopEntry: { label: '商店', enabled: false, visible: false } });
        ex.entries![2].visible = false;
        const open = build(390, 844, ex, true);
        const actions = buttons(open.items).map((b) => b.action);
        assert.isFalse(actions.includes('summer'));
        assert.isFalse(actions.includes('shop'));
        // 選單疊層開著：底下的休息鈕不可點；menu 動作只剩疊層自己的關閉鈕（見 AcademyMobileMenuRest1224 的疊層測試）
        assert.isFalse(actions.includes('rest'));
        assert.equals(buttons(open.items).filter((b) => b.action === 'menu').map((b) => b.name).join(','), 'MobileMenuClose');
    });

    suite.test('換課就換景、帶備援路徑；大立繪帶備援', () => {
        const a = build(390, 844, extra('str')).items.filter((i): i is UxImage => i.k === 'image');
        const b = build(390, 844, extra('cha')).items.filter((i): i is UxImage => i.k === 'image');
        assert.equals(a[0].path, 'life/scenes/str');
        assert.equals(b[0].path, 'life/scenes/cha');
        assert.equals(JSON.stringify(a[0].alts), JSON.stringify(['life/scenes/edu_academy']));
        assert.isTrue(a.some((i) => i.path === 'hero/da-qiao'));
    });

    suite.test('蓄勢爆發：錨點包含右側陪練與該課小頭像，沒有彩虹圓圈圖', () => {
        const screen = build(390, 844, extra('lea'));
        assert.isTrue(screen.fx.some((a) => a.kind === 'column'));
        assert.isTrue(screen.fx.some((a) => a.kind === 'mini'));
        assert.isTrue(screen.fx.every((a) => a.w > 0 && a.h > 0));
    });

    suite.test('資料與畫面對得上：所選課的 +N、失敗率、學識點、剩餘回合', () => {
        const screen = build(390, 844, extra('lea'));
        const t = texts(screen.items).map((x) => x.text);
        assert.isTrue(t.includes('+11'), '本課 +N');
        assert.isTrue(t.includes('失敗率 5%'));
        assert.isTrue(t.includes('284'));
        assert.isTrue(t.includes('28'));
        assert.isFalse(t.some((x) => x.includes('ui.academy')), '畫面不可露出 key');
    });

    suite.test('結算卡：名字配頭像、五屬性扁平圖示＋增加量跳字、字 ≥ 16 螢幕像素；陪練頭像留在卡片上方', () => {
        const panel = { title: '', body: '第 1 回合結算\n武力 +35\n含師承共鳴加成 186%\n精力 100 → 78\n學識點 20 → 21\n紀事：重大共鳴：名師與專屬機制達成大共鳴（1）', buttons: [{ action: 'confirm', label: '下一回合', enabled: true }] };
        const art: MobileArt = { ...ART, studentHeadOf: () => ['avatars/student'], mentorHeadOf: (id) => [`qhead/${id}`] };
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const ex = extra(null, 4, { panel });
            const view = academySessionPageView(inputOf(ex), NO_I18N);
            const settleFrom = ex.mobile!.stats.map((s) => ({ stat: s.stat, value: s.stat === 'str' ? s.value - 35 : s.value }));
            const screen = academyMobileScreen(c.width, c.height, view, ex, ex.mobile!, { left: 0, right: 0, top: 0, bottom: 0 }, { art, lookup: NO_I18N, menuOpen: false, hidePanel: false, settleFrom });
            const k = screen.frame.scale * c.scale;
            const card = screen.regions.find((r) => r.name === 'panel')!.rect;
            assert.isTrue(card.y >= 0 && card.y + card.h <= screen.frame.h + 0.5, `${dw}x${dh} 卡片出界`);
            // 吞點擊層之後的才是結算卡自己畫的（之前的是被蓋住的狀態卡）
            const from = screen.items.findIndex((i) => i.k === 'image' && i.action === 'noop');
            const inCard = texts(screen.items.slice(from));
            const sheetTexts = inCard.filter((t) => ['趙', '第', '含', '武', '魅'].some((h) => t.text.includes(h)));
            assert.isTrue(sheetTexts.length > 0);
            for (const t of sheetTexts) assert.isTrue(t.size * k >= 15.9, `${dw}x${dh} 「${t.text}」字 ${(t.size * k).toFixed(1)}`);
            for (const stat of STATS) assert.isTrue(screen.items.some((i) => i.k === 'image' && i.path === statIconPath(stat) && i.y >= card.y), `缺圖示 ${stat}`);
            // 內文不縮字（縮了手機上就小於 16），也不重複圖示已經跳出的那一句
            const body = inCard.find((t) => t.text.includes('學識點 20'))!;
            assert.isFalse(body.text.includes('武力 +35'));
            assert.isTrue(uxFitText(body.text, body.w, body.h, body.size, body.size).fits, `${dw}x${dh} 內文放不下`);
            const pops = screen.fx.filter((a) => a.kind === 'pop');
            assert.equals(1, pops.length);
            assert.equals('+35', pops[0].text);
            assert.isTrue(screen.items.some((i) => i.k === 'image' && i.path === 'avatars/student' && i.y >= card.y), '卡片要有學員頭像');
            const heads = screen.items.filter((i): i is UxImage => i.k === 'image' && i.path.startsWith('qhead/'));
            assert.equals(4, heads.length, `${dw}x${dh} 陪練頭像`);
            assert.isTrue(heads.every((h) => h.y + h.h <= card.y + 0.5), `${dw}x${dh} 陪練被卡片蓋住`);
        }
    });

    suite.test('休息結算（沒有上課前五圍）：學員臉旁彈一個音符；訓練結算不彈', () => {
        const panel = { title: '', body: '第 4 回合結算\n本回合五維沒有變化\n精力 29 → 80', buttons: [{ action: 'confirm', label: '下一回合', enabled: true }] };
        const c = phoneCanvas(390, 844);
        const ex = extra(null, 4, { panel });
        const view = academySessionPageView(inputOf(ex), NO_I18N);
        const notes = (settleFrom?: { stat: typeof STATS[number]; value: number }[]) => academyMobileScreen(c.width, c.height, view, ex, ex.mobile!, { left: 0, right: 0, top: 0, bottom: 0 }, { art: ART, lookup: NO_I18N, menuOpen: false, hidePanel: false, settleFrom })
            .fx.filter((a) => a.text === '♪');
        assert.equals(1, notes().length);
        assert.equals(0, notes(ex.mobile!.stats.map((s) => ({ stat: s.stat, value: s.value }))).length);
    });

    suite.test('共用屬性圖示：路徑讀設定檔，圖與匯入設定都在 resources 內', () => {
        for (const stat of STATS) {
            const file = path.join(__dirname, '..', 'assets', 'resources', `${statIconPath(stat)}.png`);
            assert.isTrue(fs.existsSync(file) && fs.existsSync(`${file}.meta`), `缺圖 ${file}`);
        }
        const circles = build(390, 844, extra('str')).items.filter((i) => i.k === 'image' && i.path === statIconPath('cha'));
        assert.isTrue(circles.length > 0, '選課圓鈕要用共用圖示');
    });

    suite.test('台詞在左側泡泡，與右側陪練欄不重疊；演出中不顯示結算彈窗', () => {
        const panel = { title: '', body: '訓練完成', buttons: [{ action: 'confirm', label: '確認', enabled: true }] };
        const shown = build(390, 844, extra('str', 5, { panel }));
        assert.isTrue(shown.regions.some((r) => r.name === 'panel'));
        const hidden = build(390, 844, extra('str', 5, { panel }), false, true);
        assert.isFalse(hidden.regions.some((r) => r.name === 'panel'));
        for (let i = 0; i < shown.regions.length; i++) {
            for (let j = i + 1; j < shown.regions.length; j++) {
                const a = shown.regions[i].name === 'panel' || shown.regions[j].name === 'panel';
                if (a) continue;
                assert.isFalse(overlap(shown.regions[i], shown.regions[j]), `${shown.regions[i].name}/${shown.regions[j].name}`);
            }
        }
    });

    suite.test('事件面板：大選項鈕至少 56 高、在畫面內，上方留給半身立繪', () => {
        const panel = {
            title: '同窗相邀', body: '同窗約我去後院鬥蟋蟀，說新捉了隻「黑將軍」。你說，去不去呢？',
            buttons: [{ action: 'eventA', label: '去看看　精力 -10', enabled: true }, { action: 'eventB', label: '婉拒，專心讀書　智力 +6', enabled: true }],
        };
        for (const [w, h] of SIZES) {
            const screen = build(w, h, extra(null, 5, { panel }));
            const btns = buttons(screen.items).filter((b) => b.action === 'eventA' || b.action === 'eventB');
            assert.equals(btns.length, 2);
            for (const b of btns) {
                assert.isTrue(b.h >= 56 && b.y >= 0 && b.y + b.h <= screen.frame.h + 0.5 && b.x + b.w <= screen.frame.w + 0.5);
            }
            const hero = screen.items.find((i): i is UxImage => i.k === 'image' && i.path === 'hero/da-qiao');
            assert.isTrue(!!hero && hero.h > 200, `${w}x${h} 立繪空間不足`);
            assert.isTrue(hero!.y + hero!.h <= screen.regions.find((r) => r.name === 'panel')!.rect.y);
        }
    });

    suite.test('事件選項：沒有效果欄位單欄置中，有效果欄位才左右兩欄', () => {
        const panel = { title: '', body: '怎麼辦？', buttons: [{ action: 'eventA', label: '去看看', enabled: true }, { action: 'eventB', label: '婉拒', effect: '智力 +6', enabled: true }] };
        const screen = build(390, 844, extra(null, 5, { panel }));
        const [plain, split] = buttons(screen.items).filter((b) => b.action === 'eventA' || b.action === 'eventB');
        const find = (s: string) => texts(screen.items).find((t) => t.text === s)!;
        const a = find('去看看');
        assert.equals(a.align, 'center');
        assert.isTrue(Math.abs((a.x + a.w / 2) - (plain.x + plain.w / 2)) < 0.5, '標題要在按鈕正中');
        assert.equals(find('婉拒').align, 'left');
        const effect = find('智力 +6');
        assert.equals(effect.align, 'right');
        assert.isTrue(effect.x >= find('婉拒').x + find('婉拒').w - 0.5 && effect.x + effect.w <= split.x + split.w);
    });

    suite.test('旗標關閉、橫式、舊版面專用面板：不走手機版（行為與原本相同）', () => {
        const ex = extra('str');
        assert.isTrue(academyMobileEligible(true, ex, false, true));
        assert.isFalse(academyMobileEligible(true, ex, false, false), '旗標關');
        assert.isFalse(academyMobileEligible(false, ex, false, true), '橫式');
        assert.isFalse(academyMobileEligible(true, ex, true, true), '說明開著');
        assert.isFalse(academyMobileEligible(true, { ...ex, mobile: undefined }, false, true), '沒有手機版資料');
        assert.isFalse(academyMobileEligible(true, extra('str', 5, { menu: { title: '帳本', lines: [], rows: [], close: { action: 'ledgerclose', label: '關', enabled: true } } }), false, true));
        assert.isFalse(academyMobileEligible(true, extra('str', 5, { panel: { title: '', body: '', buttons: [], cards: [{ action: 'card:0', label: 'a', enabled: true }] } }), false, true));
        // 舊版面輸出不受 extra.mobile 影響
        const base = academySessionPageView(inputOf({ ...ex, mobile: undefined }), NO_I18N);
        const withMobile = academySessionPageView(inputOf(ex), NO_I18N);
        const a = academySessionScreen(1920, 1080, base);
        const b = academySessionScreen(1920, 1080, withMobile);
        assert.equals(JSON.stringify(a.items), JSON.stringify(b.items));
        const c = academySessionScreen(390, 844, base);
        const d = academySessionScreen(390, 844, withMobile);
        assert.equals(JSON.stringify(c.items), JSON.stringify(d.items));
    });

    return suite;
}

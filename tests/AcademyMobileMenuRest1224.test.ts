/**
 * 學府手機直式版：選單疊層、外出／療養選單、休息後的結算與外出結果。
 * 以 1080x1920 設計畫布換算手機螢幕實際像素（PHONES 三種尺寸）：
 * 按鈕高 ≥ 56 螢幕像素、字 ≥ 14 螢幕像素、重要元素在畫面內且互不重疊。
 */
import { assert, TestSuite } from './TestRunner';
import { PHONES, phoneCanvas } from './helpers/PortraitPhoneScale';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput, type SessionMenuInput, type SessionOutingResult } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academyMobileScreen, type AcademyMobileScreen, type MobileArt, type MobileRegion } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import { academyMobilePanelScreen } from '../assets/scripts/ui/coreux/AcademyMobilePanels';
import type { AcademyMobileData, AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import type { UxButton, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NAMES: Record<AcademyStatKey, string> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
const ART: MobileArt = {
    sceneOf: (s) => [`life/scenes/${s}`, 'life/scenes/edu_academy'],
    courseIconOf: (s) => [`icons/${s}`],
    studentHeroOf: (id) => [`hero/${id}`],
    studentShadowOf: () => 'hero/shadow',
    studentHeadOf: () => [],
};
const NO_I18N = (): undefined => undefined;
/** 按鈕高下限（螢幕像素）：所有手機尺寸都 ≥ 60（360x640 矮機型原本只有約 53，已把按鈕高改成 68 設計單位） */
const MIN_TAP = 60;
/** 按鈕字下限（螢幕像素）：所有按鈕的字都 ≥ 14 */
const MIN_BTN_FONT = 14;
/** 一般文字下限（螢幕像素）：360x640 仍約 12.4（FONT 14 設計單位），沿用舊底線 */
const MIN_FONT_BY_WIDTH = (dw: number): number => (dw <= 360 ? 12 : 14);

function mobile(): AcademyMobileData {
    return {
        studentId: 'da-qiao', studentName: '大喬', turnNo: 8, turnsLeft: 28, energy: 80, energyMax: 100,
        stats: STATS.map((stat, i) => ({ stat, name: NAMES[stat], value: 60 + i * 7, grade: 'D' })),
        knowledge: 284, statCap: 500,
        courses: STATS.map((stat, i) => ({ stat, name: NAMES[stat], gain: 10 + i, failPct: i * 5, bonusPct: 30, burst: false, mentors: [] })),
        mentors: [],
    };
}

function extra(patch: Partial<AcademySessionExtra> = {}): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '',
        courses: STATS.map((stat) => ({ action: `course:${stat}`, label: NAMES[stat], detail: '', sub: '', rainbow: false, selected: stat === 'str', enabled: true, stat })),
        panel: null, shop: null,
        shopEntry: { label: '商店', enabled: true, visible: true },
        entries: [
            { action: 'outing', label: '外出', sub: '', enabled: true, visible: true },
            { action: 'canteen', label: '食堂', sub: '菜名　效果', enabled: true, visible: true },
            { action: 'summer', label: '夏訓', sub: '', enabled: true, visible: true },
            { action: 'ledger', label: '學識帳本', sub: '', enabled: true, visible: true },
        ],
        mood: { id: 'GOOD', label: '心情佳' },
        goalLines: [{ kind: 'goal', text: '期中前　智力達 B　還剩 8 回合' }],
        mobile: mobile(),
        ...patch,
    };
}

function inputOf(ex: AcademySessionExtra): AcademySessionInput {
    return { seasonNo: 2, currentWeek: 1, mentorName: '郭嘉', dialogue: '今日想練武，師兄可願陪我？', canTrain: true, canRest: true, extra: ex };
}

const NONE = { left: 0, right: 0, top: 0, bottom: 0 };

/** 主畫面（可選開選單）：以設計畫布 c.width×c.height 排版 */
function mainScreen(w: number, h: number, ex: AcademySessionExtra, menuOpen: boolean): AcademyMobileScreen {
    const view = academySessionPageView(inputOf(ex), NO_I18N);
    return academyMobileScreen(w, h, view, ex, ex.mobile!, NONE, { art: ART, lookup: NO_I18N, menuOpen, hidePanel: false });
}

/** 覆蓋面板（選單、外出結果）：走 AcademyMobilePanels */
function panelScreen(w: number, h: number, ex: AcademySessionExtra): AcademyMobileScreen {
    const view = academySessionPageView(inputOf(ex), NO_I18N);
    const s = academyMobilePanelScreen(w, h, NONE, view, ex, ex.mobile!, { art: ART, lookup: NO_I18N, helpOpen: false, helpTitle: '', helpBody: '', helpClose: '關閉' });
    if (!s) throw new Error('應有覆蓋面板');
    return s;
}

function buttons(items: UxItem[]): UxButton[] { return items.filter((i): i is UxButton => i.k === 'button'); }
function texts(items: UxItem[]): UxText[] { return items.filter((i): i is UxText => i.k === 'text'); }

/** 疊層開著時：只有疊層自己的按鈕與區域能點；底下的圖（action）與點擊區全部不見 */
function assertOnlyOverlayTappable(tag: string, s: AcademyMobileScreen, allowBtn: (name: string) => boolean, imageAction: string): void {
    for (const b of buttons(s.items)) assert.isTrue(allowBtn(b.name), `${tag} 疊層底下仍可點：按鈕 ${b.name}`);
    for (const i of s.items) {
        // noop 是確認矮卡自己的吞點擊層，不會觸發任何動作
        if (i.k === 'image' && i.action !== undefined && i.action !== 'noop') assert.equals(i.action, imageAction, `${tag} 疊層底下仍可點：圖 ${i.action}`);
    }
    for (const r of s.regions) {
        const ok = r.name === 'menuPanel' || r.name === 'menuClose' || r.name.startsWith('entry') || r.name === 'panel' || r.name === 'panelBtn0';
        assert.isTrue(ok, `${tag} 疊層底下仍有點擊區 ${r.name}`);
    }
}

function overlap(a: MobileRegion, b: MobileRegion): boolean {
    const x = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x);
    const y = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y);
    return x > 0.5 && y > 0.5;
}

/** 檢查按鈕：螢幕像素高寬、字級、在畫面內、彼此不重疊 */
function checkButtons(tag: string, s: AcademyMobileScreen, k: number, minTap: number, minFont: number, only?: (b: UxButton) => boolean, noOverlap = false): void {
    const bs = buttons(s.items).filter((b) => !only || only(b));
    for (const b of bs) {
        assert.isTrue(b.h * k >= minTap - 0.01, `${tag} ${b.name} 高 ${(b.h * k).toFixed(1)} < ${minTap}`);
        const bsize = b.size ?? 0;
        if (b.label) assert.isTrue(bsize * k >= MIN_BTN_FONT - 0.01, `${tag} ${b.name} 字 ${(bsize * k).toFixed(1)} < ${MIN_BTN_FONT}`);
        assert.isTrue(b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= s.frame.w + 0.01 && b.y + b.h <= s.frame.h + 0.01, `${tag} ${b.name} 出界`);
    }
    for (const t of texts(s.items)) assert.isTrue(t.size * k >= minFont - 0.01, `${tag} 文字「${t.text}」 ${(t.size * k).toFixed(1)} < ${minFont}`);
    if (noOverlap) return;
    for (let i = 0; i < bs.length; i++) {
        for (let j = i + 1; j < bs.length; j++) {
            const a = bs[i];
            const b = bs[j];
            const hit = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
            assert.isFalse(hit, `${tag} 按鈕重疊 ${a.name}/${b.name}`);
        }
    }
}

function checkRegions(tag: string, s: AcademyMobileScreen, only?: (r: MobileRegion) => boolean): void {
    const regs = s.regions.filter((r) => !only || only(r));
    for (const r of regs) {
        assert.isTrue(r.rect.x >= -0.5 && r.rect.y >= -0.5, `${tag} ${r.name} 起點出界`);
        assert.isTrue(r.rect.x + r.rect.w <= s.frame.w + 0.5 && r.rect.y + r.rect.h <= s.frame.h + 0.5, `${tag} ${r.name} 超出畫面`);
    }
    for (let i = 0; i < regs.length; i++) {
        for (let j = i + 1; j < regs.length; j++) {
            const a = regs[i];
            const b = regs[j];
            // 選單底下的點擊層（menu 列 action 的整頁擋層）不算重疊
            if (a.name === 'menuPanel' || b.name === 'menuPanel' || a.name === 'panel' || b.name === 'panel') continue;
            assert.isFalse(overlap(a, b), `${tag} ${a.name}/${b.name} 重疊`);
        }
    }
}

const OUTING_MENU: SessionMenuInput = {
    title: '外出與療養',
    lines: ['本季剩餘 3 次'],
    rows: [
        { action: 'outingpick:0', title: '集市', desc: '逛市集、聽閒話', effect: '心情+1　精力-10', reason: '', enabled: true },
        { action: 'outingpick:1', title: '茶館', desc: '喝茶聽說書、遇名士', effect: '心情+2～+3　精力-12', reason: '', enabled: true },
        { action: 'outingpick:2', title: '山坡', desc: '騎馬散心', effect: '心情+2　精力-15', reason: '本季外出次數已用完', enabled: false },
        { action: 'outingpick:3', title: '後園', desc: '該教官羈絆大幅增加', effect: '心情+1　精力-8', reason: '羈絆未達門檻', enabled: false },
        { action: 'outingpick:4', title: '靜心療養', desc: '清掉負面狀態，精力大幅回復', effect: '心情+3　精力+40', reason: '', enabled: true },
    ],
    close: { action: 'outingclose', label: '返回', enabled: true },
};

const OUTING_RESULT: SessionOutingResult = {
    heading: '外出', title: '茶館', line: '喝茶聽說書，遇見一位名士，談了一整個下午。',
    placeIconKey: 'teahouse', chips: [{ group: 'mood', key: 'GOOD', text: '心情+2' }, { group: 'stat', key: 'int', text: '智力+3' }, { group: 'text', key: '', text: '精力-12' }],
    encounter: '遇見名士：陳君', helpOpen: false, helpBody: '', closeLabel: '收下',
};

export function createAcademyMobileMenuRest1224Suite(): TestSuite {
    const suite = new TestSuite('AcademyMobileMenuRest1224 (學府手機直式：選單、休息結算、外出)');

    suite.test('選單疊層：各手機尺寸按鈕 ≥ 60 螢幕像素、按鈕字 ≥ 14、不出界不重疊', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const s = mainScreen(c.width, c.height, extra(), true);
            const k = s.frame.scale * c.scale;
            // 選單疊層自己的按鈕（列與關閉）要 56；底下主畫面的決定鈕等沿用既有 48 底線
            checkButtons(`選單 ${dw}x${dh}`, s, k, MIN_TAP, MIN_FONT_BY_WIDTH(dw), (b) => b.action.startsWith('entry') || b.name.startsWith('MobileEntry') || b.name === 'MobileMenuClose');
            // 只看選單疊層自己的區域；底下的主畫面區域被蓋住，不比
            checkRegions(`選單 ${dw}x${dh}`, s, (r) => r.name.startsWith('entry') || r.name === 'menuClose' || r.name === 'menuPanel');
            const actions = buttons(s.items).map((b) => b.action);
            for (const a of ['outing', 'canteen', 'summer', 'ledger', 'menu']) assert.isTrue(actions.includes(a), `${dw}x${dh} 缺 ${a}`);
        }
    });

    suite.test('選單疊層：開著時底下的按鈕、點圖、點擊區都不可點（只剩選單列與關閉、點外面收起）', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const s = mainScreen(c.width, c.height, extra(), true);
            assertOnlyOverlayTappable(`選單 ${dw}x${dh}`, s, (n) => n.startsWith('MobileEntry') || n === 'MobileMenuClose', 'menu');
            assert.isTrue(s.items.some((i) => i.k === 'image' && i.action === 'menu' && i.path === ''), '點選單外面要收起');
            // 點外面的收起層要蓋滿整個畫面（底部的決定、休息也在範圍內）
            const cover = s.items.find((i) => i.k === 'image' && i.action === 'menu');
            assert.isTrue(!!cover && cover.x <= 0 && cover.y <= 0 && cover.x + cover.w >= s.frame.w - 0.5 && cover.y + cover.h >= s.frame.h - 0.5, `${dw}x${dh} 收起層未蓋滿畫面`);
        }
    });

    suite.test('結算確認矮卡開著：底下的按鈕、點圖、點擊區都不可點，只剩確認鈕', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const ex = extra({ panel: { title: '', body: '休息了一回合，精力回復了一些。', buttons: [{ action: 'confirm', label: '收下', enabled: true }] } });
            const s = mainScreen(c.width, c.height, ex, false);
            assertOnlyOverlayTappable(`結算 ${dw}x${dh}`, s, (n) => n === 'MobilePanel0', 'confirm');
        }
    });

    suite.test('外出／療養選單（ex.menu）：五列＋返回，列高 ≥ 56、字 ≥ 14、不重疊；返回與關閉同動作', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const s = panelScreen(c.width, c.height, extra({ menu: OUTING_MENU }));
            const k = s.frame.scale * c.scale;
            const tag = `外出選單 ${dw}x${dh}`;
            checkButtons(tag, s, k, MIN_TAP, MIN_FONT_BY_WIDTH(dw));
            checkRegions(tag, s);
            const bs = buttons(s.items);
            assert.equals(bs.filter((b) => b.action.startsWith('outingpick:')).length, 5, `${tag} 應有五列`);
            assert.equals(bs.find((b) => b.name === 'MobileBack')?.action ?? '', 'outingclose', `${tag} 返回動作`);
            assert.equals(bs.find((b) => b.name === 'MobileMenuClose')?.action ?? '', 'outingclose', `${tag} 關閉動作`);
            // 不能去的列要帶出原因（不被截掉）
            assert.isTrue(bs.some((b) => (b.sub ?? '').includes('本季外出次數已用完')), `${tag} 原因要顯示`);
        }
    });

    suite.test('外出結果（ex.outingResult，休息／外出之後的結果小卡）：收下與？、返回同一套按鈕，高 ≥ 56、字 ≥ 14', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const s = panelScreen(c.width, c.height, extra({ outingResult: OUTING_RESULT }));
            const k = s.frame.scale * c.scale;
            const tag = `外出結果 ${dw}x${dh}`;
            checkButtons(tag, s, k, MIN_TAP, MIN_FONT_BY_WIDTH(dw));
            checkRegions(tag, s);
            const bs = buttons(s.items);
            assert.equals(bs.find((b) => b.name === 'MobileOutingClose')?.action ?? '', 'outingresult', `${tag} 收下動作`);
            assert.equals(bs.find((b) => b.name === 'MobileBack')?.action ?? '', 'outingresult', `${tag} 返回動作`);
            assert.isTrue(bs.some((b) => b.action === 'outinghelp'), `${tag} 要有？`);
        }
    });

    suite.test('休息後的結算（確認矮卡）：確認鈕 ≥ 60、字 ≥ 14、矮卡在畫面內，圓鈕與最下排收起', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const ex = extra({ panel: { title: '', body: '休息了一回合，精力回復了一些。', buttons: [{ action: 'confirm', label: '收下', enabled: true }] } });
            const s = mainScreen(c.width, c.height, ex, false);
            const k = s.frame.scale * c.scale;
            const tag = `休息結算 ${dw}x${dh}`;
            checkButtons(tag, s, k, MIN_TAP, MIN_FONT_BY_WIDTH(dw));
            checkRegions(tag, s);
            const confirm = buttons(s.items).find((b) => b.action === 'confirm');
            assert.isTrue(!!confirm, `${tag} 要有確認鈕`);
            assert.isTrue(confirm!.h * k >= MIN_TAP, `${tag} 確認鈕太矮`);
            assert.isFalse(buttons(s.items).some((b) => b.action === 'rest'), `${tag} 結算時不應有休息鈕`);
        }
    });

    return suite;
}

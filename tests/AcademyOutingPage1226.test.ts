/**
 * 學府外出選單／外出結果：直拿、橫拿都是白瓷釉版面。
 * 畫布尺寸照實機走：方向的設計尺寸＋縮放策略算出可見設計尺寸與 1 設計單位＝幾個 css px，不直接餵手機 css 尺寸。
 */
import { ResolutionPolicy } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { academyMobilePanelScreen } from '../assets/scripts/ui/coreux/AcademyMobilePanels';
import { AcademyProgressReviewPage } from '../assets/scripts/ui/coreux/AcademyProgressReviewPage';
import { academyProgressReviewLayout } from '../assets/scripts/ui/coreux/AcademyProgressReviewLayout';
import { academyProgressReviewView, buildAcademyProgressReviewViewModel } from '../assets/scripts/ui/core/AcademyProgressReviewView';
import { redrawsOnResize } from '../assets/scripts/ui/core/SelfRedrawingScreens';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import { academySessionPageView, type AcademySessionExtra, type SessionMenuInput, type SessionOutingResult } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { uxFitText, type UxFrame, type UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const LANDSCAPE: ReadonlyArray<readonly [number, number]> = [[812, 375], [892, 412], [718, 354], [798, 391]];
const PORTRAIT: ReadonlyArray<readonly [number, number]> = [[360, 640], [375, 812], [412, 892]];

/** 手機畫面 fw×fh（css）→ 畫布可見設計尺寸與換算倍率 */
function canvas(fw: number, fh: number): { width: number; height: number; css: number } {
    const [dw, dh] = fw > fh ? [1920, 1080] : [1080, 1920];
    const policy = pickResolutionPolicy(fw, fh, dw, dh);
    const css = policy === ResolutionPolicy.FIXED_WIDTH ? fw / dw : policy === ResolutionPolicy.FIXED_HEIGHT ? fh / dh : Math.min(fw / dw, fh / dh);
    return { width: fw / css, height: fh / css, css };
}

const MENU: SessionMenuInput = {
    title: '外出與療養', lines: ['本季剩餘 0 次'],
    rows: [
        { action: 'outingpick:0', title: '集市', desc: '逛市集、聽閒話', effect: '心情 +11　精力 +6～+8', reason: '本季外出次數已用完', enabled: false },
        { action: 'outingpick:1', title: '茶館', desc: '喝茶聽說書、遇名士', effect: '心情 +10～+14　精力 +5～+8', reason: '', enabled: true },
        { action: 'outingpick:2', title: '山坡', desc: '騎馬散心', effect: '心情 +10～+13　精力 +5～+9', reason: '', enabled: true },
        { action: 'outingpick:3', title: '後園', desc: '該教官羈絆大幅增加', effect: '心情 +10～+12　精力 +5～+9', reason: '', enabled: true },
        { action: 'outingpick:4', title: '靜心療養', desc: '清掉負面狀態，精力大幅回復', effect: '心情 +5　精力 +15～+25', reason: '', enabled: true },
    ],
    close: { action: 'outingclose', label: '返回', enabled: true },
};

const SUMMER: SessionMenuInput = {
    title: '夏訓方針', lines: ['選一個方針，夏訓期間不能更改', '精力 57 / 100'],
    rows: ['文院', '武館', '政堂', '兼修'].map((title, i) => ({ action: `summerpick:${i}`, title, desc: '智、政為主，適合謀士、內政路線', effect: '主修智 ×1.5、政 ×1.5、其餘 ×0.8；外出事件 0 次', reason: '', enabled: true })),
    close: { action: 'summerclose', label: '返回', enabled: true },
};

const LEDGER: SessionMenuInput = {
    title: '學識點帳本', lines: ['目前 120 點', '本季收入 48 點', '第 1 回合　訓練 +8　第 2 回合　清談 +12\n第 3 回合　事件 +6　第 4 回合　訓練 +8', '下一個可買：八陣圖（還差 30 點）'],
    rows: [], close: { action: 'ledgerclose', label: '返回', enabled: true },
};

const RESULT: SessionOutingResult = {
    heading: '外出', title: '茶館聽書', line: '喝茶聽說書，遇見一位名士，從黃巾舊事談到兵法，一整個下午都捨不得走。', placeIconKey: 'teahouse',
    chips: [{ group: 'stat', key: 'int', text: '+3' }, { group: 'text', key: 'mood', text: '心情+12' }, { group: 'text', key: 'energy', text: '精力+6' }],
    encounter: '遇見名士：水鏡先生　好感 +5', helpOpen: false, helpBody: '外出會讓心情變好、恢復精力，偶爾還會遇到人或小事件，數字是這次的變化。', closeLabel: '收下',
};

const extraOf = (patch: Partial<AcademySessionExtra>): AcademySessionExtra => ({
    energyLine: '', hintLine: '', notice: '', guide: '', courses: [], panel: null, shop: null, menu: null, portraitId: '', shopEntry: { label: '', enabled: false, visible: false }, entries: [], ...patch,
} as unknown as AcademySessionExtra);

type Screen = { frame: UxFrame; items: UxItem[] };

/** 修業頁（橫拿，以及手機版旗標關時的直拿） */
function sessionPage(c: { width: number; height: number }, ex: AcademySessionExtra): Screen {
    const view = academySessionPageView({ seasonNo: 1, currentWeek: 4, mentorName: '水鏡先生', dialogue: '', canTrain: true, canRest: true, extra: ex }, () => undefined);
    return academySessionScreen(c.width, c.height, view);
}

/** 手機版直拿的覆蓋面板 */
function mobilePanel(c: { width: number; height: number }, ex: AcademySessionExtra): Screen {
    const view = academySessionPageView({ seasonNo: 1, currentWeek: 4, mentorName: '', dialogue: '', canTrain: true, canRest: true, extra: ex }, () => undefined);
    const s = academyMobilePanelScreen(c.width, c.height, { left: 0, right: 0, top: 0, bottom: 0 }, view, ex, { courses: [] } as never,
        { art: { sceneOf: () => [] } as never, lookup: () => undefined, helpOpen: false, helpTitle: '', helpBody: '', helpClose: '關閉' });
    if (!s) throw new Error('應有覆蓋面板');
    return s;
}

/** 整頁是白瓷釉：每顆鈕都自帶淺色底與金邊（或亮面鈕），沒有舊深色樣式；鈕≥44、字≥14 css、不出界不重疊 */
function check(tag: string, s: Screen, css: number): void {
    const k = s.frame.scale * css;
    const buttons = s.items.filter((i) => i.k === 'button');
    for (const i of s.items) {
        if (i.k === 'button') {
            assert.isTrue(!!i.paint, `${tag} ${i.name} 還是舊樣式 ${i.style}`);
            assert.isTrue(i.h * k >= 44 - 0.01 && i.w * k >= 44 - 0.01, `${tag} ${i.name} ${(i.w * k).toFixed(1)}×${(i.h * k).toFixed(1)}`);
            if (i.label) assert.isTrue((i.size ?? 0) * k >= 14 - 0.01, `${tag} ${i.name} 字 ${((i.size ?? 0) * k).toFixed(1)}`);
            if (i.sub) assert.isTrue((i.subSize ?? 0) * k >= 14 - 0.01, `${tag} ${i.name} 副字 ${((i.subSize ?? 0) * k).toFixed(1)}`);
            assert.isTrue(i.x >= -0.5 && i.y >= -0.5 && i.x + i.w <= s.frame.w + 0.5 && i.y + i.h <= s.frame.h + 0.5, `${tag} ${i.name} 出界`);
        }
        if (i.k === 'text') assert.isTrue(i.size * k >= 14 - 0.01, `${tag} 「${i.text}」 ${(i.size * k).toFixed(1)}`);
    }
    for (let a = 0; a < buttons.length; a++) {
        for (let b = a + 1; b < buttons.length; b++) {
            const p = buttons[a], q = buttons[b];
            assert.isFalse(p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5, `${tag} 重疊 ${(p as { name: string }).name}/${(q as { name: string }).name}`);
        }
    }
}

/** 一句話有畫出來（按鈕字或文字項），沒有被截掉 */
const shows = (s: Screen, text: string): boolean => s.items.some((i) => (i.k === 'text' && i.text.includes(text))
    || (i.k === 'button' && `${i.label ?? ''}\n${i.sub ?? ''}`.includes(text)));

export function createAcademyOutingPage1226Suite(): TestSuite {
    const suite = new TestSuite('AcademyOutingPage1226');
    const paths = [
        ['修業頁橫拿', sessionPage, LANDSCAPE], ['修業頁直拿', sessionPage, PORTRAIT], ['手機版直拿', mobilePanel, PORTRAIT],
    ] as const;

    for (const [label, draw, phones] of paths) {
        suite.test(`${label}：外出／夏訓／帳本選單是白瓷釉版面，鈕≥44、字≥14、內容不截`, () => {
            for (const [w, h] of phones) {
                const c = canvas(w, h);
                for (const menu of [MENU, SUMMER, LEDGER]) {
                    const tag = `${label} ${w}x${h} ${menu.title}`;
                    const s = draw(c, extraOf({ menu }));
                    check(tag, s, c.css);
                    const actions = s.items.filter((i) => i.k === 'button').map((i) => (i as { action: string }).action);
                    for (const row of menu.rows) {
                        assert.isTrue(actions.includes(row.action), `${tag} 缺 ${row.action}`);
                        assert.isTrue(shows(s, row.title), `${tag} 缺「${row.title}」`);
                        assert.isTrue(shows(s, row.reason || row.effect), `${tag} 缺「${row.reason || row.effect}」`);
                        if (!row.reason) assert.isTrue(shows(s, row.desc), `${tag} 缺「${row.desc}」`);
                    }
                    if (menu.rows.length === 0) for (const line of menu.lines) assert.isTrue(shows(s, line), `${tag} 缺「${line}」`);
                    assert.isTrue(actions.includes(menu.close.action), `${tag} 缺返回`);
                }
            }
        });

        suite.test(`${label}：外出結果與說明是白瓷釉版面，鈕≥44、字≥14`, () => {
            for (const [w, h] of phones) {
                const c = canvas(w, h);
                for (const helpOpen of [false, true]) {
                    const tag = `${label} ${w}x${h} 結果${helpOpen ? '說明' : ''}`;
                    const s = draw(c, extraOf({ outingResult: { ...RESULT, helpOpen } }));
                    check(tag, s, c.css);
                    const actions = s.items.filter((i) => i.k === 'button').map((i) => (i as { action: string }).action);
                    assert.isTrue(actions.includes('outingresult') && actions.includes('outinghelp'), `${tag} 要有收下與？`);
                    for (const t of helpOpen ? [RESULT.helpBody] : [RESULT.title, RESULT.line, RESULT.encounter, '心情+12']) assert.isTrue(shows(s, t), `${tag} 缺「${t}」`);
                }
            }
        });
    }

    suite.test('學府進度回顧：直拿、橫拿都是白瓷釉整頁，鈕≥44、字≥14，內容齊全', () => {
        const view = academyProgressReviewView(buildAcademyProgressReviewViewModel({
            currentTurn: 12, stats: { str: 412, lea: 390, int: 280, pol: 170, cha: 160 }, turnTotalHistory: [400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1350, 1412],
        }), (k) => k);
        for (const [w, h] of [...LANDSCAPE, ...PORTRAIT]) {
            const c = canvas(w, h);
            const s = academyProgressReviewLayout(c.width, c.height, view, undefined, '返回');
            const tag = `回顧 ${w}x${h}`;
            check(tag, s, c.css);
            for (const [id, text] of Object.entries(view.texts)) {
                if (id === 'academyProgressGap' && !view.actives.academyProgressGap) continue;
                assert.isTrue(!text || shows(s, text), `${tag} 缺「${text}」`);
            }
            for (const i of s.items) {
                if (i.k === 'text' && i.wrap) assert.isTrue(uxFitText(i.text, i.w, i.h, i.size, i.size).fits, `${tag} 「${i.text}」放不下`);
                if (i.k === 'text' || i.k === 'button') assert.isTrue(i.y >= -0.5 && i.y + i.h <= s.frame.h + 0.5, `${tag} 出界`);
            }
        }
    });

    suite.test('回顧頁開著時轉手機會跟著重排；按確定通知流程', () => {
        const node = { isValid: true, parent: null as unknown, destroy: () => undefined };
        const parent = {};
        node.parent = parent;
        let act: (a: string) => void = () => undefined;
        let pressed = 0;
        const page = new AcademyProgressReviewPage(((_p: unknown, name: string, _d: unknown, onAction: (a: string) => void) => {
            assert.isTrue(name.endsWith('Page'), '節點名要算整頁');
            act = onAction;
            return { node, show: () => undefined, render: () => undefined, hide: () => undefined };
        }) as never);
        page.render(parent as never, { texts: {}, actives: {}, enabled: {} }, () => { pressed++; }, () => undefined, '返回');
        assert.isTrue(redrawsOnResize(node), '要登記轉向重畫');
        act('confirm');
        assert.equals(1, pressed);
        page.hide();
        act('confirm');
        assert.equals(1, pressed, '收起後不再回呼');
    });

    return suite;
}

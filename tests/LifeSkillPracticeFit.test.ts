/**
 * LifeSkillPracticeFit — 練習面板縮放、CSS px 換算、上方一排與開局前大關閉鈕
 *
 * 換算：每 CSS px 的畫布單位數 = 畫布短邊 ÷ 390；設計單位 = css × unit ÷ 舞台縮放。
 * 驗收（畫布 1080x2337、1688x780、1920x887，含直↔橫轉向）：
 * 觸控 ≥ 44 CSS px；開局前關閉鈕寬 ≥ 96 CSS px、字 ≥ 14 CSS px；上方一排不出框、不互蓋、
 * 不蓋玩法區頂部（放不下面板內就放到面板外上方，上方也要在螢幕內）。
 * cc 互動無法在 stub 裡跑，接線以原始碼守衛檢查。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { uxFitText } from '../assets/scripts/ui/coreux/UxDraw';
import {
    PRACTICE_CLOSE_START_MIN_W_CSS, PRACTICE_MARGIN, PRACTICE_PLAY_TOP_FRAC, PRACTICE_TEXT_MIN_CSS, PRACTICE_TOUCH_MIN_CSS,
    PracticeRect, practiceChromeRects, practiceCssToDesign, practiceExpand, practiceRowAboveFits, practiceStageFit, practiceUnit,
} from '../assets/scripts/ui/life/LifeSkillPracticeFit';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const PANEL = 'assets/scripts/ui/life/cocos/LifeSkillPracticePanel.ts';
const PLAY = 'assets/scripts/ui/life/cocos/LifeSkillPlayView.ts';

/** 與 centeredPanel 同式：直式 0.94 寬、比例 0.8；橫式 0.6 寬、0.64 高，置中 */
function panelOf(w: number, h: number): PracticeRect {
    if (h > w) {
        const pw = w * 0.94;
        const ph = Math.min(h * 0.8, pw / 0.8);
        return { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph };
    }
    const pw = w * 0.6;
    const ph = h * 0.64;
    return { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph };
}

const CANVASES: readonly { w: number; h: number }[] = [
    { w: 1080, h: 2337 },
    { w: 1688, h: 780 },
    { w: 1920, h: 887 },
];

/** 開局尺寸 → 轉向後的螢幕尺寸（含直拿轉橫拿、橫拿轉直拿） */
const SCENES: { open: { w: number; h: number }; screen: { w: number; h: number }; name: string }[] = [];
for (const o of CANVASES) for (const s of CANVASES) SCENES.push({ open: o, screen: s, name: `開${o.w}x${o.h}→${s.w}x${s.h}` });

interface Layout {
    scale: number; unit: number; touch: number; closeW: number; panel: PracticeRect;
    rects: ReturnType<typeof practiceChromeRects>; above: boolean; rootH: number; fitY: number;
}

function layoutOf(open: { w: number; h: number }, screen: { w: number; h: number }): Layout {
    const fit = practiceStageFit(screen.w, screen.h, open.w, open.h);
    const unit = practiceUnit(screen.w, screen.h);
    const touch = practiceCssToDesign(PRACTICE_TOUCH_MIN_CSS, unit, fit.scale);
    const closeW = practiceCssToDesign(PRACTICE_CLOSE_START_MIN_W_CSS, unit, fit.scale);
    const panel = panelOf(open.w, open.h);
    const above = practiceRowAboveFits(fit, panel.y + panel.h, touch, screen.h);
    const rects = practiceChromeRects(panel.w, panel.h, touch, closeW, above);
    return { scale: fit.scale, unit, touch, closeW, panel, rects, above: rects.above, rootH: screen.h, fitY: fit.y };
}

export function createLifeSkillPracticeFitSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeFit（練習面板縮放與關閉鈕）');

    suite.test('換算：單位 = 畫布短邊 ÷ 390；舞台等比縮放置中、放得下', () => {
        assert.isTrue(Math.abs(practiceUnit(1080, 2337) - 1080 / 390) < 1e-9, '直式單位');
        assert.isTrue(Math.abs(practiceUnit(1688, 780) - 2) < 1e-9, '橫式單位 = 780/390');
        for (const o of CANVASES) for (const s of CANVASES) {
            const f = practiceStageFit(s.w, s.h, o.w, o.h);
            assert.isTrue(o.w * f.scale <= s.w + 1e-6 && o.h * f.scale <= s.h + 1e-6, `${o.w}x${o.h} 放進 ${s.w}x${s.h} 放不下`);
            assert.isTrue(Math.abs(f.x - (s.w - o.w * f.scale) / 2) < 1e-6 && Math.abs(f.y - (s.h - o.h * f.scale) / 2) < 1e-6, '應置中');
        }
        const same = practiceStageFit(1080, 2337, 1080, 2337);
        assert.isTrue(Math.abs(same.scale - 1) < 1e-9 && Math.abs(same.x) < 1e-9, '同尺寸縮放為 1');
    });

    suite.test('觸控鈕換算後畫面上至少 44 CSS px（三種畫布、含轉向）', () => {
        for (const sc of SCENES) {
            const L = layoutOf(sc.open, sc.screen);
            const px = (L.touch * L.scale) / L.unit;
            assert.isTrue(px >= PRACTICE_TOUCH_MIN_CSS - 1e-6, `${sc.name} 觸控只有 ${px.toFixed(1)} CSS px`);
            assert.isTrue(Math.abs(L.touch * L.scale - PRACTICE_TOUCH_MIN_CSS * L.unit) < 1e-6, `${sc.name} 螢幕像素應為 44×unit`);
        }
    });

    suite.test('開局前大關閉鈕：寬 ≥ 96 CSS px、字 ≥ 14 CSS px、高 ≥ 44 CSS px（換算後）', () => {
        for (const sc of SCENES) {
            const L = layoutOf(sc.open, sc.screen);
            assert.isTrue((L.rects.close.w * L.scale) / L.unit >= PRACTICE_CLOSE_START_MIN_W_CSS - 1e-6, `${sc.name} 關閉鈕寬不足`);
            assert.isTrue((L.rects.close.h * L.scale) / L.unit >= PRACTICE_TOUCH_MIN_CSS - 1e-6, `${sc.name} 關閉鈕高不足`);
            const font = practiceCssToDesign(PRACTICE_TEXT_MIN_CSS, L.unit, L.scale);
            assert.isTrue((font * L.scale) / L.unit >= PRACTICE_TEXT_MIN_CSS - 1e-6, `${sc.name} 字不足 14 CSS px`);
        }
    });

    suite.test('上方一排：不出框（面板內或面板上方）、不互蓋、不蓋玩法區頂部、上方時螢幕內', () => {
        const errs: string[] = [];
        for (const sc of SCENES) {
            const L = layoutOf(sc.open, sc.screen);
            const at = sc.name;
            const all = [L.rects.title, L.rects.timer, L.rects.help, L.rects.close];
            const m = PRACTICE_MARGIN;
            for (const r of all) {
                if (r.w < 0 || r.h < 0) errs.push(`${at} 寬高為負`);
                if (r.x < -1e-6 || r.x + r.w > L.panel.w + 1e-6) errs.push(`${at} 超出面板左右`);
                if (L.above) {
                    if (r.y < L.panel.h + m - 1e-6) errs.push(`${at} 上方一排低於面板頂`);
                } else {
                    if (r.y < 0 || r.y + r.h > L.panel.h + 1e-6) errs.push(`${at} 超出面板上下`);
                    if (r.y < L.panel.h * PRACTICE_PLAY_TOP_FRAC - 1e-6) errs.push(`${at} 蓋到玩法區頂部`);
                }
            }
            const hit = (a: PracticeRect, b: PracticeRect): boolean =>
                a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
            for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
                if (hit(all[i], all[j])) errs.push(`${at} 上方元件互蓋 ${i}/${j}`);
            }
            if (L.above) {
                const screenTop = L.fitY + (L.panel.y + L.panel.h + m + L.touch) * L.scale;
                if (screenTop > L.rootH + 1e-6) errs.push(`${at} 上方一排畫面外`);
            }
        }
        assert.equals('', errs.slice(0, 6).join(' | '));
    });

    suite.test('橫式開啟再轉直式：一排不蓋玩法區，改放面板外上方（直式上下有空白）', () => {
        const L = layoutOf({ w: 1688, h: 780 }, { w: 1080, h: 2337 });
        assert.isTrue(L.above, '橫→直應放到面板外上方');
        assert.isTrue(L.rects.help.y >= L.panel.h, '「？」應在面板上方');
        assert.isTrue(L.rects.close.y >= L.panel.h, '關閉鈕應在面板上方');
    });

    suite.test('擴大觸控範圍：不縮小、中心不動', () => {
        const r = practiceExpand({ x: 10, y: 10, w: 20, h: 12 }, 44, 44);
        assert.equals('44,44', `${r.w},${r.h}`);
        assert.isTrue(Math.abs((r.x + r.w / 2) - 20) < 1e-9 && Math.abs((r.y + r.h / 2) - 16) < 1e-9, '中心應不動');
    });

    suite.test('接線守衛：玩法中關閉鈕一直顯示，按它走 leave（只一次）、攔住事件，不結算也不扣次數', () => {
        const panel = read(PANEL);
        const play = read(PLAY);
        assert.isTrue(panel.indexOf("this.closeStartBox.active = this.page === 'playing' && !this.settled;") >= 0, '玩法中（開局前與進行中）都顯示');
        assert.isTrue(/closeStartBox\.on\(Node\.EventType\.TOUCH_END,[^\n]*propagationStopped = true;\s*this\.leave\(\);/.test(panel), '關閉鈕 TOUCH_END 攔住並走 leave（只一次）');
        assert.isTrue(panel.indexOf('closeStartBox.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });') >= 0, '關閉鈕 TOUCH_START 攔住');
        const setSib = panel.indexOf('this.closeStartBox.setSiblingIndex(');
        const playNew = panel.indexOf('this.playView = new LifeSkillPlayView(');
        assert.isTrue(setSib > playNew && playNew > 0, '關閉鈕排在 StartTap 之上');
        assert.equals(1, panel.split('applyLifeSkillPractice(').length - 1, '扣次數只在結算一處');
        assert.isTrue(play.indexOf('if (this.clock.startByTap()) tap.active = false;') >= 0, '點一下開始只開始計時');
        assert.equals(1, (play.match(/this\.onEnd\(r\)/g) ?? []).length, '玩法結束只經 onEnd 一處');
    });

    suite.test('接線守衛：尺寸變化不重建、不重開局（只改舞台、遮罩與排版）', () => {
        const panel = read(PANEL);
        const m = /private onParentResize\(\): void \{([\s\S]*?)\n    \}\n/.exec(panel);
        assert.isTrue(!!m, '找不到 onParentResize');
        const body = m![1];
        for (const bad of ['startPlay', 'start(', 'build(', 'init(', 'new LifeSkillPlayView', 'applyLifeSkillPractice', 'settle', 'enterLines']) {
            assert.isTrue(body.indexOf(bad) < 0, `尺寸變化不可呼叫 ${bad}`);
        }
        assert.isTrue(body.indexOf('this.place(this.scrimNode, 0, 0, 1, 1);') >= 0, '遮罩蓋滿新畫面');
        assert.isTrue(body.indexOf('this.stage.setScale(this.fit.scale, this.fit.scale, 1);') >= 0, '舞台等比縮放');
        assert.isTrue(panel.indexOf('parent.on(Node.EventType.SIZE_CHANGED, this.onParentResize, this);') >= 0, '監聽父節點尺寸');
        assert.isTrue(panel.indexOf('this.resizeParent?.off(Node.EventType.SIZE_CHANGED, this.onParentResize, this);') >= 0, '銷毀時解除');
    });

    suite.test('貼圖沿用 holdTexture／dropUnusedTexture：沒有新增的裸載入', () => {
        const panel = read(PANEL);
        const play = read(PLAY);
        assert.equals(1, panel.split('resources.load(').length - 1, '面板只有既有的插圖載入一處');
        assert.isTrue(panel.indexOf('dropUnusedTexture(tex)') >= 0, '換圖失效用 dropUnusedTexture');
        assert.isTrue((play.match(/holdTexture\(/g) ?? []).length >= 2, '玩法區圖用 holdTexture');
    });

    suite.test('關閉鈕在右上角（最上排）；計時不與關閉鈕同列、不被蓋（直橫與轉向）', () => {
        const errs: string[] = [];
        for (const sc of SCENES) {
            const L = layoutOf(sc.open, sc.screen);
            const c = L.rects.close;
            const t = L.rects.timer;
            const sameRow = c.y < t.y + t.h && t.y < c.y + c.h;
            if (sameRow) errs.push(`${sc.name} 計時與關閉鈕同列`);
            if (c.x + c.w < L.panel.w - PRACTICE_MARGIN - 1e-6) errs.push(`${sc.name} 關閉鈕不在右緣`);
            if (!L.above && c.y < L.panel.h - c.h - PRACTICE_MARGIN - 1e-6) errs.push(`${sc.name} 關閉鈕不在最上排`);
        }
        assert.equals('', errs.slice(0, 6).join(' | '));
    });

    return suite;
}

/** 說明卡與上方字級：字不小於 12 CSS px（畫布短邊 ÷ 390）、代表性長度不出框；橫向與轉向都要對 */
const TEXT_SAMPLE = {
    title: '趁熱打鐵',
    body: '目標是把鐵胚打到指定形狀，點擊節奏要準，失誤太多會扣分。'.repeat(3),
    timer: '▶ 120s',
};
export function createLifeSkillPracticeTextSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeFit 字級（說明卡與上方一排）');

    suite.test('說明卡：標題、內文、按鈕字不小於 12 CSS px，代表性長度不出框（直橫與三種畫布）', () => {
        const errs: string[] = [];
        for (const c of [...CANVASES, { w: 390, h: 844 }]) {
            const u = practiceUnit(c.w, c.h);
            const minFont = 12 * u;
            const cw = Math.min(c.w * 0.86, 760);
            const ch = Math.min(c.h * 0.7, 520);
            const title = uxFitText(TEXT_SAMPLE.title, cw - 32, 56, 36, minFont);
            const body = uxFitText(TEXT_SAMPLE.body, cw - 48, ch - 170, Math.max(28, minFont), minFont);
            if (!title.fits) errs.push(`${c.w}x${c.h} 標題不合`);
            if (!body.fits) errs.push(`${c.w}x${c.h} 內文不合`);
            if (body.size < minFont - 1e-6) errs.push(`${c.w}x${c.h} 內文字小於 12 CSS px`);
        }
        assert.equals('', errs.join(' | '));
    });

    suite.test('上方一排：標題與計時字不小於 12 CSS px 且不出框（三種畫布、直橫與轉向）', () => {
        const errs: string[] = [];
        for (const sc of SCENES) {
            const L = layoutOf(sc.open, sc.screen);
            const min = practiceCssToDesign(12, L.unit, L.scale);
            const t = uxFitText(TEXT_SAMPLE.title, L.rects.title.w, L.rects.title.h, Math.max(34, min), min);
            const tm = uxFitText(TEXT_SAMPLE.timer, L.rects.timer.w, L.rects.timer.h, Math.max(26, min), min);
            if (!t.fits || t.size < min - 1e-6) errs.push(`${sc.name} 標題放不下`);
            if (!tm.fits || tm.size < min - 1e-6) errs.push(`${sc.name} 計時放不下`);
        }
        assert.equals('', errs.slice(0, 4).join(' | '));
    });

    suite.test('接線守衛：說明卡與練習面板有字級重算', () => {
        const card = read('assets/scripts/ui/life/cocos/LifeHowToCard.ts');
        assert.isTrue(card.indexOf("import { uxFitText } from '../../coreux/UxDraw';") >= 0, '說明卡用 uxFitText');
        assert.isTrue(card.indexOf('const minFont = 12 * unit;') >= 0, '說明卡最小字 12 CSS px');
        assert.isTrue(card.indexOf('parent.on(Node.EventType.SIZE_CHANGED, onResize);') >= 0, '說明卡開著時轉向會重排');
        assert.isTrue(card.indexOf('cur = buildHowToCard(parent, W, H, opts);') >= 0, '重排只重建卡片，不呼叫 onClose');
        const panel = read(PANEL);
        assert.isTrue(panel.indexOf('this.fitChromeText();') >= 0, '每幀重算標題與計時字級');
    });

    return suite;
}

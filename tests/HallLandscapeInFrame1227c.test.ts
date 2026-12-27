// 橫拿大廳（844x390、932x430）：按鈕整顆在畫面內、互不重疊、名牌兩行不疊；網頁外框與引擎寬度一致。
// 沒涵蓋：傳令泡泡、許願/任務彈窗、生活鈕、☰、資源列與季節標題（頂欄 space-between 由引擎排）、引擎實際怎麼讀 #GameDiv。
import * as fs from 'fs';
import * as path from 'path';
import * as cc from 'cc';
import { TestSuite, assert } from './TestRunner';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { LANDSCAPE_DESIGN } from '../assets/scripts/ui/core/OrientationCore';
import { cssPerDesignUnit } from '../assets/scripts/ui/core/ShortLandscapeText';
import { computeSafeInsets } from '../assets/scripts/shared/cutin/cutinSupport';
import { resolveHallLandscapeChrome, resolveHallLandscapeText, resolveHallStreetBottom, hallStreetRightInset, hallMoreButtonSize, landscapeSideMargin } from '../assets/scripts/core/systems/HallLandscapeChrome';
import { STREET_ENTRY_LAYOUT } from '../assets/scripts/ui/core/LobbyEntryLayout';
import { landscapeRightRects } from '../assets/scripts/ui/core/LobbyOverlayRules';
import { year1CardFit } from '../assets/scripts/ui/core/Year1CardFit';
import { todayThreeCardFit } from '../assets/scripts/ui/core/TodayThreeCardFit';
import { LANDSCAPE_CARD_LEFT } from '../assets/scripts/ui/core/Year1CardFit';
import { mountPortraitHudIcons } from '../assets/scripts/ui/core/LobbyPortraitHud';
import hallThemeJson from '../assets/resources/data/hall-map/hall-theme.json';
import hallJson from '../assets/resources/ui-spec/layouts/lobby-hall-screen.json';
import year1Json from '../assets/resources/ui-spec/layouts/year1-goals-main.json';
import projectJson from '../settings/v2/packages/project.json';

// require：靜態 import 會把整個大廳型別拉進測試型別檢查
const { LobbyHallScreenBinder } = require('../assets/scripts/ui/core/LobbyHallScreenBinder');
import { guideSpeechTop } from '../assets/scripts/ui/core/LobbyGuideSpeech';
const VIEWS = [[844, 390], [932, 430]] as const;
const SIDE_INSETS = [0, 47] as const;
const DESIGN = projectJson.general.designResolution;
const cfg = (hallThemeJson as any).landscape.chrome;
type R = { name: string; x: number; y: number; w: number; h: number }; // 左上原點、設計單位

function find(n: any, name: string): any {
    if (n.name === name) return n;
    for (const c of n.children ?? []) { const hit = find(c, name); if (hit) return hit; }
    return null;
}
const hall = (s: string): any => find((hallJson as any).root, `LobbyHallScreen_${s}`);
const overlap = (a: R, b: R): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** 真的 mountPortraitHudIcons 建出左側「祭／圖」，再讀節點位置（cc 樁缺的方法只在缺時補） */
function sideIcons(canvasH: number): R[] {
    const g = (cc as any).Graphics.prototype;
    for (const m of ['circle', 'stroke', 'roundRect', 'clear', 'moveTo', 'lineTo', 'close', 'rect', 'fill']) g[m] ??= () => undefined;
    const t = (cc as any).UITransform.prototype;
    t.setAnchorPoint ??= () => undefined;
    const n = (cc as any).Node.prototype;
    n.setPosition ??= function (x: number, y: number) { this.position = { x, y, z: 0 }; };
    n.setScale ??= () => undefined;
    n.once ??= () => undefined;
    const tex = (cc as any).Texture2D;
    tex.PixelFormat ??= { RGBA8888: 35 };
    for (const m of ['reset', 'uploadData', 'addRef', 'decRef']) tex.prototype[m] ??= () => undefined;
    n.addChild ??= function (c: any) { c.parent = this; this.children.push(c); };
    const col = mountPortraitHudIcons(new (cc as any).Node('root'), { t: (k: string) => k, onWish: () => {}, onMap: () => {} })!;
    const widget = col.getComponent((cc as any).Widget) as any;
    const size = col.getComponent((cc as any).UITransform) as any;
    assert.isTrue(widget.top + size.height <= canvasH, '圖示欄高度超出畫布');
    return col.children.map((b: any, i: number) => {
        const s = b.getComponent((cc as any).UITransform);
        return { name: i === 0 ? '祭' : '圖', x: widget.left + size.width / 2 + b.position.x - s.width / 2, y: widget.top + size.height / 2 - b.position.y - s.height / 2, w: s.width, h: s.height };
    });
}

/** web=true：網頁外框（真的 responsive-frame 先扣掉安全區）；false：畫布鋪滿、按鈕自己避開（急件要求的做法） */
function layout(vw: number, vh: number, inset: number, web: boolean): { W: number; H: number; safeL: number; safeR: number; buttons: R[] } {
    const frameW = web ? readWebWidth(vw, vh, inset) : vw;
    assert.equals(cc.ResolutionPolicy.FIXED_HEIGHT, pickResolutionPolicy(frameW, vh, DESIGN.width, DESIGN.height));
    const H = DESIGN.height, W = frameW * H / vh;
    const scale = cssPerDesignUnit(frameW, vh, DESIGN.width, DESIGN.height);
    const unit = web ? 0 : inset / scale;
    const safe = computeSafeInsets({ width: W, height: H }, { x: unit, y: 0, width: W - 2 * unit, height: H });
    const chrome = resolveHallLandscapeChrome(cfg, scale);
    const text = resolveHallLandscapeText(cfg, scale);
    const spec = (s: string): any => text.find((x) => x.name === `LobbyHallScreen_${s}`);
    const lift = resolveHallStreetBottom(cfg, scale, chrome.streetScale, STREET_ENTRY_LAYOUT.bottomFrac * H);
    const buttons: R[] = [];
    const up = (name: string, r: { x: number; y: number; w: number; h: number }): void => { buttons.push({ name, x: r.x, y: H - r.y - r.h, w: r.w, h: r.h }); };

    const top = hall('div_3'), plate = spec('div_5'), outer = spec('div_4');
    buttons.push({ name: '名牌', x: landscapeSideMargin(top.widget.left, chrome) + outer.alignLeft + plate.alignLeft, y: top.widget.top + (top.height - plate.height) / 2, w: plate.width, h: plate.height });

    const dock = hall('nav_1'), labels = ['出征', '武將', '任務', '培育', '商城'];
    const rowW = 5 * chrome.dockWidth + 4 * dock.layout.spacingX;
    const mid = (dock.widget.left + (W - dock.widget.right)) / 2;
    labels.forEach((name, i) => up(name, { x: mid - rowW / 2 + i * (chrome.dockWidth + dock.layout.spacingX), y: dock.widget.bottom, w: chrome.dockWidth, h: chrome.dockHeight }));

    const adv = hall('div_16'), advS = spec('div_16');
    up('推進一季', { x: W - landscapeSideMargin(adv.widget.right, chrome) - advS.width, y: advS.bottom, w: advS.width, h: advS.height });

    const right = landscapeRightRects(W, H, chrome.streetScale, hallStreetRightInset(cfg, scale, chrome.sideInset), cfg.honorWallGap, lift);
    up('出去逛逛', right.street); up('榮譽牆', right.honor); up('季報信箱', right.mailbox);
    buttons.push(...sideIcons(H));
    const more = hallMoreButtonSize(cfg, scale);
    up('☰', { x: W - 24 - more.width, y: 140, w: more.width, h: more.height });

    const card = find((year1Json as any).root, 'Year1GoalsCard');
    const fit = year1CardFit(null, scale);
    assert.isTrue(fit.compact, '手機橫拿應為精簡版目標牌');
    buttons.push({ name: '首年目標牌(含前往)', x: LANDSCAPE_CARD_LEFT, y: card.widget.top, w: fit.width, h: fit.height });
    return { W, H, safeL: safe.left, safeR: safe.right, buttons };
}

const SHELL = path.join(__dirname, '..', 'build-templates', 'web-desktop');
/** 跑真的 responsive-frame.js；回傳引擎收到的寬與 #GameDiv 依 style.css 變數算出的左偏與寬 */
function runShell(vw: number, vh: number, raw: number, stale?: number): { engineW: number; divLeft: number; divW: number } {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const frame = require('../build-templates/web-desktop/responsive-frame');
    const css = fs.readFileSync(path.join(SHELL, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.isTrue(/#GameDiv\s*\{[^}]*left: var\(--sai-left\);[^}]*width: calc\(100% - var\(--sai-left\) - var\(--sai-right\)\);/.test(css), '#GameDiv 左偏／寬度公式變了，本測試要跟著改');
    const inline = new Map<string, string>();
    if (stale !== undefined) inline.set('--sai-left', `${stale}px`);
    const vars = (name: string): string => name === '--raw-sai-left' || name === '--raw-sai-right' ? `${raw}px` : name.startsWith('--raw-') ? '0px' : inline.get(name) ?? vars(name.replace('--sai-', '--raw-sai-'));
    let engineW = 0;
    frame.installResponsiveFrame({ view: { setFrameSize: (w: number) => { engineW = w; } } }, {
        innerWidth: vw, innerHeight: vh, navigator: {}, screen: {},
        document: { documentElement: { style: { setProperty: (k: string, v: string) => inline.set(k, v) } } },
        getComputedStyle: () => ({ getPropertyValue: vars }),
        addEventListener: () => {}, removeEventListener: () => {},
    });
    const divLeft = parseFloat(vars('--sai-left'));
    return { engineW, divLeft, divW: vw - divLeft - parseFloat(vars('--sai-right')) };
}
function readWebWidth(vw: number, vh: number, inset: number): number {
    return runShell(vw, vh, inset).engineW;
}

export function createHallLandscapeInFrame1227cSuite(): TestSuite {
    const suite = new TestSuite('HallLandscapeInFrame1227c');

    suite.test('橫式設計解析度：project.json 與方向管理器同為 1920x1080', () => {
        assert.equals(LANDSCAPE_DESIGN.width, DESIGN.width);
        assert.equals(LANDSCAPE_DESIGN.height, DESIGN.height);
    });

    for (const web of [true]) for (const [vw, vh] of VIEWS) for (const inset of SIDE_INSETS) {
        const at = `${web ? '網頁外框' : '鋪滿畫布'} ${vw}x${vh} 安全區${inset}`;
        suite.test(`按鈕整顆在畫面與安全區內：${at}`, () => {
            const v = layout(vw, vh, inset, web);
            const bad = v.buttons.filter((b) => b.x < v.safeL - 0.5 || b.x + b.w > v.W - v.safeR + 0.5 || b.y < -0.5 || b.y + b.h > v.H + 0.5);
            const out = bad.map((b) => `${b.name}[${Math.round(b.x)},${Math.round(b.x + b.w)}]`).join(' ');
            assert.equals('', out, `超出 ${Math.round(v.safeL)}..${Math.round(v.W - v.safeR)}：${out}`);
        });
        suite.test(`按鈕互不重疊：${at}`, () => {
            const { buttons } = layout(vw, vh, inset, web);
            const hits: string[] = [];
            buttons.forEach((a, i) => buttons.slice(i + 1).forEach((b) => { if (overlap(a, b)) hits.push(`${a.name}×${b.name}`); }));
            assert.equals('', hits.join(' '));
        });
    }

    // 契約：矮螢幕名牌兩行要由大廳自己排開，不靠引擎 Layout 事後重排（實拍兩行疊在一起）。假節點的 Layout 不做事。
    suite.test('左上名牌兩行字不疊（844x390、932x430）', () => {
        for (const [vw, vh] of VIEWS) {
            const make = (spec: any, parent: any): any => {
                const comps = new Map<unknown, any>();
                const node: any = { name: spec.name, parent, position: { x: 0, y: 0 }, setPosition(x: number, y: number) { this.position = { x, y }; }, getComponent: (c: unknown) => comps.get(c) ?? null };
                comps.set((cc as any).UITransform, { width: spec.width ?? 0, height: spec.height ?? 0, anchorX: 0.5, anchorY: 0.5, setContentSize(w: number, h: number) { this.width = w; this.height = h; }, setAnchorPoint(x: number, y: number) { this.anchorX = x; this.anchorY = y; } });
                if (spec.layout) comps.set((cc as any).Layout, { updateLayout: () => {} });
                if (spec.type === 'label') comps.set((cc as any).Label, {});
                node.children = (spec.children ?? []).map((c: any) => make(c, node));
                return node;
            };
            const binder = Object.create(LobbyHallScreenBinder.prototype) as any;
            Object.defineProperty(binder, '_screenRoot', { value: make(hall('div_3'), null) });
            binder._applyLandscapeText(resolveHallLandscapeText(cfg, cssPerDesignUnit(vw, vh, DESIGN.width, DESIGN.height)));
            const rows = ['LobbyHallScreen_div_6', 'LobbyHallScreen_div_7'].map((name) => {
                const node = find(binder._screenRoot, name), t = node.getComponent((cc as any).UITransform);
                const bottom = node.position.y - t.height * t.anchorY;
                return { bottom, top: bottom + t.height };
            });
            assert.isTrue(rows[1].top <= rows[0].bottom + 0.5, `${vw}x${vh} 勢力名 ${rows[0].bottom}..${rows[0].top} 官職 ${rows[1].bottom}..${rows[1].top}`);
        }
    });

    suite.test('今日三事牌靠左上、讓開左側圖示、不壓首年目標牌', () => {
        for (const [vw, vh] of VIEWS) {
            const scale = cssPerDesignUnit(vw, vh, DESIGN.width, DESIGN.height);
            const fit = todayThreeCardFit({ canvasWidth: vw * DESIGN.height / vh, canvasHeight: DESIGN.height, cssScale: scale, portrait: false });
            const goal = year1CardFit(null, scale);
            assert.equals(LANDSCAPE_CARD_LEFT, fit.left);
            assert.isTrue(fit.top >= 130 + goal.height, `${vw}x${vh} 上緣 ${fit.top}`);
        }
    });

    suite.test('拿掉沙盤後，人群與天氣層仍掛在底欄之下', () => {
        for (const file of ['lobby-hall-screen.layout.json', 'lobby-hall-screen.layout.portrait.json']) {
            const text = fs.readFileSync(path.join(__dirname, '../assets/resources/ui-spec/layouts', file), 'utf8');
            assert.isTrue(text.indexOf('lobby-hall-screen.bubble') > 0 && text.indexOf('lobby-hall-screen.bubble') < text.indexOf('lobby-hall-screen.dock'), file);
        }
        const binder = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/core/LobbyHallScreenBinder.ts'), 'utf8');
        assert.contains(binder, "findUcufNode(this._screenRoot, 'lobby-hall-screen.bubble')");
    });

    suite.test('☰ 與「出去逛逛」錯開至少 8 css px，兩顆都 ≥44（844、932 × 安全區 0／47）', () => {
        for (const [vw, vh] of VIEWS) for (const inset of [0, 47]) {
            const got = layout(vw, vh, inset, true);
            const css = vh / got.H;
            const pick = (n: string): R => got.buttons.find((b) => b.name === n)!;
            const more = pick('☰'), street = pick('出去逛逛');
            assert.isTrue((more.x - (street.x + street.w)) * css >= 8 - 0.01, `${vw}x${vh}/${inset} 間距 ${(more.x - street.x - street.w) * css}`);
            for (const b of [more, street]) assert.isTrue(b.w * css >= 44 - 0.01 && b.h * css >= 44 - 0.01, `${b.name} ${b.w * css}x${b.h * css}`);
        }
    });

    suite.test('傳令排在目標牌與今日三事較低者下方 8 css px；壓到底欄就先不出（844、932 × 安全區 0／47）', () => {
        for (const [vw, vh] of VIEWS) for (const inset of [0, 47]) {
            const H = DESIGN.height, css = cssPerDesignUnit(runShell(vw, vh, inset).engineW, vh, DESIGN.width, H);
            const gap = 8 / css, floor = -H / 2 + 60 / css, height = 64 / css;
            const goal = H / 2 - 130 - year1CardFit(null, css).height;
            const card = todayThreeCardFit({ canvasWidth: vw * H / vh, canvasHeight: H, cssScale: css, portrait: false });
            const collapsed = H / 2 - card.top - card.headerHeight;
            const top = guideSpeechTop([goal, collapsed], 0, height, gap, floor);
            if (top !== null) assert.isTrue(top <= Math.min(goal, collapsed) - gap + 0.01);
            assert.isTrue(guideSpeechTop([goal, floor + height], 0, height, gap, floor) === null, '三事展開到底時要等收起');
            assert.equals(goal - gap, guideSpeechTop([goal, null], 0, height, gap, floor));
        }
    });

    suite.test('網頁外框：env 安全區 0／47 時，#GameDiv 左偏與引擎寬度一致', () => {
        for (const [vw, vh] of VIEWS) for (const inset of SIDE_INSETS) {
            const s = runShell(vw, vh, inset);
            assert.equals(inset, s.divLeft);
            assert.equals(s.divW, s.engineW, `${vw}x${vh} inset ${inset}`);
        }
    });

    // 合成情境：CSS 的 --sai-left 與 --raw-sai-left 不同（實拍是左偏 47、寬度沒扣）。腳本要把自己用的左右值寫回去。
    suite.test('網頁外框：--sai-left 被單獨設成 47 時，resize 後左偏與引擎寬度仍一致', () => {
        for (const [vw, vh] of VIEWS) {
            const s = runShell(vw, vh, 0, 47);
            assert.equals(s.divW, s.engineW, `${vw}x${vh} div 左 ${s.divLeft} 寬 ${s.divW}、引擎寬 ${s.engineW}`);
        }
    });

    return suite;
}

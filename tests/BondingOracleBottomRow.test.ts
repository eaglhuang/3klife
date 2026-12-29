/**
 * BondingOracleBottomRow.test.ts — 結緣配置底列：名士占卜、提親機率、求籤令 ×N 同一排，由右到左
 *
 * 規則（橫屏）：名士占卜 | 提親機率 | 求籤令 ×N（字靠右對齊，緊貼提親機率左邊留 12px）。
 * 三者互不相交，且都不與 MotherTree、hiddenLineageLine 相交。
 * 橫屏用 bonding-setup-main.json（設計高 1080，寬度依畫面延伸）；
 * 直屏用 bonding-setup-main.portrait.json（設計寬 1080，高度依畫面延伸）。
 *
 * pedigreeProbeLine（譜牒密考結果列）不得與底列三者、MotherTree、hiddenLineageLine 相交。
 * 沒涵蓋：引擎實際字寬（以 每字 1em 的保守估算）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

type Rect = { x: number; y: number; w: number; h: number };
type Layout = { canvas: { designWidth: number; designHeight: number }; root: any };

const UI = path.join(__dirname, '../assets/resources/ui-spec');
const SKIN = path.join(UI, 'skins/bonding-setup-screen.skin.json');
const LANDSCAPE = [1280, 720];
const LANDSCAPE_SHORT = [844, 390];
const PORTRAIT_A = [390, 844];
const PORTRAIT_B = [820, 1180];

function loadLayout(file: string): Layout {
    return JSON.parse(fs.readFileSync(path.join(UI, 'layouts', file), 'utf8'));
}

/** 依錨點算出子節點在父框內的 (x, y, w, h)；左上原點；百分比以父框換算 */
function localRect(node: any, pw: number, ph: number): Rect {
    const g = node.widget ?? {};
    const pct = (v: any, base: number) => (typeof v === 'string' && v.endsWith('%') ? (base * parseFloat(v)) / 100 : v);
    let w = pct(node.width, pw);
    let h = pct(node.height, ph);
    if (w === undefined) w = ('left' in g || 'right' in g) ? pw - (g.left ?? 0) - (g.right ?? 0) : pw;
    if (h === undefined) h = ('top' in g || 'bottom' in g) ? ph - (g.top ?? 0) - (g.bottom ?? 0) : ph;
    let x = 0;
    if ('left' in g) x = g.left;
    else if ('right' in g) x = pw - g.right - w;
    else if (g.hCenter) x = (pw - w) / 2;
    let y = 0;
    if ('top' in g) y = g.top;
    else if ('bottom' in g) y = ph - g.bottom - h;
    else if (g.vCenter) y = (ph - h) / 2;
    return { x, y, w, h };
}

/** 整棵版面樹的絕對矩形，依 id 與 name 索引（先出現者優先） */
function absoluteIndex(layout: Layout, W: number, H: number): Map<string, Rect> {
    const out = new Map<string, Rect>();
    const walk = (n: any, ox: number, oy: number, pw: number, ph: number) => {
        const r = localRect(n, pw, ph);
        const abs = { x: ox + r.x, y: oy + r.y, w: r.w, h: r.h };
        if (n.id && !out.has(`#${n.id}`)) out.set(`#${n.id}`, abs);
        if (n.name && !out.has(`@${n.name}`)) out.set(`@${n.name}`, abs);
        for (const c of n.children ?? []) walk(c, abs.x, abs.y, abs.w, abs.h);
    };
    walk(layout.root, 0, 0, W, H);
    return out;
}

/** 畫布大小，比照 AdaptiveResolution.pickResolutionPolicy：視窗比設計窄用 FIXED_WIDTH（寬固定），否則 FIXED_HEIGHT（高固定） */
function canvasFor(layout: Layout, vw: number, vh: number): { W: number; H: number } {
    const { designWidth: dw, designHeight: dh } = layout.canvas;
    if (vw / vh < dw / dh) return { W: dw, H: (vh * dw) / vw };
    return { W: (vw * dh) / vh, H: dh };
}

function rectOf(index: Map<string, Rect>, key: string): Rect {
    const r = index.get(key);
    assert.isTrue(!!r, `缺節點 ${key}`);
    return r!;
}

function intersects(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const fmt = (r: Rect) => `(${r.x.toFixed(1)},${r.y.toFixed(1)},${r.w.toFixed(1)}x${r.h.toFixed(1)})`;

/** 求籤令字的寬度須放得下最長字串（每字 1em 的保守估算） */
const LONGEST_ORACLE_TEXT = '求籤令 ×99';

export function createBondingOracleBottomRowSuite(): TestSuite {
    const suite = new TestSuite('結緣底列：名士占卜｜提親機率｜求籤令 ×N（同排由右到左）');
    const ROW = ['#btnOpenOracle', '#btnProposalOdds', '#oracleTokenLabel'];
    const landscape = loadLayout('bonding-setup-main.json');
    const portrait = loadLayout('bonding-setup-main.portrait.json');

    const views: Array<[string, Layout, number, number]> = [
        ['橫屏 1280x720', landscape, LANDSCAPE[0], LANDSCAPE[1]],
        ['橫屏 844x390', landscape, LANDSCAPE_SHORT[0], LANDSCAPE_SHORT[1]],
        ['直屏 390x844', portrait, PORTRAIT_A[0], PORTRAIT_A[1]],
        ['直屏 820x1180', portrait, PORTRAIT_B[0], PORTRAIT_B[1]],
    ];

    for (const [label, layout, vw, vh] of views) {
        suite.test(`${label}：三者互不相交，且都不與 MotherTree、hiddenLineageLine 相交`, () => {
            const { W, H } = canvasFor(layout, vw, vh);
            const idx = absoluteIndex(layout, W, H);
            const rects = ROW.map((k) => [k, rectOf(idx, k)] as const);
            for (let i = 0; i < rects.length; i++) {
                for (let j = i + 1; j < rects.length; j++) {
                    const [ka, ra] = rects[i];
                    const [kb, rb] = rects[j];
                    assert.isTrue(!intersects(ra, rb), `${ka}${fmt(ra)} 與 ${kb}${fmt(rb)} 相交`);
                }
            }
            for (const [k, r] of rects) {
                for (const other of ['@MotherTree', '#hiddenLineageLine']) {
                    const o = rectOf(idx, other);
                    assert.isTrue(!intersects(r, o), `${k}${fmt(r)} 與 ${other}${fmt(o)} 相交`);
                }
            }
        });
    }

    for (const [label, layout, vw, vh] of views) {
        suite.test(`${label}：pedigreeProbeLine 不與底列三者、MotherTree、hiddenLineageLine 相交`, () => {
            const { W, H } = canvasFor(layout, vw, vh);
            const idx = absoluteIndex(layout, W, H);
            const probe = rectOf(idx, '#pedigreeProbeLine');
            for (const other of [...ROW, '@MotherTree', '#hiddenLineageLine']) {
                const o = rectOf(idx, other);
                assert.isTrue(!intersects(probe, o), `pedigreeProbeLine${fmt(probe)} 與 ${other}${fmt(o)} 相交`);
            }
        });
    }

    suite.test('橫屏：由右到左為 名士占卜、提親機率、求籤令，同一排', () => {
        for (const [vw, vh] of [LANDSCAPE, LANDSCAPE_SHORT]) {
            const { W, H } = canvasFor(landscape, vw, vh);
            const idx = absoluteIndex(landscape, W, H);
            const open = rectOf(idx, '#btnOpenOracle');
            const odds = rectOf(idx, '#btnProposalOdds');
            const token = rectOf(idx, '#oracleTokenLabel');
            assert.isTrue(open.x > odds.x + odds.w - 1, `名士占卜應在提親機率右邊 ${vw}x${vh}`);
            assert.isTrue(odds.x > token.x + token.w - 1, `提親機率應在求籤令右邊 ${vw}x${vh}`);
            const rowTop = Math.max(open.y, odds.y, token.y);
            const rowBottom = Math.min(open.y + open.h, odds.y + odds.h, token.y + token.h);
            assert.isTrue(rowBottom > rowTop, `三者應在同一排 ${vw}x${vh}`);
        }
    });

    suite.test('橫屏：求籤令字框右緣緊貼提親機率左緣，留 12px', () => {
        const { W, H } = canvasFor(landscape, LANDSCAPE[0], LANDSCAPE[1]);
        const idx = absoluteIndex(landscape, W, H);
        const token = rectOf(idx, '#oracleTokenLabel');
        const odds = rectOf(idx, '#btnProposalOdds');
        assert.equals(Math.round((odds.x - (token.x + token.w)) * 10) / 10, 12, '字框右緣與提親機率左緣的間距');
    });

    suite.test('橫屏：求籤令字靠右對齊（套用 RIGHT 的樣式槽）', () => {
        const token = findNode(landscape.root, 'oracleTokenLabel');
        const skin = JSON.parse(fs.readFileSync(SKIN, 'utf8'));
        const slot = skin.slots?.[token.styleSlot];
        assert.isTrue(!!slot, `樣式槽 ${token.styleSlot} 不存在`);
        assert.equals(slot.horizontalAlign, 'RIGHT', '求籤令字應靠右對齊');
    });

    suite.test('橫屏：求籤令字框寬度放得下 求籤令 ×99（每字 1em 估算）', () => {
        const token = findNode(landscape.root, 'oracleTokenLabel');
        const skin = JSON.parse(fs.readFileSync(SKIN, 'utf8'));
        const size = skin.slots?.[token.styleSlot]?.fontSize ?? 18;
        const need = [...LONGEST_ORACLE_TEXT].length * size;
        assert.isTrue(token.width >= need, `字框寬 ${token.width} 小於估算 ${need}`);
    });

    return suite;
}

function findNode(n: any, id: string): any {
    if (n.id === id) return n;
    for (const c of n.children ?? []) {
        const hit = findNode(c, id);
        if (hit) return hit;
    }
    return null;
}

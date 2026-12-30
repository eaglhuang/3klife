/**
 * PorcelainReskinPages — 白名單 7 頁（含直屏變體）逐頁走 ui-spec，套換皮分類，檢查（issue 5484）：
 * (1) 每個文字對「最近可見底」對比 ≥ 4.5（暗幕上保留原色，對暗幕算）
 * (2) 沒有剩下的可見黑底（遮罩除外）與紅色塊
 * (3) 遮罩（backdrop／mask…）不掛板
 * (4) 不被分類到的可見底色逐一列出
 * (5) 板上的圖（頭像等）不被底板的 _strip 隱藏
 * 以 spec 還原 UIPreviewBuilder 的建法：panel／button 底＝SolidBackground 色塊（color-rect 的 token 色），
 * label 字色＝style 的 color；art 類 skin 是貼圖，不是色塊。不啟動 cc，分類與掛板規則與 LobbyMaterialSkin.reskinVisit 一致。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    PORCELAIN_RESKIN_SCREENS, RESKIN_MATERIAL, ReskinColorRole, isReskinBackdropName, reskinButtonKind, reskinColorRole,
    reskinKeepChild, reskinLabelInk, MaterialSpec,
} from '../assets/scripts/ui/core/MaterialPlateLogic';

type Rgb = { r: number; g: number; b: number };
interface SpecSlot { kind: string; color?: string; alpha?: number; }
interface SpecNode { name: string; type: string; skinSlot?: string; styleSlot?: string; children?: SpecNode[]; }

interface Mn {
    name: string;
    type: string;
    parent: Mn | null;
    children: Mn[];
    active: boolean;
    /** SolidBackground 色塊（color-rect／fallback）；貼圖 skin 為 null */
    bg: Rgb | null;
    bgArt: string | null;
    bgHidden: boolean;
    labelRgb: Rgb | null;
    hasSprite: boolean;
    plate: string | null;
    keep: string[];
    labelInk: string | null;
}

const ROOT = process.cwd();
const SPEC = path.join(ROOT, 'assets/resources/ui-spec');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(SPEC, rel), 'utf8'));
const FALLBACK: Rgb = { r: 0x1e, g: 0x23, b: 0x28 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };
/** 板面近似色：main 板是深青面（取其 shadow），其餘板是白瓷面；與既有 PorcelainScreenReskin 測試同一假設 */
const PLATE_FACE: Record<string, string> = { main: '#0F4256' };
const PORCELAIN_PAPER = '#FFFFFF';

function hex(h: string): Rgb {
    const n = parseInt(h.replace('#', '').slice(0, 6), 16);
    return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

function resolveColor(colors: Record<string, string>, key: string): Rgb {
    const value = key.startsWith('#') ? key : colors[key];
    if (!value || !value.startsWith('#')) throw new Error(`token「${key}」解析不到`);
    return hex(value);
}

function channel(v: number): number {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function contrast(a: Rgb, b: Rgb): number {
    const lum = (c: Rgb) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
    const la = lum(a);
    const lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function hasLabelDeep(n: Mn): boolean {
    return n.type === 'label' || n.children.some(hasLabelDeep);
}

function roleOf(n: Mn): ReskinColorRole | null {
    return n.bg ? reskinColorRole(n.bg) : null;
}

function build(sn: SpecNode, parent: Mn | null, skin: Record<string, SpecSlot>, colors: Record<string, string>): Mn {
    const n: Mn = {
        name: sn.name, type: sn.type, parent, children: [], active: true, bg: null, bgArt: null, bgHidden: false,
        labelRgb: null, hasSprite: sn.type === 'image', plate: null, keep: [], labelInk: null,
    };
    // SolidBackground 自帶 Sprite，所以有色塊或貼圖 skin 的節點也算有 Sprite
    if (sn.type === 'label' && sn.skinSlot) throw new Error(`label ${sn.name} 帶 skinSlot，本測試未建模`);
    if (sn.type === 'panel' || sn.type === 'button') {
        const slot = sn.skinSlot ? skin[sn.skinSlot] : undefined;
        if (sn.skinSlot && !slot) throw new Error(`${sn.name} 的 skinSlot「${sn.skinSlot}」不在 skin 內`);
        if (!slot) n.bg = FALLBACK; // buildPanel 沒有 skin 時的佔位 SolidBackground
        else if (slot.kind === 'color-rect' || slot.kind === 'color') n.bg = resolveColor(colors, slot.color ?? '');
        else n.bgArt = slot.kind; // 貼圖 skin：Sprite 的 color 是白，換皮抓不到
    }
    if (sn.type === 'label') {
        const style = sn.styleSlot ? skin[sn.styleSlot] : undefined;
        if (sn.styleSlot && !style) throw new Error(`${sn.name} 的 styleSlot「${sn.styleSlot}」不在 skin 內`);
        n.labelRgb = style?.color ? resolveColor(colors, style.color) : WHITE;
    }
    n.hasSprite = n.hasSprite || n.bg !== null || n.bgArt !== null;
    n.children = (sn.children ?? []).map((c) => build(c, n, skin, colors));
    return n;
}

/** 與 LobbyMaterialSkin.reskinVisit 同一套分類；keepOn 為 true 時套用 reskinKeepChild 的保留名單 */
function dress(n: Mn, spec: MaterialSpec, keepOn: boolean): void {
    const role = roleOf(n);
    if (role === 'red') {
        const btn = n.type === 'button' ? n : (n.parent?.type === 'button' ? n.parent : null);
        if (btn && !btn.plate) plateOn(btn, reskinButtonKind(btn.name), keepOn);
    } else if (role === 'dark' && !isReskinBackdropName(n.name) && !n.plate) {
        plateOn(n, 'panel', keepOn);
    }
    if (n.labelRgb && reskinColorRole(n.labelRgb) === 'gold') {
        const ink = reskinLabelInk(nearestPlate(n), spec);
        if (ink) n.labelInk = ink;
    }
    for (const c of n.children) dress(c, spec, keepOn);
}

function plateOn(n: Mn, kind: string, keepOn: boolean): void {
    n.plate = kind;
    n.keep = keepOn ? keepNames(n) : [];
    // MaterialPlate._strip：隱藏自己的底；非標籤子節點整個停用（keep 內的除外）；有標籤的子節點往下剝
    stripPlate(n);
}

/** 與 reskinKeepNames 相同：保留名單對每一層子孫生效，有圖、無字、非黑紅的節點不停用 */
function keepNames(n: Mn): string[] {
    const names: string[] = [];
    const visit = (p: Mn): void => {
        for (const c of p.children) {
            if (reskinKeepChild({ hasLabel: hasLabelDeep(c), hasImage: c.hasSprite, role: roleOf(c) })) names.push(c.name);
            else visit(c);
        }
    };
    visit(n);
    return names;
}

function stripPlate(n: Mn): void {
    n.bgHidden = true;
    for (const c of n.children) {
        if (n.keep.includes(c.name)) continue;
        if (hasLabelDeep(c)) stripChild(c, n.keep);
        else c.active = false;
    }
}

function stripChild(c: Mn, keep: string[]): void {
    c.bgHidden = true;
    for (const d of c.children) {
        if (keep.includes(d.name)) continue;
        if (hasLabelDeep(d)) stripChild(d, keep);
        else d.active = false;
    }
}

function nearestPlate(n: Mn): string | null {
    for (let c: Mn | null = n; c; c = c.parent) if (c.plate) return c.plate;
    return null;
}

function visible(n: Mn): boolean {
    for (let c: Mn | null = n; c; c = c.parent) if (!c.active) return false;
    return true;
}

function walk(n: Mn, out: Mn[] = []): Mn[] {
    out.push(n);
    for (const c of n.children) walk(c, out);
    return out;
}

interface Report { contrast: string[]; dark: string[]; red: string[]; maskPlated: string[]; imageHidden: string[]; unclassified: string[]; checkedLabels: number; }

function audit(root: Mn): Report {
    const all = walk(root);
    const report: Report = { contrast: [], dark: [], red: [], maskPlated: [], imageHidden: [], unclassified: [], checkedLabels: 0 };
    for (const n of all) {
        const shown = visible(n) && !n.bgHidden && !!n.bg;
        if (shown && n.bg) {
            const role = reskinColorRole(n.bg);
            if (role === 'dark' && !isReskinBackdropName(n.name)) report.dark.push(n.name);
            if (role === 'red') report.red.push(n.name);
            if (role === null) report.unclassified.push(`${n.name}(#${[n.bg.r, n.bg.g, n.bg.b].map((v) => v.toString(16).padStart(2, '0')).join('')})`);
        }
        if (shown && n.bgArt) report.unclassified.push(`${n.name}(art:${n.bgArt})`);
        if (n.plate && isReskinBackdropName(n.name)) report.maskPlated.push(n.name);
        if (n.type === 'image' && !visible(n)) report.imageHidden.push(n.name);
    }
    for (const l of all) {
        if (l.type !== 'label' || !visible(l)) continue;
        const surface = surfaceOf(l);
        if (!surface) continue;
        report.checkedLabels++;
        const ink = l.labelInk ? hex(l.labelInk) : (l.labelRgb ?? WHITE);
        const ratio = contrast(ink, surface.rgb);
        if (ratio < 4.5) report.contrast.push(`${l.name} ${ratio.toFixed(2)} on ${surface.name}`);
    }
    return report;
}

function surfaceOf(l: Mn): { rgb: Rgb; name: string } | null {
    for (let c = l.parent; c; c = c.parent) {
        if (c.plate) return { rgb: hex(c.plate === 'main' ? PLATE_FACE.main : PORCELAIN_PAPER), name: `${c.name}[plate:${c.plate}]` };
        if (c.bg && !c.bgHidden && visible(c)) return { rgb: c.bg, name: c.name };
    }
    return null;
}

function loadScreen(screenId: string, keepOn: boolean, layoutName: string): Report {
    const screen = readJson(`screens/${screenId}.json`);
    const skinFile = `skins/${screen.skin}.json`;
    const skin: Record<string, SpecSlot> = readJson(skinFile).slots ?? {};
    const colors: Record<string, string> = readJson('ui-design-tokens.json').colors;
    const spec: MaterialSpec = readJson('skins/premium-kit-default.json').kit.materials[RESKIN_MATERIAL];
    const layout = readJson(`layouts/${layoutName}.json`);
    const root = build(layout.root, null, skin, colors);
    dress(root, spec, keepOn);
    return audit(root);
}

/** 白名單頁與其版面：直屏變體（layoutPortrait）有檔就另跑一次；portraitOverrides 只改尺寸與位置，沿用同一棵樹 */
function layoutsOf(screenId: string): Array<{ label: string; layout: string }> {
    const screen = readJson(`screens/${screenId}.json`);
    const out = [{ label: '橫屏', layout: screen.layout }];
    if (screen.layoutPortrait) out.push({ label: '直屏', layout: screen.layoutPortrait });
    else if (screen.portraitOverrides) out.push({ label: '直屏（overrides 同樹）', layout: screen.layout });
    return out;
}

export function createPorcelainReskinPagesSuite(): TestSuite {
    const suite = new TestSuite('PorcelainReskinPages (白名單 7 頁逐頁換皮，issue 5484)');
    // keepOn＝true：與 LobbyMaterialSkin.reskinVisit 一樣，掛板時帶 reskinKeepChild 保留名單
    const KEEP_ON = true;

    const screens = [...PORCELAIN_RESKIN_SCREENS];
    suite.test('白名單 7 頁都有 screen／skin 與版面檔', () => {
        assert.equals(screens.length, 7, '白名單數量');
        for (const id of screens) {
            const screen = readJson(`screens/${id}.json`);
            assert.isTrue(fs.existsSync(path.join(SPEC, `skins/${screen.skin}.json`)), `${id} skin 缺檔`);
            assert.isTrue(fs.existsSync(path.join(SPEC, `layouts/${screen.layout}.json`)), `${id} layout 缺檔`);
        }
    });

    for (const id of screens) {
        for (const { label, layout } of layoutsOf(id)) {
            suite.test(`${id} ${label}（${layout}）：對比、黑底、紅塊、遮罩、圖`, () => {
                const r = loadScreen(id, KEEP_ON, layout);
                assert.isTrue(r.checkedLabels > 0, '沒有可檢查的文字');
                assert.isTrue(r.contrast.length === 0, `對比不足 ${r.contrast.length}：${r.contrast.join('；')}`);
                assert.isTrue(r.dark.length === 0, `殘留黑底：${r.dark.join('、')}`);
                assert.isTrue(r.red.length === 0, `殘留紅塊：${r.red.join('、')}`);
                assert.isTrue(r.maskPlated.length === 0, `遮罩被掛板：${r.maskPlated.join('、')}`);
                assert.isTrue(r.imageHidden.length === 0, `板上的圖被隱藏：${r.imageHidden.join('、')}`);
            });

            suite.test(`${id} ${label}：不被分類到的底色（列出）`, () => {
                const r = loadScreen(id, KEEP_ON, layout);
                assert.isTrue(r.unclassified.length === 0, `未分類底色：${r.unclassified.join('、')}`);
            });
        }
    }

    return suite;
}

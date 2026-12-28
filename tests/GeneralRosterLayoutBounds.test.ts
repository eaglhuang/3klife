/**
 * GeneralRosterLayoutBounds — 名冊畫面（篩選鈕開啟）的盒子出框、重疊、字級與可見列檢查。
 *
 * 幾何來源（全部靜態，未在螢幕上看過）：
 * - 版面檔：assets/resources/ui-spec/layouts/general-list-main{,.portrait}.json（標題、欄頭、名冊、列模板的 widget／尺寸／字級）
 * - 欄頭與名冊 top：ui/core/GeneralListLayout.ts generalListTops
 * - 篩選列：ui/core/GeneralRosterFilter.ts rosterChipGrid（列高、鈕寬、單排或兩排）
 * - 縮放與安全區：shared/ReadableFontSize.ts screenCssScale、ui/kit/UiKitLogic.ts uiSafeInsets、ui/core/AdaptiveResolution.ts 規則
 * - 組件中的位移：GeneralListComposite 的 _chipShiftedTops、_setChipShiftedHeaderParts（標題與排序底板隨欄頭下移）
 *
 * 本檔不載入 cc，組件本身不跑；位移邏輯在此以同一規則重算。
 */
import * as fs from 'fs';
import * as path from 'path';
import { ROSTER_CHIP_IDS, rosterChipGrid, ROSTER_CHIP_LONGEST_TEXT } from '../assets/scripts/ui/core/GeneralRosterFilter';
import { generalListTops, rosterCardSpot } from '../assets/scripts/ui/core/GeneralListLayout';
import { fitPremiumText } from '../assets/scripts/ui/core/PremiumKitLogic';
import { LANDSCAPE_DESIGN, PORTRAIT_DESIGN } from '../assets/scripts/ui/core/OrientationCore';
import { uiSafeInsets, UI_KIT } from '../assets/scripts/ui/kit/UiKitLogic';
import { screenCssScale } from '../assets/scripts/shared/ReadableFontSize';
import { TestSuite, assert } from './TestRunner';

const LAYOUT_DIR = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts');
const KIT_BUTTON_PAD_CSS = 24;
const MIN_FONT_CSS = 12;
const CAPTION_FONT_CSS = UI_KIT.buttonFont;

export interface Box { name: string; x: number; y: number; w: number; h: number }
export interface Frame { width: number; height: number }

interface SpecNode {
    name?: string; type?: string; width?: number; height?: number; fontSize?: number;
    widget?: { top?: number; left?: number; right?: number; bottom?: number; vCenter?: number };
    layout?: { spacingY?: number; spacing?: number; paddingTop?: number; paddingBottom?: number };
    itemTemplate?: SpecNode;
    children?: SpecNode[];
}

function loadSpec(portrait: boolean): SpecNode {
    const file = portrait ? 'general-list-main.portrait.json' : 'general-list-main.json';
    return JSON.parse(fs.readFileSync(path.join(LAYOUT_DIR, file), 'utf8')).root as SpecNode;
}

function searchNode(n: SpecNode | undefined, name: string): SpecNode | undefined {
    if (!n) return undefined;
    if (n.name === name) return n;
    for (const c of n.children ?? []) {
        const hit = searchNode(c, name);
        if (hit) return hit;
    }
    return undefined;
}

function findNode(n: SpecNode | undefined, name: string): SpecNode {
    const hit = searchNode(n, name);
    if (!hit) throw new Error(`layout node missing: ${name}`);
    return hit;
}

/** 每個方向的螢幕縮放：1 設計單位＝幾個 css px（同 OrientationManager 的 pickResolutionPolicy 結果） */
export function cssScaleFor(portrait: boolean, screenW: number, screenH: number): number {
    const d = portrait ? PORTRAIT_DESIGN : LANDSCAPE_DESIGN;
    return screenCssScale(screenW, screenH, d.width, d.height);
}

/** 可見設計畫布扣掉安全區（手機短邊 < 500 css 才套 kit 下限）後的框 */
export function frameFor(portrait: boolean, screenW: number, screenH: number): { frame: Frame; scale: number } {
    const scale = cssScaleFor(portrait, screenW, screenH);
    const visible = { width: screenW / scale, height: screenH / scale };
    const ins = uiSafeInsets(visible, { left: 0, right: 0, top: 0, bottom: 0 }, scale);
    return { frame: { width: visible.width - ins.left - ins.right, height: visible.height - ins.top - ins.bottom }, scale };
}

export interface RosterLayout {
    portrait: boolean;
    scale: number;
    frame: Frame;
    boxes: Box[];
    chipGrid: ReturnType<typeof rosterChipGrid>;
    chipShift: number;
    /** 名冊視窗（DataList）與第一張列（卡片） */
    viewport: Box;
    firstRow: Box;
    /** 各字級（渲染後 css px）的最小值，供字級檢查 */
    fonts: { name: string; css: number }[];
    /** 篩選鈕長字是否換行（換行時每行的字級與高度已在 fonts 內） */
    chipWrapped: boolean;
}

/**
 * 依版面檔與 GeneralListComposite 的位移規則，算出名冊畫面的盒子。
 * fixShiftedParts：true＝目前實作（篩選列開啟時標題與排序底板隨欄頭下移）；false＝修正前（只移欄頭與名冊）。
 */
export function buildRosterLayout(portrait: boolean, screenW: number, screenH: number, chipOn: boolean, fixShiftedParts = true): RosterLayout {
    const spec = loadSpec(portrait);
    const { frame, scale } = frameFor(portrait, screenW, screenH);
    const main = findNode(spec, 'MainContainer');
    const mw = main.widget ?? {};
    const mainBox = { x: mw.left ?? 0, y: mw.top ?? 0, w: frame.width - (mw.left ?? 0) - (mw.right ?? 0), h: frame.height - (mw.top ?? 0) - (mw.bottom ?? 0) };
    const listPanel = mainBox;
    const tops = generalListTops(portrait, false);
    const grid = rosterChipGrid(listPanel.w, ROSTER_CHIP_IDS.length, scale);
    const shift = chipOn ? grid.height : 0;
    const headerTop = tops.header + shift;
    const listTop = tops.list + shift;
    const boxes: Box[] = [];
    const fonts: { name: string; css: number }[] = [];

    // 標題：橫屏在 ListPanel 內（隨欄頭下移）；直屏在 HeaderBar 內（不動）
    const title = findNode(spec, 'Title');
    if (portrait) {
        const bar = findNode(spec, 'HeaderBar');
        const bw = bar.widget ?? {};
        const barBox = { x: bw.left ?? 0, y: bw.top ?? 0, w: frame.width - (bw.left ?? 0) - (bw.right ?? 0), h: bar.height ?? 0 };
        const tw = title.widget ?? {};
        boxes.push({ name: 'title', x: barBox.x + (tw.left ?? 0), y: barBox.y + (barBox.h - (title.height ?? 0)) / 2, w: title.width ?? 0, h: title.height ?? 0 });
    } else {
        const tw = title.widget ?? {};
        const titleTop = (tw.top ?? 0) + (chipOn && fixShiftedParts ? shift : 0);
        boxes.push({ name: 'title', x: listPanel.x + (tw.left ?? 0), y: listPanel.y + titleTop, w: title.width ?? 0, h: title.height ?? 0 });
    }
    fonts.push({ name: 'title', css: (title.fontSize ?? 0) * scale });

    // 篩選列（橫屏單排、直屏兩排）：頂端＝欄頭原本的 top，鈕與列高由 rosterChipGrid 給
    let chipWrapped = false;
    if (chipOn) {
        const rowY = listPanel.y + tops.header;
        boxes.push({ name: 'chipRow', x: listPanel.x, y: rowY, w: listPanel.w, h: grid.height });
        const caption = fitPremiumText(ROSTER_CHIP_LONGEST_TEXT, grid.slots[0].width - KIT_BUTTON_PAD_CSS / scale, Math.ceil(CAPTION_FONT_CSS / scale), Math.ceil(MIN_FONT_CSS / scale));
        chipWrapped = caption.wrap;
        fonts.push({ name: 'chipCaption', css: caption.fontSize * scale });
        grid.slots.forEach((slot, i) => {
            const top = rowY + (grid.height / 2 - slot.y - grid.chipHeight / 2);
            boxes.push({ name: `chip${i}`, x: listPanel.x + listPanel.w / 2 + slot.x - slot.width / 2, y: top, w: slot.width, h: grid.chipHeight });
        });
    }

    // 欄頭列與排序底板
    const header = findNode(spec, 'ColumnHeaderRow');
    const hw = header.widget ?? {};
    const hx = listPanel.x + (hw.left ?? 0);
    const hwid = listPanel.w - (hw.left ?? 0) - (hw.right ?? 0);
    boxes.push({ name: 'header', x: hx, y: listPanel.y + headerTop, w: hwid, h: header.height ?? 0 });
    const backs = findNode(spec, 'SortButtonBacks');
    const bw2 = backs.widget ?? {};
    const backsTop = (bw2.top ?? 0) + (chipOn && fixShiftedParts ? shift : 0);
    boxes.push({ name: 'sortBacks', x: listPanel.x + (bw2.left ?? 0), y: listPanel.y + backsTop, w: listPanel.w - (bw2.left ?? 0) - (bw2.right ?? 0), h: backs.height ?? 0 });
    const headerFonts = (header.children ?? []).map((c) => c.fontSize ?? 0);
    fonts.push({ name: 'headerLabel', css: Math.min(...headerFonts) * scale });

    // 名冊視窗
    const list = findNode(spec, 'DataList');
    const lw = list.widget ?? {};
    const viewport: Box = { name: 'list', x: listPanel.x + (lw.left ?? 0), y: listPanel.y + listTop, w: listPanel.w - (lw.left ?? 0) - (lw.right ?? 0), h: listPanel.h - listTop - (lw.bottom ?? 0) };
    boxes.push(viewport);

    // 第一張列（卡片）：直屏一欄靠左滿寬；橫屏兩欄，第一張在左欄
    const tpl = list.itemTemplate ?? {};
    const rowH = tpl.height ?? 0;
    const pad = list.layout?.paddingTop ?? 0;
    const padBottom = list.layout?.paddingBottom ?? 0;
    const gap = list.layout?.spacingY ?? list.layout?.spacing ?? 0;
    const cardW = portrait ? viewport.w : viewport.w * 0.49;
    const spot = rosterCardSpot(0, { cardW, cardH: rowH, gap, pad });
    const spotX = portrait ? 0 : spot.x;
    const firstRow: Box = { name: 'firstRow', x: viewport.x + viewport.w / 2 + spotX - cardW / 2, y: viewport.y + spot.y - rowH / 2, w: cardW, h: rowH };
    const rowFonts = (tpl.children ?? []).map((c) => c.fontSize ?? 0).filter((v) => v > 0);
    fonts.push({ name: 'rowLabel', css: Math.min(...rowFonts) * scale });

    return { portrait, scale, frame, boxes, chipGrid: grid, chipShift: shift, viewport, firstRow, fonts, chipWrapped };
}

export function overlaps(a: Box, b: Box): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function insideFrame(b: Box, f: Frame): boolean {
    return b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= f.width + 0.01 && b.y + b.h <= f.height + 0.01;
}

/** 一組需要互不重疊的盒子（篩選列以各顆鈕代表；名冊視窗與其內的列另外檢查） */
export function topLevelBoxes(l: RosterLayout): Box[] {
    // sortBacks 與欄頭列同一區（底板襯在字下），另於下方單獨檢查它與篩選列不重疊
    return l.boxes.filter((b) => b.name !== 'list' && b.name !== 'chipRow' && b.name !== 'sortBacks');
}

const CASES: { name: string; portrait: boolean; w: number; h: number }[] = [
    { name: '390×844 直拿', portrait: true, w: 390, h: 844 },
    { name: '844×390 橫拿', portrait: false, w: 844, h: 390 },
];

export function createGeneralRosterLayoutBoundsSuite(): TestSuite {
    const suite = new TestSuite('GeneralRosterLayoutBounds');

    for (const c of CASES) {
        suite.test(`${c.name}：篩選列開啟時，標題、篩選鈕、欄頭、排序底板全在畫面框內`, () => {
            const l = buildRosterLayout(c.portrait, c.w, c.h, true);
            for (const b of [...topLevelBoxes(l), ...l.boxes.filter((x) => x.name === 'sortBacks')]) assert.isTrue(insideFrame(b, l.frame), `${b.name} 出框 ${JSON.stringify(b)} frame ${JSON.stringify(l.frame)}`);
        });

        suite.test(`${c.name}：篩選列開啟時，頂層盒子互不重疊`, () => {
            const boxes = topLevelBoxes(buildRosterLayout(c.portrait, c.w, c.h, true));
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    assert.isFalse(overlaps(boxes[i], boxes[j]), `${boxes[i].name} 與 ${boxes[j].name} 重疊`);
                }
            }
        });

        suite.test(`${c.name}：每顆篩選鈕都在篩選列內，且篩選列與欄頭列互不重疊`, () => {
            const l = buildRosterLayout(c.portrait, c.w, c.h, true);
            const row = l.boxes.find((b) => b.name === 'chipRow')!;
            const header = l.boxes.find((b) => b.name === 'header')!;
            const backs = l.boxes.find((b) => b.name === 'sortBacks')!;
            assert.isFalse(overlaps(row, header), '篩選列與欄頭列重疊');
            assert.isFalse(overlaps(row, backs), '篩選列與排序底板重疊');
            for (const b of l.boxes.filter((x) => x.name.startsWith('chip'))) {
                assert.isTrue(b.x >= row.x - 0.01 && b.x + b.w <= row.x + row.w + 0.01 && b.y >= row.y - 0.01 && b.y + b.h <= row.y + row.h + 0.01, `${b.name} 超出篩選列`);
            }
        });

        suite.test(`${c.name}：名冊視窗至少放得下一整張列（含上下內距）`, () => {
            const l = buildRosterLayout(c.portrait, c.w, c.h, true);
            assert.isTrue(l.firstRow.h > 0, '列高為 0');
            assert.isTrue(insideFrame(l.firstRow, l.frame), 'first row 出框');
            assert.isTrue(l.viewport.h >= l.firstRow.h + 8 + 8 - 0.01, `視窗高 ${l.viewport.h} 放不下列高 ${l.firstRow.h}+上下內距 16`);
            assert.isTrue(overlaps(l.firstRow, l.viewport) && l.firstRow.y >= l.viewport.y, '第一列應在視窗內');
        });

        suite.test(`${c.name}：渲染字級（css）皆 >= 12`, () => {
            const l = buildRosterLayout(c.portrait, c.w, c.h, true);
            for (const f of l.fonts) assert.isTrue(f.css >= MIN_FONT_CSS - 0.001, `${f.name} 只有 ${f.css.toFixed(2)} css`);
        });

        suite.test(`${c.name}：篩選鈕長字放不進一行時換行，行高仍在鈕內`, () => {
            const l = buildRosterLayout(c.portrait, c.w, c.h, true);
            if (!l.chipWrapped) return;
            const chip = l.boxes.find((b) => b.name === 'chip0');
            assert.isTrue(!!chip, 'chip0 缺');
            const lines = 2;
            const lineH = Math.ceil((l.fonts.find((f) => f.name === 'chipCaption')?.css ?? 0) / l.scale * 1.3);
            assert.isTrue(lines * lineH <= chip!.h - 6 / l.scale, '換行後超出鈕高');
        });
    }

    suite.test('修正前（只移欄頭與名冊）：橫屏與直屏的排序底板都會被篩選列蓋住', () => {
        for (const c of CASES) {
            const l = buildRosterLayout(c.portrait, c.w, c.h, true, false);
            const chipRow = l.boxes.find((b) => b.name === 'chipRow')!;
            const backs = l.boxes.find((b) => b.name === 'sortBacks')!;
            assert.isTrue(overlaps(chipRow, backs), `${c.name} 修正前應重疊（回歸錨點）`);
        }
    });

    suite.test('橫屏：修正前標題與篩選列重疊，修正後標題隨欄頭下移', () => {
        const before = buildRosterLayout(false, 844, 390, true, false);
        const after = buildRosterLayout(false, 844, 390, true, true);
        assert.isTrue(overlaps(before.boxes.find((b) => b.name === 'title')!, before.boxes.find((b) => b.name === 'chipRow')!));
        assert.isFalse(overlaps(after.boxes.find((b) => b.name === 'title')!, after.boxes.find((b) => b.name === 'chipRow')!));
    });

    suite.test('篩選列關閉時：標題與排序底板位置與原本版面檔一致（行為不變）', () => {
        for (const c of CASES) {
            const off = buildRosterLayout(c.portrait, c.w, c.h, false);
            const spec = loadSpec(c.portrait);
            const backs = findNode(spec, 'SortButtonBacks');
            const listPanelY = off.boxes.find((b) => b.name === 'header')!.y - generalListTops(c.portrait, false).header;
            const sb = off.boxes.find((b) => b.name === 'sortBacks')!;
            assert.isTrue(Math.abs(sb.y - (listPanelY + (backs.widget?.top ?? 0))) < 0.01, `${c.name} 排序底板 top 變了`);
            const title = off.boxes.find((b) => b.name === 'title')!;
            const titleJson = findNode(spec, 'Title');
            if (!c.portrait) assert.isTrue(Math.abs(title.y - (listPanelY + (titleJson.widget?.top ?? 0))) < 0.01, '橫屏標題 top 變了');
            assert.equals(0, off.chipShift);
        }
    });

    return suite;
}

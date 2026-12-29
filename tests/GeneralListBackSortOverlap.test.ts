/**
 * GeneralListBackSortOverlap.test.ts — 武將列表（含關係圖鑑）右上共用返回鈕不蓋最右邊的排序鈕。
 *
 * 直屏 390x844 實機：返回鈕貼右上（安全區上緣 47 css＋6），會蓋住最右邊的年齡欄頭（排序鈕）。
 * 橫屏最右邊是「說明」鈕（SortInfo），同樣不能被蓋。
 *
 * 幾何來源同 GeneralRosterLayoutBounds：版面檔、generalListTops、縮放與安全區規則；返回鈕用共用元件 backButtonCenter 算。
 * 座標以「畫布可見框左上角」為原點，名冊版面的原點直屏在畫布頂端、橫屏在左安全區。
 */
import * as fs from 'fs';
import * as path from 'path';
import { backButtonCenter, BACK_BUTTON_CSS } from '../assets/scripts/ui/kit/UiBackButton';
import { uiSafeInsets } from '../assets/scripts/ui/kit/UiKitLogic';
import { rosterChipWidth } from '../assets/scripts/ui/core/GeneralListLayout';
import { LANDSCAPE_DESIGN, PORTRAIT_DESIGN } from '../assets/scripts/ui/core/OrientationCore';
import { screenCssScale } from '../assets/scripts/shared/ReadableFontSize';
import { Box, buildRosterLayout, overlaps } from './GeneralRosterLayoutBounds.test';
import { TestSuite, assert } from './TestRunner';

const LAYOUT_DIR = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts');
const CHIP_GAP = 8;

/** 直屏：小到 360 寬、高到 932；橫屏：短邊 360 到 430 */
const PORTRAIT_SCREENS: [number, number][] = [[360, 640], [360, 780], [375, 667], [390, 844], [412, 915], [430, 932]];
const LANDSCAPE_SCREENS: [number, number][] = [[640, 360], [667, 375], [812, 375], [844, 390], [932, 430]];

interface SpecNode { name?: string; width?: number; layout?: { spacing?: number }; children?: SpecNode[] }

function findNode(n: SpecNode | undefined, name: string): SpecNode | undefined {
    if (!n) return undefined;
    if (n.name === name) return n;
    for (const c of n.children ?? []) {
        const hit = findNode(c, name);
        if (hit) return hit;
    }
    return undefined;
}

function loadRoot(portrait: boolean): SpecNode {
    const file = portrait ? 'general-list-main.portrait.json' : 'general-list-main.json';
    return JSON.parse(fs.readFileSync(path.join(LAYOUT_DIR, file), 'utf8')).root as SpecNode;
}

/** 返回鈕（共用元件算出的位置）換到名冊版面的座標 */
function backBox(portrait: boolean, screenW: number, screenH: number): Box {
    const d = portrait ? PORTRAIT_DESIGN : LANDSCAPE_DESIGN;
    const scale = screenCssScale(screenW, screenH, d.width, d.height);
    const visible = { width: screenW / scale, height: screenH / scale };
    const ins = uiSafeInsets(visible, { left: 0, right: 0, top: 0, bottom: 0 }, scale);
    const cc = require('cc');
    const saved = cc.view;
    try {
        cc.view = { getFrameSize: () => ({ width: screenW, height: screenH }), getDesignResolutionSize: () => ({ width: d.width, height: d.height }) };
        const c = backButtonCenter(visible, ins);
        const half = BACK_BUTTON_CSS / scale / 2;
        // 名冊原點：直屏在畫布頂端；橫屏在左安全區（版面寬度已扣掉左右安全區）
        const originX = portrait ? 0 : ins.left;
        // Cocos 節點 y 向上為正：換成由上往下的座標
        return { name: 'back', x: c.x + visible.width / 2 - half - originX, y: visible.height / 2 - c.y - half, w: half * 2, h: half * 2 };
    } finally {
        cc.view = saved;
    }
}

/** 欄頭列每一顆排序鈕的框（名冊座標）；直屏用版面檔寬度，橫屏與 _fitSortChips 同規則平分 */
function sortButtons(portrait: boolean, header: Box): Box[] {
    const row = findNode(loadRoot(portrait), 'ColumnHeaderRow');
    const cols = row?.children ?? [];
    const spacing = row?.layout?.spacing ?? CHIP_GAP;
    return cols.map((col, i) => {
        const w = portrait ? (col.width ?? 0) : rosterChipWidth(header.w, cols.length, CHIP_GAP);
        return { name: col.name ?? `col${i}`, x: header.x + i * (w + spacing), y: header.y, w, h: header.h };
    });
}

export function createGeneralListBackSortOverlapSuite(): TestSuite {
    const suite = new TestSuite('GeneralListBackSortOverlap（返回鈕不蓋排序鈕）');

    const cases: { portrait: boolean; w: number; h: number }[] = [
        ...PORTRAIT_SCREENS.map(([w, h]) => ({ portrait: true, w, h })),
        ...LANDSCAPE_SCREENS.map(([w, h]) => ({ portrait: false, w, h })),
    ];

    for (const c of cases) {
        const tag = `${c.w}x${c.h} ${c.portrait ? '直拿' : '橫拿'}`;
        for (const chipOn of [false, true]) {
            suite.test(`${tag}${chipOn ? '（篩選列開）' : ''}：返回鈕矩形與所有排序鈕不相交`, () => {
                const l = buildRosterLayout(c.portrait, c.w, c.h, chipOn);
                const header = l.boxes.find((b) => b.name === 'header')!;
                const back = backBox(c.portrait, c.w, c.h);
                const sorts = sortButtons(c.portrait, header);
                assert.isTrue(sorts.length > 0, '找不到排序鈕');
                for (const s of sorts) {
                    assert.isFalse(overlaps(back, s), `${tag}：返回鈕 ${JSON.stringify(back)} 蓋到 ${s.name} ${JSON.stringify(s)}`);
                }
            });
        }
    }

    return suite;
}

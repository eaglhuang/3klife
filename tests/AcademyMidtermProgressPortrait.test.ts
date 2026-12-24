/**
 * 學府直式手機版（期中考評、進度回顧）：版面檔與 FlowView 對照、字級、按鈕高、不出框。
 *
 * 涵蓋：兩個畫面的 screen 宣告 layoutPortrait、直式版面設計尺寸 1080×1920、
 * FlowView 每個 key 都有節點、樣式槽與皮膚一致、
 * 字級與按鈕高以手機實際像素（PortraitPhoneScale）驗證、數值節點不出父層、兄弟節點垂直不重疊。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas } from './helpers/PortraitPhoneScale';
import { academyMidtermView, type AcademyMidtermViewModel } from '../assets/scripts/ui/core/AcademyMidtermView';
import {
    academyProgressReviewView,
    buildAcademyProgressReviewViewModel,
} from '../assets/scripts/ui/core/AcademyProgressReviewView';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import type { AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
const SPEC = path.join(ROOT, 'assets/resources/ui-spec');
/** 字級下限（手機像素）：資訊密集的頁面，小字不低於 16 px（360×640）／18 px（390×844 以上） */
/** 與既有直式測試同一組：390／412 寬按鈕高 ≥ 60 px，360×640 ≥ 56 px */
const PHONE_MIN_FONT: ReadonlyArray<readonly [number, number, number, number]> = [[390, 844, 18, 60], [412, 892, 18, 60], [360, 640, 16, 56]];
const DESIGN_W = 1080;
const DESIGN_H = 1920;

interface Node {
    name: string;
    type?: string;
    id?: string;
    skinSlot?: string;
    styleSlot?: string;
    height?: number;
    width?: number;
    widget?: Record<string, number | string | boolean>;
    children?: Node[];
}

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(SPEC, rel), 'utf8')) as T;
}

function flatten(n: Node, out: Node[] = []): Node[] {
    out.push(n);
    for (const c of n.children ?? []) flatten(c, out);
    return out;
}

const identity: AcademyFlowTextLookup = (k) => k;

function midtermStates(): AcademyFlowViewState[] {
    const stats: AcademyStats = { str: 11, lea: 22, int: 33, pol: 44, cha: 55 };
    const base: AcademyMidtermViewModel = { turn: 12, stats, options: ['STRENGTH', 'BALANCE', 'NOURISH'], picked: null };
    return [
        academyMidtermView(base, identity),
        academyMidtermView({ ...base, picked: 'BALANCE' }, identity),
        academyMidtermView({ ...base, options: ['STRENGTH'], picked: 'STRENGTH' }, identity),
    ];
}

function progressStates(): AcademyFlowViewState[] {
    const snap = (turn: number) => ({
        currentTurn: turn,
        stats: { str: 5, lea: 6, int: 7, pol: 8, cha: 9 },
        turnTotalHistory: [],
        midtermMissed: false,
    });
    return [
        academyProgressReviewView(buildAcademyProgressReviewViewModel(snap(6) as never), identity),
        academyProgressReviewView(buildAcademyProgressReviewViewModel(snap(5) as never), identity),
    ];
}

/** 版面檔的 id 與 skin 槽檢查，兩頁共用 */
function checkLayoutCovers(layoutRel: string, screenRel: string, skinRel: string, states: AcademyFlowViewState[], tag: string): void {
    const layout = readJson<{ canvas: { designWidth: number; designHeight: number }; root: Node }>(layoutRel);
    assert.equals(DESIGN_W, layout.canvas.designWidth, `${tag} 設計寬`);
    assert.equals(DESIGN_H, layout.canvas.designHeight, `${tag} 設計高`);
    const screen = readJson<{ layoutPortrait?: string }>(screenRel);
    assert.equals(path.basename(layoutRel, '.json'), screen.layoutPortrait, `${tag} screen 應宣告 layoutPortrait`);
    const nodes = flatten(layout.root);
    const ids = new Set(nodes.map((n) => n.id).filter((x): x is string => !!x));
    const skin = readJson<{ slots: Record<string, { kind: string; fontSize?: number }> }>(skinRel);
    for (const n of nodes) {
        for (const slot of [n.skinSlot, n.styleSlot]) {
            if (slot) assert.isTrue(!!skin.slots[slot], `${tag} 皮膚缺少樣式槽 ${slot}`);
        }
    }
    for (const st of states) {
        for (const block of [st.texts, st.actives, st.enabled]) {
            for (const key of Object.keys(block)) assert.isTrue(ids.has(key), `${tag} 直式版面缺少節點 ${key}`);
        }
        for (const key of Object.keys(st.fills ?? {})) assert.isTrue(ids.has(key), `${tag} 缺少填充節點 ${key}`);
    }
}

/** 字級（設計單位）換成手機像素後不低於下限；按鈕高不低於 60 px */
function checkPhoneSizes(layoutRel: string, skinRel: string, buttonIds: RegExp, tag: string): void {
    const layout = readJson<{ root: Node }>(layoutRel);
    const skin = readJson<{ slots: Record<string, { fontSize?: number }> }>(skinRel);
    const nodes = flatten(layout.root);
    for (const [w, h, minFont, minBtn] of PHONE_MIN_FONT) {
        const c = phoneCanvas(w, h);
        for (const n of nodes) {
            if (n.type !== 'label' || !n.styleSlot) continue;
            const px = (skin.slots[n.styleSlot].fontSize ?? 0) * c.scale;
            assert.isTrue(px >= minFont, `${tag} ${w}x${h} 字級太小：${n.name} ${px.toFixed(1)} px`);
        }
        for (const n of nodes) {
            if (n.type !== 'button' || !buttonIds.test(n.id ?? '')) continue;
            const px = (n.height ?? 0) * c.scale;
            assert.isTrue(px >= minBtn, `${tag} ${w}x${h} 按鈕太矮：${n.name} ${px.toFixed(1)} px`);
        }
    }
}

/** 像素值直接用；百分比（如 "3%"）依父層寬換算；父層寬未知時回 null */
function toPx(v: number | string | boolean | undefined, parentW: number | null): number | null {
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.endsWith('%') && parentW !== null) return (parseFloat(v) / 100) * parentW;
    return null;
}

/**
 * 只檢查有像素值的節點：數值 top＋height 不出父層（父層高已知時）；
 * 同一父層內，若兩者在 x 向也有像素範圍且都有寬，則 y 向不得重疊。百分比節點略過（版面由引擎換算）。
 */
function checkGeometry(layoutRel: string, tag: string): void {
    const layout = readJson<{ root: Node }>(layoutRel);
    type Box = { name: string; x0: number | null; x1: number | null; y0: number; y1: number };
    const visit = (n: Node, parentH: number | null, parentW: number | null): void => {
        const kids = n.children ?? [];
        const boxes: Box[] = [];
        for (const c of kids) {
            const top = c.widget?.top;
            const hh = c.height;
            if (typeof top !== 'number' || typeof hh !== 'number') continue;
            if (parentH !== null) assert.isTrue(top + hh <= parentH + 0.5, `${tag} ${c.name} 超出父層 ${n.name}`);
            const left = toPx(c.widget?.left, parentW);
            const right = toPx(c.widget?.right, parentW);
            const width = c.width;
            let x0: number | null = null;
            let x1: number | null = null;
            if (left !== null && typeof width === 'number') { x0 = left; x1 = left + width; }
            else if (left !== null && right !== null && parentW !== null) { x0 = left; x1 = parentW - right; }
            boxes.push({ name: c.name, x0, x1, y0: top, y1: top + hh });
        }
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            const xOverlap = a.x0 === null || b.x0 === null || a.x1 === null || b.x1 === null ? true : a.x0 < b.x1! && b.x0 < a.x1!;
            if (!xOverlap) continue;
            assert.isTrue(a.y1 <= b.y0 || b.y1 <= a.y0, `${tag} 兄弟節點重疊：${a.name} 與 ${b.name}`);
        }
        for (const c of kids) {
            const h = typeof c.height === 'number' ? c.height : null;
            const left = toPx(c.widget?.left, parentW);
            const right = toPx(c.widget?.right, parentW);
            const w = typeof c.width === 'number' ? c.width
                : (left !== null && right !== null && parentW !== null ? parentW - left - right : null);
            visit(c, h, w);
        }
    };
    visit(layout.root, DESIGN_H, DESIGN_W);
}

export function createAcademyMidtermProgressPortraitSuite(): TestSuite {
    const suite = new TestSuite('學府直式手機版（期中考評、進度回顧）');
    const MID_LAYOUT = 'layouts/academy-midterm-main.portrait.json';
    const MID_SCREEN = 'screens/academy-midterm-screen.json';
    const MID_SKIN = 'skins/academy-midterm-default.json';
    const PR_LAYOUT = 'layouts/academy-progress-review-main.portrait.json';
    const PR_SCREEN = 'screens/academy-progress-review-screen.json';
    const PR_SKIN = 'skins/academy-progress-review-default.json';

    suite.test('期中考評直式：版面 id 涵蓋 FlowView 各 key、樣式槽在皮膚內、screen 宣告 layoutPortrait', () => {
        checkLayoutCovers(MID_LAYOUT, MID_SCREEN, MID_SKIN, midtermStates(), '期中');
    });

    suite.test('期中考評直式：三種手機尺寸字級與按鈕高達標（三個方針鈕、確認鈕）', () => {
        checkPhoneSizes(MID_LAYOUT, MID_SKIN, /^interruptOption\d$|^interruptConfirm$/, '期中');
    });

    suite.test('期中考評直式：數值節點不出父層、兄弟節點不重疊', () => {
        checkGeometry(MID_LAYOUT, '期中');
    });

    suite.test('期中考評直式：指針軌道寬度為分數條兩倍，指針位於軌道內', () => {
        const layout = readJson<{ root: Node }>(MID_LAYOUT);
        const nodes = flatten(layout.root);
        const rail = nodes.find((n) => n.name === 'MidtermMarkerRail');
        const marker = nodes.find((n) => n.id === 'midtermMarker');
        assert.isTrue(!!rail && !!marker, '應有指針軌道與指針');
        assert.equals('-100%', String(rail!.widget?.right), '軌道右邊界延伸到兩倍寬');
        assert.equals(0, Number(marker!.widget?.left), '指針由軌道左緣起算');
    });

    suite.test('進度回顧直式：版面 id 涵蓋 FlowView 各 key、樣式槽在皮膚內、screen 宣告 layoutPortrait', () => {
        checkLayoutCovers(PR_LAYOUT, PR_SCREEN, PR_SKIN, progressStates(), '進度回顧');
    });

    suite.test('進度回顧直式：三種手機尺寸字級與確認鈕高達標', () => {
        checkPhoneSizes(PR_LAYOUT, PR_SKIN, /^academyProgressConfirm$/, '進度回顧');
    });

    suite.test('進度回顧直式：數值節點不出父層、兄弟節點不重疊；確認鈕在右下', () => {
        checkGeometry(PR_LAYOUT, '進度回顧');
        const layout = readJson<{ root: Node }>(PR_LAYOUT);
        const btn = flatten(layout.root).find((n) => n.id === 'academyProgressConfirm');
        assert.isTrue(!!btn, '應有確認鈕');
        assert.equals(36, Number(btn!.widget?.bottom), '確認鈕貼近底部');
        assert.equals(36, Number(btn!.widget?.right), '確認鈕貼近右側');
    });

    return suite;
}

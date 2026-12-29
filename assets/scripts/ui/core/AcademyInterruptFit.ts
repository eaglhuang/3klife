// @spec-source → 學府手機版（使用者裁定 2026-12-23）；打斷彈窗卡片高度貼內容，派工 2026-12-24
/**
 * AcademyInterruptFit — 直式打斷彈窗（academy-interrupt-main.portrait）依實際內容重排，卡片不留大片空白。
 * interruptCardFit 是純計算；applyInterruptCardFit 只在掛的是直式版面時改節點，橫式（橫、直 json 都有 AcademyInterruptStroke）不動。
 */
import { Node, UITransform, Widget } from 'cc';
import type { AcademyFlowViewState } from './AcademyFlowView';
import { uxLineCount } from '../coreux/UxDraw';

/** 以下皆為直式版面設計單位（1080×1920），與版面檔的字級、間距一致 */
const BODY_TOP = 222;
const BODY_W = 858;
const BODY_FONT = 72;
const BODY_LINE = 100;
const BODY_MIN = 200;
const HINT_H = 78;
const HINT_FONT = 61;
const OPTION_H = 199;
const OPTION_GAP = 28;
const OPTION_W = 802;
const OPTION_FONT = 61;
const OPTION_LINE = 78;
const OPTION_PAD = 33;
const CONFIRM_H = 177;
const BOTTOM = 61;
const STROKE_PAD = 34;
const STROKE_MAX = 1911;

/** 直式 Stroke 左右都對齊（拉伸）才是直式版面；橫式 Stroke 只有置中 */
export function isPortraitStrokeLayout(alignLeft: boolean, alignRight: boolean): boolean {
    return alignLeft && alignRight;
}

export interface InterruptCardFit {
    strokeHeight: number;
    /** 節點名 → 距父節點上緣與高度 */
    rows: Readonly<Record<string, { top: number; height: number }>>;
}

export function interruptCardFit(view: Readonly<AcademyFlowViewState>): InterruptCardFit {
    const body = view.texts?.interruptBody ?? '';
    const options = [0, 1, 2].filter((i) => view.actives?.[`interruptOption${i}`]);
    // 說明換行多時按鈕跟著長高，字不被裁掉
    const heights = options.map((i) => Math.max(OPTION_H, uxLineCount(view.texts?.[`interruptOptionLabel${i}`] ?? '', OPTION_FONT, OPTION_W) * OPTION_LINE + OPTION_PAD));
    // 提示一行放不下就兩行，第二行不被裁掉
    const hintH = Math.max(1, uxLineCount(view.texts?.interruptHint ?? '', HINT_FONT, BODY_W)) * HINT_H;
    const optionsH = options.length ? heights.reduce((sum, h) => sum + h + OPTION_GAP, 18) : 0;
    const fixed = BODY_TOP + 27 + hintH + 39 + optionsH + CONFIRM_H + BOTTOM + STROKE_PAD;
    const wanted = Math.max(BODY_MIN, uxLineCount(body, BODY_FONT, BODY_W) * BODY_LINE);
    const bodyH = Math.min(wanted, STROKE_MAX - fixed);
    const rows: Record<string, { top: number; height: number }> = { AcademyInterruptBodyLabel: { top: BODY_TOP, height: bodyH } };
    const hintTop = BODY_TOP + bodyH + 27;
    rows.AcademyInterruptHintLabel = { top: hintTop, height: hintH };
    let top = hintTop + hintH + 39;
    options.forEach((i, k) => {
        rows[`AcademyInterruptOption${i}`] = { top, height: heights[k] };
        rows[`AcademyInterruptOptionLabel${i}`] = { top: 17, height: heights[k] - OPTION_PAD };
        top += heights[k] + OPTION_GAP;
    });
    if (options.length) top += 18;
    rows.AcademyInterruptConfirm = { top, height: CONFIRM_H };
    return { strokeHeight: top + CONFIRM_H + BOTTOM + STROKE_PAD, rows };
}

function find(node: Node, name: string): Node | null {
    if (node.name === name) return node;
    for (const child of node.children) {
        const hit = find(child, name);
        if (hit) return hit;
    }
    return null;
}

/** 只有直式版面（Stroke 左右拉伸）才做直式重排；橫式版面（Stroke 置中、1624×1024）不動任何節點。
 * 橫式原設計高 1024 已放得進設計高 1080，不需縮放；用容器尺寸縮放會遇到首次掛載時容器還沒撐開而縮到看不見的風險，故不做。
 * 依掛上的版面本身判斷（不看全域方向旗標，首次掛載時方向可能還是預設值）。 */
export function applyInterruptCardFit(host: Node, view: Readonly<AcademyFlowViewState>): void {
    const stroke = find(host, 'AcademyInterruptStroke');
    if (!stroke) return;
    const widget = stroke.getComponent(Widget);
    if (!isPortraitStrokeLayout(!!widget?.isAlignLeft, !!widget?.isAlignRight)) return;
    const fit = interruptCardFit(view);
    const set = (node: Node, height: number, top?: number): void => {
        const ui = node.getComponent(UITransform)!;
        ui.setContentSize(ui.width, height);
        const widget = node.getComponent(Widget);
        if (!widget) return;
        if (top !== undefined) widget.top = top;
        widget.updateAlignment();
    };
    set(stroke, fit.strokeHeight);
    // 由外往內逐層重排：沒列在 rows 的子節點（紅帶等）只有上緣對齊，父框變高後也要重新對齊
    const walk = (node: Node): void => {
        const row = fit.rows[node.name];
        if (node.name === 'AcademyInterruptCard') set(node, fit.strokeHeight - STROKE_PAD);
        else if (row) set(node, row.height, row.top);
        else node.getComponent(Widget)?.updateAlignment();
        node.children.forEach(walk);
    };
    stroke.children.forEach(walk);
}

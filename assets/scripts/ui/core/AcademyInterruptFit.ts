// @spec-source → 學府手機版（使用者裁定 2026-12-23）；打斷彈窗卡片高度貼內容，派工 2026-12-24
/**
 * AcademyInterruptFit — 直式打斷彈窗（academy-interrupt-main.portrait）依實際內容重排，卡片不留大片空白。
 * interruptCardFit 是純計算；applyInterruptCardFit 只在掛的是直式版面時改節點。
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
const OPTION_H = 199;
const OPTION_STEP = 227;
const CONFIRM_H = 177;
const BOTTOM = 61;
const STROKE_PAD = 34;
const STROKE_MAX = 1911;

export interface InterruptCardFit {
    strokeHeight: number;
    /** 節點名 → 距父節點上緣與高度 */
    rows: Readonly<Record<string, { top: number; height: number }>>;
}

export function interruptCardFit(view: Readonly<AcademyFlowViewState>): InterruptCardFit {
    const body = view.texts?.interruptBody ?? '';
    const options = [0, 1, 2].filter((i) => view.actives?.[`interruptOption${i}`]);
    const optionsH = options.length ? options.length * OPTION_STEP + 18 : 0;
    const fixed = BODY_TOP + 27 + HINT_H + 39 + optionsH + CONFIRM_H + BOTTOM + STROKE_PAD;
    const wanted = Math.max(BODY_MIN, uxLineCount(body, BODY_FONT, BODY_W) * BODY_LINE);
    const bodyH = Math.min(wanted, STROKE_MAX - fixed);
    const rows: Record<string, { top: number; height: number }> = { AcademyInterruptBodyLabel: { top: BODY_TOP, height: bodyH } };
    const hintTop = BODY_TOP + bodyH + 27;
    rows.AcademyInterruptHintLabel = { top: hintTop, height: HINT_H };
    let top = hintTop + HINT_H + 39;
    for (const i of options) {
        rows[`AcademyInterruptOption${i}`] = { top, height: OPTION_H };
        top += OPTION_STEP;
    }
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

/** 直式版面（有 AcademyInterruptStroke）才重排；橫式版面沒有這個節點，原樣不動 */
export function applyInterruptCardFit(host: Node, view: Readonly<AcademyFlowViewState>): void {
    const stroke = find(host, 'AcademyInterruptStroke');
    if (!stroke) return;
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
    const card = find(stroke, 'AcademyInterruptCard');
    if (card) set(card, fit.strokeHeight - STROKE_PAD);
    for (const [name, row] of Object.entries(fit.rows)) {
        const node = find(stroke, name);
        if (node) set(node, row.height, row.top);
    }
}

/**
 * LifeSlotSkipView — 大街「跳過時段」按鈕與確認頁（cocos 層）。
 * - 按鈕：圖示（快轉 ▶▶，Graphics 畫）＋短字；位置由 LifeSlotSkip.placeSlotSkipButton 算好交進來。
 * - 確認頁：UxPage／UxFrame／UxButton 畫；上方「現在時段圖示 → 下一時段圖示」用 Graphics 畫（太陽／夕陽／月亮）。
 *   點面板外視為取消。確認頁開著時，場景只暫停時段計時（市集計時照走）。
 * - 中文後備字寫在這裡（tr 的第二個參數）；翻譯鍵見 i18n-requests/slot-skip-1223.json。
 */
import { Color, EventTouch, Graphics, Label, Node, UITransform } from 'cc';
import { encounterTimeOfDay } from '../../../core/life/StreetEncounterPlay';
import { UxPage } from '../../coreux/UxPage';
import { slotSkipConfirmScreen, type SlotSkipConfirmMarks, type SlotSkipConfirmView } from '../../coreux/SlotSkipConfirmLayout';
import type { UxFrame } from '../../coreux/UxDraw';
import { cssUnit, nextSlotNo, tapOutsideRect, uiPointToLayout } from '../LifeSlotSkip';
import type { Rect } from '../LifeLayoutMetrics';
import { makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

export const SLOT_SKIP_BTN_NODE = 'LifeSlotSkipBtn';
export const SLOT_SKIP_CONFIRM_NODE = 'LifeSlotSkipConfirm';

export type SlotSkipTr = (key: string, fallback: string, ...args: string[]) => string;

export interface SlotSkipViewHooks {
    tr: SlotSkipTr;
    /** 按下跳過鈕（由場景決定能不能開確認頁） */
    onPress: () => void;
}

const BTN_FILL = new Color(60, 44, 30, 235);
const BTN_EDGE = new Color(214, 170, 90, 255);
const BTN_TEXT = new Color(255, 240, 200, 255);

function fillRound(g: Graphics, x: number, y: number, w: number, h: number, r: number): void {
    g.roundRect(x, y, w, h, r);
    g.fill();
}

/** 快轉 ▶▶：以 (cx, cy) 為中心、邊長 s */
function drawFastForward(g: Graphics, cx: number, cy: number, s: number, color: Color): void {
    g.fillColor = color;
    for (const dx of [-s * 0.28, s * 0.28]) {
        g.moveTo(cx + dx - s * 0.26, cy + s * 0.4);
        g.lineTo(cx + dx + s * 0.26, cy);
        g.lineTo(cx + dx - s * 0.26, cy - s * 0.4);
        g.close();
        g.fill();
    }
}

/** 時段示意圖：白天＝太陽、傍晚＝夕陽、夜晚＝月亮；r 為圖示矩形（左下原點 y 向上，與 Graphics 本地座標相同） */
function drawSlotIcon(g: Graphics, slotNo: number, x: number, y: number, s: number): void {
    const kind = encounterTimeOfDay(slotNo - 1);
    const sky = kind === 'day' ? new Color(96, 160, 220, 255) : kind === 'dusk' ? new Color(190, 96, 70, 255) : new Color(24, 32, 70, 255);
    g.fillColor = sky;
    fillRound(g, x, y, s, s, s * 0.14);
    const cx = x + s / 2;
    const cy = y + s / 2;
    if (kind === 'day') {
        g.fillColor = new Color(255, 214, 80, 255);
        g.strokeColor = new Color(255, 214, 80, 255);
        g.lineWidth = Math.max(2, s * 0.05);
        g.circle(cx, cy, s * 0.2);
        g.fill();
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            g.moveTo(cx + Math.cos(a) * s * 0.28, cy + Math.sin(a) * s * 0.28);
            g.lineTo(cx + Math.cos(a) * s * 0.4, cy + Math.sin(a) * s * 0.4);
        }
        g.stroke();
    } else if (kind === 'dusk') {
        g.fillColor = new Color(255, 170, 60, 255);
        g.circle(cx, y + s * 0.38, s * 0.24);
        g.fill();
        g.fillColor = new Color(70, 40, 40, 255);
        g.rect(x, y, s, s * 0.38);
        g.fill();
    } else {
        g.fillColor = new Color(245, 240, 200, 255);
        g.circle(cx - s * 0.04, cy, s * 0.26);
        g.fill();
        g.fillColor = sky;
        g.circle(cx + s * 0.1, cy + s * 0.05, s * 0.23);
        g.fill();
        g.fillColor = new Color(255, 255, 220, 255);
        g.circle(x + s * 0.8, y + s * 0.78, s * 0.03);
        g.fill();
    }
}

export class LifeSlotSkipView {
    private readonly btn: Node;
    private readonly btnG: Graphics;
    private readonly btnLabel: Label;
    private page: UxPage | null = null;
    private marksG: Graphics | null = null;
    private last: { frame: UxFrame; marks: SlotSkipConfirmMarks } | null = null;
    private confirmView: SlotSkipConfirmView | null = null;
    private btnKey = '';

    public constructor(private readonly host: Node, private readonly hooks: SlotSkipViewHooks) {
        this.btn = newUiNode(SLOT_SKIP_BTN_NODE, host);
        this.btnG = this.btn.addComponent(Graphics);
        this.btnLabel = makeLabel(this.btn, 'Text', 14, BTN_TEXT, 'left');
        onTapButton(this.btn, () => this.hooks.onPress());
        this.btn.active = false;
    }

    public get confirmOpen(): boolean {
        return !!this.page && this.page.node.isValid && this.page.node.active;
    }

    /** rect＝左下原點的畫面座標；null＝收起 */
    public layoutButton(viewW: number, viewH: number, rect: Rect | null): void {
        if (!this.btn.isValid) return;
        const key = rect ? `${viewW}|${viewH}|${rect.x.toFixed(1)}|${rect.y.toFixed(1)}|${rect.w.toFixed(1)}|${rect.h.toFixed(1)}` : '';
        if (key === this.btnKey && this.btn.active === !!rect) return; // 位置沒變就不重畫
        this.btnKey = key;
        this.btn.active = !!rect;
        if (!rect) return;
        placeBox(this.btn, rect.x - viewW / 2, rect.y - viewH / 2, rect.w, rect.h);
        const u = cssUnit(viewW, viewH);
        const g = this.btnG;
        g.clear();
        g.fillColor = BTN_EDGE;
        fillRound(g, 0, 0, rect.w, rect.h, rect.h * 0.22);
        g.fillColor = BTN_FILL;
        fillRound(g, 2 * u, 2 * u, rect.w - 4 * u, rect.h - 4 * u, rect.h * 0.2);
        drawFastForward(g, rect.h * 0.52, rect.h / 2, rect.h * 0.46, BTN_TEXT);
        const size = Math.round(14 * u);
        this.btnLabel.fontSize = size;
        this.btnLabel.lineHeight = Math.round(size * 1.2);
        this.btnLabel.string = this.hooks.tr('life.slotskip.btn', '跳過');
        const lx = rect.h * 0.9;
        this.btnLabel.node.setPosition(lx, 0, 0);
        this.btnLabel.node.getComponent(UITransform)!.setContentSize(Math.max(1, rect.w - lx - 4 * u), rect.h);
    }

    /** 開確認頁：fromSlot 為目前時段（1～7）；onGo 確認跳過、onStay 取消（點面板外也算） */
    public openConfirm(fromSlot: number, slotName: (slotNo: number) => string, onGo: () => void, onStay: () => void): void {
        if (this.confirmOpen) return;
        const toSlot = nextSlotNo(fromSlot);
        const tr = this.hooks.tr;
        this.confirmView = {
            title: tr('life.slotskip.title', '跳到下一個時段？'),
            fromName: slotName(fromSlot),
            toName: slotName(toSlot),
            note: tr('life.slotskip.note', '跳過不會多拿任何東西，市集與獎勵仍照原本的時間走。'),
            stayLabel: tr('life.slotskip.stay', '留在這裡'),
            goLabel: tr('life.slotskip.go', '跳過'),
            fromSlot,
            toSlot,
        };
        const page = new UxPage(this.host, SLOT_SKIP_CONFIRM_NODE, ({ width, height, insets }) => {
            const r = slotSkipConfirmScreen(width, height, this.confirmView!, insets);
            this.last = { frame: r.frame, marks: r.marks };
            return { frame: r.frame, items: r.items };
        }, (action) => {
            if (action === 'go') onGo();
            else onStay();
        });
        this.page = page;
        const g = newUiNode('Marks', page.node).addComponent(Graphics);
        this.marksG = g;
        page.node.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            const l = this.last;
            if (!l) return;
            const ui = page.node.getComponent(UITransform)!;
            const p = e.getUILocation();
            const pt = uiPointToLayout(p.x, p.y, ui.width, ui.height, l.frame.scale);
            if (tapOutsideRect(pt, l.marks.panel)) onStay();
        });
        page.show();
        page.render();
        this.paintMarks();
        page.node.setSiblingIndex(this.host.children.length - 1);
    }

    /** 轉向或換尺寸時由場景呼叫 */
    public relayout(): void {
        if (!this.confirmOpen || !this.page) return;
        this.page.render();
        this.paintMarks();
    }

    private paintMarks(): void {
        const g = this.marksG;
        const l = this.last;
        const v = this.confirmView;
        if (!g || !g.node?.isValid || !l || !v || !this.page) return;
        const host = g.node;
        host.setScale(l.frame.scale, l.frame.scale, 1);
        const { w, h } = l.frame;
        g.clear();
        // 版面座標（左上原點、y 向下）換成本地座標（置中、y 向上）
        const conv = (r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } => ({ x: r.x - w / 2, y: h / 2 - r.y - r.h, w: r.w, h: r.h });
        host.setPosition(0, 0, 0);
        const from = conv(l.marks.from);
        const to = conv(l.marks.to);
        const arrow = conv(l.marks.arrow);
        drawSlotIcon(g, v.fromSlot, from.x, from.y, from.w);
        drawSlotIcon(g, v.toSlot, to.x, to.y, to.w);
        drawFastForward(g, arrow.x + arrow.w / 2, arrow.y + arrow.h / 2, Math.min(arrow.w, arrow.h * 1.6), new Color(255, 214, 120, 255));
    }

    public closeConfirm(): void {
        const page = this.page;
        this.page = null;
        this.marksG = null;
        this.last = null;
        if (!page) return;
        try { page.hide(); } catch (e) { console.error('[LifeSlotSkipView.closeConfirm] hide 失敗', e); }
        if (page.node.isValid) page.node.destroy();
    }

    public destroy(): void {
        this.closeConfirm();
        if (this.btn.isValid) this.btn.destroy();
    }
}

// @spec-source → 生活經濟循環（食物換糧）；PROG-2-11945
/**
 * LifeGranaryPanel — 糧倉面板（Cocos 畫面端）：把庫房的食物成品換成府庫糧草
 *
 * 清單與兌換都走共通 API（grain.exchange.query／grain.exchange）；列的可換件數在 LifeGranaryModel。
 * 版面以父節點寬高比例定位；文字全走 i18n（life.granary.*）。節點一次建好，列重用。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import type { GrainExchangeQueryResult, GrainExchangeResult } from '../../../shared/api/ApiCommands';
import { buildGranaryRows, granaryItemNameKey } from '../LifeGranaryModel';
import type { GranaryRowView } from '../LifeGranaryModel';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const MAX_ROWS = 6;
const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(70, 74, 84, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

interface Slot { root: Node; name: Label; info: Label; one: Node; all: Node; oneLb: Label; allLb: Label }

const { ccclass } = _decorator;

@ccclass('LifeGranaryPanel')
export class LifeGranaryPanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private rows: GranaryRowView[] = [];
    private slots: Slot[] = [];
    private titleLb!: Label;
    private foodLb!: Label;
    private emptyLb!: Label;
    private msgLb!: Label;
    private busy = false;

    public open(opts: { t: Translate; onClose: () => void }): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.build();
        void this.refresh();
    }

    private build(): void {
        const ui = this.node.getComponent(UITransform);
        const W = ui?.width ?? 1280;
        const H = ui?.height ?? 720;
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const cw = Math.min(W * 0.8, 760);
        const ch = Math.min(H * 0.85, 520);
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, (W - cw) / 2, (H - ch) / 2, cw, ch);
        this.titleLb = makeLabel(card, 'Title', 22, C_TEXT, 'left');
        placeBox(this.titleLb.node, cw * 0.03, ch * 0.9, cw * 0.4, ch * 0.08);
        this.foodLb = makeLabel(card, 'Food', 18, C_GOLD, 'right');
        placeBox(this.foodLb.node, cw * 0.45, ch * 0.9, cw * 0.52, ch * 0.08);
        this.emptyLb = makeLabel(card, 'Empty', 18, C_SUB, 'center');
        this.emptyLb.enableWrapText = true;
        placeBox(this.emptyLb.node, cw * 0.05, ch * 0.4, cw * 0.9, ch * 0.2);
        const rowH = ch * 0.1;
        for (let i = 0; i < MAX_ROWS; i++) {
            const y = ch * 0.86 - (i + 1) * (rowH + 6);
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, y, cw * 0.96, rowH);
            const name = makeLabel(root, 'Name', 18, C_TEXT, 'left');
            placeBox(name.node, cw * 0.01, 0, cw * 0.28, rowH);
            const info = makeLabel(root, 'Info', 16, C_SUB, 'left');
            placeBox(info.node, cw * 0.3, 0, cw * 0.36, rowH);
            const btn = (nm: string, x: number, w: number, onTap: () => void): { box: Node; lb: Label } => {
                const box = makeBox(root, nm, C_BTN);
                placeBox(box, x, rowH * 0.1, w, rowH * 0.8);
                const lb = makeLabel(box, 'Text', 16, C_TEXT);
                fitLabel(lb, w, rowH * 0.8);
                box.on(Node.EventType.TOUCH_END, onTap);
                return { box, lb };
            };
            const idx = i;
            const one = btn('One', cw * 0.68, cw * 0.13, () => void this.exchange(idx, 1));
            const all = btn('All', cw * 0.82, cw * 0.13, () => void this.exchange(idx, this.rows[idx]?.maxCount ?? 0));
            this.slots.push({ root, name, info, one: one.box, all: all.box, oneLb: one.lb, allLb: all.lb });
        }
        this.msgLb = makeLabel(card, 'Message', 16, C_GOLD, 'left');
        placeBox(this.msgLb.node, cw * 0.03, ch * 0.02, cw * 0.6, ch * 0.08);
        const close = makeBox(card, 'Close', C_CLOSE);
        placeBox(close, cw * 0.78, ch * 0.02, cw * 0.19, ch * 0.08);
        const cl = makeLabel(close, 'Text', 18, C_TEXT);
        fitLabel(cl, cw * 0.19, ch * 0.08);
        cl.string = this.t('life.granary.close');
        close.on(Node.EventType.TOUCH_END, () => { if (this.node.isValid) this.node.destroy(); this.onClose(); });
        this.titleLb.string = this.t('life.granary.title');
        fitLabel(this.titleLb, cw * 0.4, ch * 0.08);
        newUiNode('Spacer', card);
    }

    private async refresh(): Promise<void> {
        const res = await services().api.query<GrainExchangeQueryResult>('grain.exchange.query', {});
        if (isApiFail(res)) {
            this.rows = [];
            this.foodLb.string = '';
            this.emptyLb.string = this.t('life.granary.unavailable');
            this.render();
            return;
        }
        const { lines, food, cap } = res.result;
        this.rows = buildGranaryRows(lines, food, cap).slice(0, MAX_ROWS);
        this.foodLb.string = this.t('life.granary.food', String(food), String(cap));
        this.emptyLb.string = this.t('life.granary.empty');
        this.render();
    }

    private render(): void {
        this.emptyLb.node.active = this.rows.length === 0;
        this.slots.forEach((slot, i) => {
            const r = this.rows[i];
            slot.root.active = r !== undefined;
            if (!r) return;
            slot.name.string = this.t(granaryItemNameKey(r.itemId));
            slot.info.string = this.t('life.granary.row', String(r.count), String(r.rate));
            slot.oneLb.string = this.t('life.granary.one');
            slot.allLb.string = this.t('life.granary.all');
            setBoxColor(slot.one, r.maxCount >= 1 ? C_BTN : C_BTN_OFF);
            setBoxColor(slot.all, r.maxCount >= 1 ? C_BTN : C_BTN_OFF);
        });
    }

    private async exchange(index: number, count: number): Promise<void> {
        const r = this.rows[index];
        if (!r || count <= 0 || this.busy) return;
        this.busy = true;
        try {
            const res = await services().api.cmd<GrainExchangeResult>('grain.exchange', { goodId: r.goodId, count });
            this.msgLb.string = isApiFail(res) ? this.t('life.granary.failed') : this.t('life.granary.done', String(res.result.exchanged), String(res.result.grainGained));
            await this.refresh();
        } finally {
            this.busy = false;
        }
    }
}

/**
 * LifeGiftPanel — 生活圈送禮面板（Cocos 畫面端）。
 *
 * 流程在 ui/life/LifeGiftModel.ts（giveGift）：item.list 列出庫房可送物品 → 點一件 →
 * item.consume 扣 1 件 → GameSession.giftFemale 加好感（隨存檔）→ GiftReactionService 取反應句顯示。
 * 這裡只管節點、讀庫房與顯示結果。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import type { ItemConsumeResult, ItemListResult } from '../../../shared/api/ApiCommands';
import { DEFAULT_CONTAINER_ID, HOUSEHOLD_HOLDER } from '../../../shared/item/ItemConfig';
import type { GiftTag } from '../../../core/dialogue/GiftReactionService';
import { buildGiftRows, giftResultText, giveGift, type GiftPorts, type GiftRow } from '../LifeGiftModel';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const MAX_ROWS = 6;
const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

interface RowSlot { box: Node; name: Label; qty: Label }

export interface GiftPanelOpts {
    readonly generalId: string;
    readonly generalName: string;
    readonly onClose?: () => void;
}

const { ccclass } = _decorator;

@ccclass('LifeGiftPanel')
export class LifeGiftPanel extends Component {
    public static readonly NODE_NAME = 'LifeGiftPanel';
    private t: Translate = (k) => k;
    private opts!: GiftPanelOpts;
    private close: () => void = () => undefined;
    private rows: RowSlot[] = [];
    private data: GiftRow[] = [];
    private emptyLb!: Label;
    private msgLb!: Label;
    private busy = false;

    public static open(parent: Node, t: Translate, opts: GiftPanelOpts): LifeGiftPanel | null {
        if (parent.getChildByName(LifeGiftPanel.NODE_NAME)) return null;
        const root = newUiNode(LifeGiftPanel.NODE_NAME, parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeGiftPanel);
        panel.t = t;
        panel.opts = opts;
        panel.close = () => { if (root.isValid) root.destroy(); opts.onClose?.(); };
        panel.build(w, h);
        void panel.refresh();
        return panel;
    }

    private build(w: number, h: number): void {
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, w, h);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const pw = Math.min(w * 0.6, 640);
        const px = (w - pw) / 2;
        const panel = makeBox(this.node, 'Panel', C_PANEL);
        placeBox(panel, px, h * 0.04, pw, h * 0.92);

        const label = (name: string, y: number, hh: number, size: number, color: Color, align: 'center' | 'left' | 'right' = 'center'): Label => {
            const box = newUiNode(name, this.node);
            placeBox(box, px + pw * 0.04, y, pw * 0.92, hh);
            const lb = makeLabel(box, 'Text', size, color, align);
            fitLabel(lb, pw * 0.92, hh, 8);
            return lb;
        };
        label('Title', h * 0.86, h * 0.07, 34, C_TEXT).string = this.t('life.gift.title', this.opts.generalName);
        const rowH = h * 0.07;
        for (let i = 0; i < MAX_ROWS; i++) {
            const y = h * 0.78 - i * rowH * 1.1;
            const box = makeBox(this.node, `Row${i}`, C_ROW);
            placeBox(box, px + pw * 0.04, y, pw * 0.92, rowH);
            const nb = newUiNode('NameBox', box);
            placeBox(nb, 0, 0, pw * 0.62, rowH);
            const name = makeLabel(nb, 'Text', 26, C_TEXT, 'left');
            fitLabel(name, pw * 0.62, rowH, 10);
            const qb = newUiNode('QtyBox', box);
            placeBox(qb, pw * 0.62, 0, pw * 0.3, rowH);
            const qty = makeLabel(qb, 'Text', 22, C_GOLD, 'right');
            fitLabel(qty, pw * 0.3, rowH, 10);
            box.on(Node.EventType.TOUCH_END, () => { void this.onPick(i); });
            this.rows.push({ box, name, qty });
        }
        this.emptyLb = label('Empty', h * 0.5, h * 0.08, 26, C_SUB);
        this.emptyLb.string = this.t('life.gift.empty');
        this.msgLb = label('Msg', h * 0.18, h * 0.12, 24, C_GOLD);

        const cb = makeBox(this.node, 'Close', C_CLOSE);
        placeBox(cb, px + pw * 0.3, h * 0.07, pw * 0.4, h * 0.08);
        const cl = makeLabel(cb, 'Text', 26, C_TEXT);
        cl.string = this.t('life.gift.close');
        fitLabel(cl, pw * 0.4, h * 0.08, 6);
        cb.on(Node.EventType.TOUCH_END, () => this.close());
    }

    /** 重讀庫房（每次開啟與送出後） */
    private async refresh(): Promise<void> {
        const res = await services().api.cmd<ItemListResult>('item.list', { holder: HOUSEHOLD_HOLDER, container: DEFAULT_CONTAINER_ID });
        this.data = isApiFail(res) ? [] : buildGiftRows(res.result.rows);
        if (!this.node.isValid) return;
        this.emptyLb.node.active = this.data.length === 0;
        this.rows.forEach((slot, i) => {
            const row = this.data[i];
            slot.box.active = !!row;
            if (!row) return;
            slot.name.string = this.t(row.nameKey);
            slot.qty.string = `x${row.quantity}`;
        });
    }

    private ports(): GiftPorts {
        const svc = services();
        return {
            consume: async (itemId) => !isApiFail(await svc.api.cmd<ItemConsumeResult>('item.consume', {
                holder: HOUSEHOLD_HOLDER, container: DEFAULT_CONTAINER_ID, itemId, qty: 1, sink: 'GIFT',
            })),
            addAffection: (gid, delta) => svc.session.giftFemale(gid, delta),
            reaction: async (gid, tag, level) => {
                const source = svc.dialogue.giftReactionSource(() => svc.i18n.currentLocale);
                await source.ensureTag(tag as GiftTag);
                return source.pick(gid, tag as GiftTag, level)?.text ?? null;
            },
        };
    }

    private async onPick(index: number): Promise<void> {
        const row = this.data[index];
        if (!row || this.busy) return;
        this.busy = true;
        try {
            const result = await giveGift(this.ports(), this.opts.generalId, row.itemId);
            if (result.ok) await services().session.save();
            if (this.node.isValid) this.msgLb.string = giftResultText(result, this.t);
            await this.refresh();
        } finally {
            this.busy = false;
        }
    }
}

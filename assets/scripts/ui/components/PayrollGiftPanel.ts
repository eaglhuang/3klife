/**
 * PayrollGiftPanel — 欠薪說明面板＋送禮安撫入口（PROG-2-10998）。
 *
 * - 由 SalaryArrearsBadge 點擊開啟：頂部顯示欠薪白話說明（ui.payroll.badge.help），下方是送禮入口。
 * - 操作：先點庫房裡一件生活成品（選取），再點欠薪武將送出；送出後顯示忠誠變化並重畫。
 * - 規則與扣貨全在 GameSession.giftPayrollRelief（PayrollGiftRule 純邏輯）；這裡只顯示與轉發點擊。
 * - 文字全走 i18n；玩家可見文字不出現「AI」「系統」。
 * - 畫面尚未在 Cocos 編輯器實機驗收（見 PR 未驗項）。
 */
import { _decorator, Color, Component, Graphics, Label, Layers, Node, UITransform, Widget } from 'cc';
import { DEFAULT_LIFE_GOODS, productItemIdOf, type LifeGood } from '../../core/economy/LifeProductStock';
import { services } from '../../core/managers/ServiceLoader';
import { tapGuard } from '../../core/systems/TapGuardCore';

const { ccclass } = _decorator;

const NODE_NAME = 'PayrollGiftPanel';
const DESIGN_W = 1280;
const DESIGN_H = 720;
const BOX_W = 560;
const BOX_H = 520;
const ROW_H = 40;
const ROW_W = BOX_W - 48;
const MASK_COLOR = new Color(0, 0, 0, 160);
const BOX_COLOR = new Color(40, 32, 24, 245);
const SELECT_COLOR = new Color(232, 196, 96, 255);
const TEXT_COLOR = new Color(245, 238, 222, 255);
const DIM_COLOR = new Color(180, 170, 150, 255);

function setLayerRecursive(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) setLayerRecursive(child, layer);
}

function goodNameOf(good: LifeGood, locale: string): string {
    const names = (good as { name?: Record<string, string> }).name ?? {};
    return names[locale] ?? names['zh-TW'] ?? good.id;
}

@ccclass('PayrollGiftPanel')
export class PayrollGiftPanel extends Component {
    private body: Node | null = null;
    private helpText = '';
    private selectedGoodId: string | null = null;

    /** 在 host 上開啟面板（同名只開一個，重開會取代舊的）。 */
    public static open(host: Node, helpText: string): PayrollGiftPanel {
        host.getChildByName(NODE_NAME)?.destroy();
        const node = new Node(NODE_NAME);
        host.addChild(node);
        const size = host.getComponent(UITransform)?.contentSize;
        node.addComponent(UITransform).setContentSize(size?.width ?? DESIGN_W, size?.height ?? DESIGN_H);
        const widget = node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.isAlignBottom = true;
        widget.isAlignLeft = true;
        widget.isAlignRight = true;
        widget.top = 0;
        widget.bottom = 0;
        widget.left = 0;
        widget.right = 0;
        const comp = node.addComponent(PayrollGiftPanel);
        comp.helpText = helpText;
        comp.build();
        comp.render();
        setLayerRecursive(node, Layers.Enum.UI_2D);
        return comp;
    }

    private build(): void {
        const mask = new Node('Mask');
        this.node.addChild(mask);
        mask.addComponent(UITransform).setContentSize(DESIGN_W, DESIGN_H);
        const g = mask.addComponent(Graphics);
        g.fillColor = MASK_COLOR;
        g.rect(-DESIGN_W / 2, -DESIGN_H / 2, DESIGN_W, DESIGN_H);
        g.fill();
        // 點遮罩外側關閉
        mask.on(Node.EventType.TOUCH_END, () => this.close(), this);

        this.body = new Node('Body');
        this.node.addChild(this.body);
        this.body.addComponent(UITransform).setContentSize(BOX_W, BOX_H);
        const box = this.body.addComponent(Graphics);
        box.fillColor = BOX_COLOR;
        box.roundRect(-BOX_W / 2, -BOX_H / 2, BOX_W, BOX_H, 16);
        box.fill();
    }

    private close(): void {
        this.node.destroy();
    }

    private addText(parent: Node, y: number, text: string, color: Color, size = 20, onTap?: () => void, width = ROW_W): void {
        const row = new Node('Row');
        parent.addChild(row);
        row.setPosition(0, y, 0);
        row.addComponent(UITransform).setContentSize(width, ROW_H);
        const label = row.addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = size + 6;
        label.color = color;
        label.overflow = Label.Overflow.SHRINK;
        if (onTap) row.on(Node.EventType.TOUCH_END, onTap, this);
    }

    /** 依目前存檔重畫：欠薪武將、庫房成品、選取狀態。 */
    public render(): void {
        if (!this.body) return;
        this.body.destroyAllChildren();
        const s = services();
        const t = (key: string, ...args: string[]): string => s.i18n.t(key, ...args);
        const locale = s.i18n.currentLocale;
        const top = BOX_H / 2 - 28;

        this.addText(this.body, top, t('ui.payroll.gift.title'), TEXT_COLOR, 26);
        this.addText(this.body, top - 44, this.helpText, DIM_COLOR, 16);

        // 庫房可送成品（數量大於 0）
        const goods = Array.from(DEFAULT_LIFE_GOODS.values())
            .map((good) => ({ good, count: s.session.itemCount(productItemIdOf(good.id)) }))
            .filter((x) => x.count > 0);
        let y = top - 96;
        if (goods.length === 0) {
            this.addText(this.body, y, t('ui.payroll.gift.noGoods'), DIM_COLOR, 18);
            y -= ROW_H;
        } else {
            for (const { good, count } of goods) {
                const picked = good.id === this.selectedGoodId;
                this.addText(
                    this.body,
                    y,
                    `${picked ? '● ' : '○ '}${goodNameOf(good, locale)} x${count}`,
                    picked ? SELECT_COLOR : TEXT_COLOR,
                    18,
                    () => this.selectGood(good.id),
                );
                y -= ROW_H - 6;
            }
        }
        y -= 8;
        if (this.selectedGoodId) {
            const picked = DEFAULT_LIFE_GOODS.get(this.selectedGoodId);
            this.addText(this.body, y, t('ui.payroll.gift.selected', picked ? goodNameOf(picked, locale) : this.selectedGoodId), SELECT_COLOR, 18);
        } else {
            this.addText(this.body, y, t('ui.payroll.gift.pickFirst'), DIM_COLOR, 18);
        }
        y -= ROW_H;

        // 欠薪武將（點選即送出所選成品）
        const owed = s.session.payrollPayees.filter((p) => p.arrears > 0);
        if (owed.length === 0) {
            this.addText(this.body, y, t('ui.payroll.gift.noOwed'), DIM_COLOR, 18);
        }
        for (const person of owed) {
            if (y < -BOX_H / 2 + 80) break;
            this.addText(
                this.body,
                y,
                t('ui.payroll.gift.row', person.name, String(Math.round(person.loyalty)), String(person.arrears)),
                TEXT_COLOR,
                18,
                () => void tapGuard.runExclusive(() => this.giftTo(person.id, person.name, Math.round(person.loyalty))),
            );
            y -= ROW_H - 6;
        }

        this.addText(this.body, -BOX_H / 2 + 36, t('ui.payroll.gift.close'), SELECT_COLOR, 20, () => this.close(), 160);
    }

    private selectGood(goodId: string): void {
        this.selectedGoodId = this.selectedGoodId === goodId ? null : goodId;
        this.render();
    }

    private async giftTo(generalId: string, name: string, loyaltyBefore: number): Promise<void> {
        const s = services();
        const t = (key: string, ...args: string[]): string => s.i18n.t(key, ...args);
        if (!this.selectedGoodId) {
            s.event.emit('SHOW_TOAST', { message: t('ui.payroll.gift.pickFirst'), duration: 3 });
            return;
        }
        const result = await s.session.giftPayrollRelief(generalId, this.selectedGoodId);
        if (result.ok === false) {
            if (result.reason === 'busy') return;
            const key = result.reason === 'already-gifted' ? 'ui.payroll.gift.already'
                : result.reason === 'no-stock' ? 'ui.payroll.gift.nostock'
                    : 'ui.payroll.gift.fail';
            s.event.emit('SHOW_TOAST', { message: t(key, name), duration: 3 });
        } else {
            const after = s.session.payrollPayees.find((p) => p.id === generalId);
            const loyaltyAfter = after ? Math.round(after.loyalty) : loyaltyBefore + result.loyaltyDelta;
            const good = DEFAULT_LIFE_GOODS.get(result.goodId);
            s.event.emit('SHOW_TOAST', {
                message: t('ui.payroll.gift.done', name, good ? goodNameOf(good, s.i18n.currentLocale) : result.goodId, String(loyaltyBefore), String(loyaltyAfter)),
                duration: 4,
            });
        }
        this.render();
    }
}

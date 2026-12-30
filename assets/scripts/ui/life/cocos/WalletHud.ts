// @spec-source → 雜貨鋪買賣（PROG-2-11275）；錢包列表純邏輯見 core/economy/GroceryShopModel.walletLines
/**
 * WalletHud — 生活圈右上角錢包 HUD（銀兩必列，黃金只有大於 0 才列）
 *
 * 只負責畫面：呼叫端每次要更新時給一份 { currency, amount } 列表（walletLines 算好），
 * 這裡重用同一組 Label 節點，不新建。文字走 i18n key。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import type { Translate } from './LifePanelView';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export interface WalletHudLine { readonly currency: 'silver' | 'gold'; readonly amount: number }

const C_BG = new Color(20, 24, 34, 220);
const C_TEXT = new Color(245, 240, 225, 255);
const C_GOLD = new Color(255, 214, 120, 255);
const ROW_H = 36;
const ROW_W = 240;
const PAD = 12;

const { ccclass } = _decorator;

@ccclass('WalletHud')
export class WalletHud extends Component {
    private t: Translate = (k) => k;
    private bg!: Node;
    private labels: Label[] = [];

    /** 掛在 parent 右上角；parent 有 UITransform 時依其寬高定位 */
    public static attach(parent: Node, t: Translate, lines: WalletHudLine[]): WalletHud {
        const node = newUiNode('WalletHud', parent);
        const hud = node.addComponent(WalletHud);
        hud.t = t;
        hud.bg = makeBox(node, 'Bg', C_BG);
        hud.setLines(lines);
        return hud;
    }

    /** 重畫錢包數字（重用節點；列數變多時才補） */
    public setLines(lines: WalletHudLine[]): void {
        while (this.labels.length < lines.length) {
            const lb = makeLabel(this.bg, `Line_${this.labels.length}`, 26, C_TEXT, 'right');
            this.labels.push(lb);
        }
        const pt = this.node.parent?.getComponent(UITransform);
        const W = pt ? pt.width : 1280;
        const H = pt ? pt.height : 720;
        const h = lines.length * ROW_H + PAD * 2;
        const x = W / 2 - ROW_W / 2 - PAD;
        const y = H / 2 - h / 2 - PAD;
        placeBox(this.node, x, y, ROW_W, h);
        placeBox(this.bg, 0, 0, ROW_W, h);
        lines.forEach((ln, i) => {
            const lb = this.labels[i];
            lb.node.active = true;
            lb.color = ln.currency === 'gold' ? C_GOLD : C_TEXT;
            lb.string = `${this.t(`life.wallet.${ln.currency}`)}　${ln.amount}`;
            placeBox(lb.node, 0, (lines.length / 2 - i - 0.5) * ROW_H, ROW_W - PAD * 2, ROW_H);
        });
        for (let i = lines.length; i < this.labels.length; i++) this.labels[i].node.active = false;
    }
}

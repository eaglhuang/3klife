// @spec-source → 出城逛逛 UX 第 1 批「大街」（life-ux／橫式-1）；PROG-2-12388
/**
 * LifeStreetTopBar — 生活圈玩家畫面最上面那一條
 *
 * 左：地名與年季時段；右：全畫面唯一一份金錢，最右上是共用返回鈕。
 * 尺寸全用畫面比例（直式高度以寬度換算，見 LifePortraitLayout）；文字由呼叫端給，這裡不碰資料與 i18n。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { backButtonCenter, BACK_BUTTON_CSS, BACK_BUTTON_EDGE_CSS, mountBackButton, type UiBackButtonHandle } from '../../kit/UiBackButton';
import { uiHostInsets, uiHostSize, uiPx } from '../../kit/UiKitNodes';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { streetTopBarH, topBarTextColumns } from '../LifePortraitLayout';
import { backButtonBox } from '../LifeVenueCardLayout';
import type { Rect } from '../LifeFindButtonLayout';
import { currentScreenCssScale } from '../../core/ReadableText';

export interface StreetTopBarView {
    back: string;
    title: string;
    subtitle: string;
    money: string;
}

export class LifeStreetTopBar {
    private readonly root: Node;
    /** 返回鈕單獨一層（與頂列同尺寸），可以提到最上面，蓋過開著的頁面與信封 */
    private readonly backHost: Node;
    private readonly bg: Node;
    private readonly edge: Node;
    private backBtn: UiBackButtonHandle | null = null;
    private readonly title: Label;
    private readonly subtitle: Label;
    private readonly money: Label;

    public constructor(parent: Node, private readonly onBack: () => void) {
        this.root = newUiNode('LifeStreetTopBar', parent);
        this.backHost = newUiNode('LifeStreetTopBarBack', parent);
        this.bg = makeBox(this.root, 'Bg', new Color(248, 250, 248, 245));
        // 整條吃掉點擊，下面的招牌不會被隔著點到
        this.bg.on(Node.EventType.TOUCH_END, () => undefined);
        this.edge = makeBox(this.root, 'Edge', new Color(190, 154, 90, 255));
        this.title = makeLabel(this.root, 'Title', 44, new Color(23, 68, 90, 255), 'left');
        this.subtitle = makeLabel(this.root, 'Subtitle', 26, new Color(84, 110, 124, 255), 'left');
        this.money = makeLabel(this.root, 'Money', 34, new Color(122, 86, 24, 255), 'right');
    }

    public layout(w: number, h: number): void {
        const bh = streetTopBarH(w, h);
        const top = h / 2;
        const left = -w / 2;
        placeBox(this.bg, left, top - bh, w, bh);
        placeBox(this.edge, left, top - bh - 2, w, 2);
        // 共用返回鈕固定右上角；尺寸變了重掛
        (this.root.getComponent(UITransform) ?? this.root.addComponent(UITransform)).setContentSize(w, h);
        (this.backHost.getComponent(UITransform) ?? this.backHost.addComponent(UITransform)).setContentSize(w, h);
        this.backBtn?.destroy();
        this.backBtn = mountBackButton(this.backHost, this.onBack);
        const size = uiHostSize(this.backHost);
        const backLeft = backButtonCenter(size, uiHostInsets(this.backHost)).x - uiPx(BACK_BUTTON_CSS) / 2;
        // 金錢左移到返回鈕左邊，地名靠左
        const col = topBarTextColumns(w, h, w * 0.015);
        const moneyRight = backLeft - uiPx(BACK_BUTTON_EDGE_CSS);
        const tx = left + w * 0.02;
        const textW = Math.max(1, moneyRight - col.moneyW - tx);
        this.fit(this.title, tx, top - bh * 0.62, textW, bh * 0.56, bh * 0.42);
        this.fit(this.subtitle, tx, top - bh * 0.93, textW, bh * 0.3, Math.max(bh * 0.25, Math.min(w, h) * 0.031));
        this.fit(this.money, moneyRight - col.moneyW, top - bh, col.moneyW, bh, bh * 0.33);
    }

    /** 全螢幕面板（城市地圖）開著時整列藏起來 */
    public setVisible(on: boolean): void {
        this.root.active = on;
        this.backHost.active = on;
    }

    /** 返回鈕的矩形（畫布座標，中心為原點）；信封、頁面避讓用 */
    public backRect(): Rect {
        return backButtonBox(uiHostSize(this.backHost), uiHostInsets(this.backHost), currentScreenCssScale());
    }

    /** 每幀呼叫：返回鈕永遠在同層最上面（開著的頁面、信箱都在它下面） */
    public raiseBack(): void {
        const p = this.backHost.parent;
        if (!p || !this.backHost.isValid) return;
        const last = p.children.length - 1;
        if (this.backHost.getSiblingIndex() !== last) this.backHost.setSiblingIndex(last);
    }

    public refresh(view: StreetTopBarView): void {
        this.title.string = view.title;
        this.subtitle.string = view.subtitle;
        this.money.string = view.money;
    }

    private fit(lb: Label, x: number, y: number, w: number, h: number, size: number): void {
        lb.fontSize = Math.round(size);
        lb.lineHeight = Math.round(size * 1.2);
        placeBox(lb.node, x, y, w, h);
    }
}

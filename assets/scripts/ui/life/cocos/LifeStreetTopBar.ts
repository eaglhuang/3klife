// @spec-source → 出城逛逛 UX 第 1 批「大街」（life-ux／橫式-1）；PROG-2-12388
/**
 * LifeStreetTopBar — 生活圈玩家畫面最上面那一條
 *
 * 左：回上一頁（寫出要回哪裡）；中：地名與年季時段；右：全畫面唯一一份金錢。
 * 尺寸全用畫面比例（直式高度以寬度換算，見 LifePortraitLayout）；文字由呼叫端給，這裡不碰資料與 i18n。
 */
import { Color, Label, Node } from 'cc';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { streetTopBarH, topBarTextColumns } from '../LifePortraitLayout';
import { fitStreetBackButton } from '../LifeStreetTopBarFit';

export interface StreetTopBarView {
    back: string;
    title: string;
    subtitle: string;
    money: string;
}

export class LifeStreetTopBar {
    private readonly root: Node;
    private readonly bg: Node;
    private readonly edge: Node;
    private readonly backBorder: Node;
    private readonly backBtn: Node;
    private readonly back: Label;
    private readonly title: Label;
    private readonly subtitle: Label;
    private readonly money: Label;
    private backText = '';
    private lastW = 0;
    private lastH = 0;

    public constructor(parent: Node, onBack: () => void) {
        this.root = newUiNode('LifeStreetTopBar', parent);
        this.bg = makeBox(this.root, 'Bg', new Color(48, 34, 24, 245));
        // 整條吃掉點擊，下面的招牌不會被隔著點到
        this.bg.on(Node.EventType.TOUCH_END, () => undefined);
        this.edge = makeBox(this.root, 'Edge', new Color(150, 115, 60, 255));
        this.backBorder = makeBox(this.root, 'BackBorder', new Color(170, 132, 72, 255));
        this.backBtn = makeBox(this.root, 'StreetBackToLobby', new Color(78, 54, 38, 255));
        this.backBtn.on(Node.EventType.TOUCH_END, onBack);
        this.back = makeLabel(this.backBtn, 'Text', 34, new Color(255, 240, 210, 255));
        this.title = makeLabel(this.root, 'Title', 44, new Color(255, 244, 214, 255), 'left');
        this.subtitle = makeLabel(this.root, 'Subtitle', 26, new Color(225, 205, 170, 255), 'left');
        this.money = makeLabel(this.root, 'Money', 34, new Color(255, 228, 160, 255), 'right');
    }

    public layout(w: number, h: number): void {
        this.lastW = w;
        this.lastH = h;
        const bh = streetTopBarH(w, h);
        const top = h / 2;
        const left = -w / 2;
        placeBox(this.bg, left, top - bh, w, bh);
        placeBox(this.edge, left, top - bh - 4, w, 4);
        const btnH = bh * 0.8;
        // 回上一頁鈕：先縮字（≥12 CSS px）再加寬，左右內距各 ≥ 8 CSS px；標題隨按鈕右緣右移
        const unit = Math.max(1, Math.min(w, h)) / 390;
        const back = fitStreetBackButton(this.backText, Math.max(150, w * 0.093), btnH, bh * 0.32, unit);
        const btnW = back.btnW;
        const bx = left + w * 0.015;
        const by = top - bh * 0.9;
        placeBox(this.backBorder, bx - 3, by - 3, btnW + 6, btnH + 6);
        placeBox(this.backBtn, bx, by, btnW, btnH);
        this.fit(this.back, 0, 0, btnW, btnH, back.size);
        const col = topBarTextColumns(w, h, bx + btnW - left);
        const tx = left + col.titleX;
        const textW = col.titleW;
        this.fit(this.title, tx, top - bh * 0.62, textW, bh * 0.56, bh * 0.42);
        this.fit(this.subtitle, tx, top - bh * 0.93, textW, bh * 0.3, Math.max(bh * 0.25, Math.min(w, h) * 0.031));
        this.fit(this.money, left + col.moneyX, top - bh, col.moneyW, bh, bh * 0.33);
    }

    /** 全螢幕面板（城市地圖）開著時整列藏起來 */
    public setVisible(on: boolean): void {
        this.root.active = on;
    }

    public refresh(view: StreetTopBarView): void {
        this.back.string = view.back;
        this.backText = view.back;
        this.title.string = view.title;
        this.subtitle.string = view.subtitle;
        this.money.string = view.money;
        // 回上一頁的字換了，要重算按鈕寬與字號（標題位置也跟著變）
        if (this.lastW > 0) this.layout(this.lastW, this.lastH);
    }

    private fit(lb: Label, x: number, y: number, w: number, h: number, size: number): void {
        lb.fontSize = Math.round(size);
        lb.lineHeight = Math.round(size * 1.2);
        placeBox(lb.node, x, y, w, h);
    }
}

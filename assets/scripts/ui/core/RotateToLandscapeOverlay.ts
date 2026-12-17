// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決）：「需橫式」畫面直拿時的遮罩，只給「返回大廳」
import { Color, Node, UITransform, Widget, BlockInputEvents } from 'cc';
import { portraitMenuText } from './LobbyPortraitMenuData';
import { hexToColor, makeBox, makeLabel, newUiNode, placeBox } from '../life/cocos/LifeUiKit';

export const ROTATE_HOST_NAME = 'RotateToLandscapeHost';

export interface RotateToLandscapeDeps {
    readonly canvas: Node;
    readonly t: (key: string) => string;
    /** 按「返回大廳」 */
    readonly onBack?: () => void;
    /** 給了就多一顆「仍要繼續」（戰場用；需橫式的大廳畫面不給，硬進去會卡死） */
    readonly onContinue?: () => void;
}

const GOLD = hexToColor('E8C879');
const GOLD_DIM = hexToColor('8A7B58');
const BODY = new Color(40, 27, 20, 250);
const SCRIM = new Color(8, 6, 4, 238);
const ACCEPT = hexToColor('8E3B2A');

export class RotateToLandscapeOverlay {
    private _host: Node | null = null;

    constructor(private readonly _deps: RotateToLandscapeDeps) {}

    isShown(): boolean { return !!this._host?.isValid && this._host.active; }

    show(): void {
        if (this.isShown()) { this._raise(); return; }
        const canvas = this._deps.canvas;
        const ct = canvas.getComponent(UITransform)!;
        const W = ct.width;
        const H = ct.height;
        const t = this._deps.t;
        const host = newUiNode(ROTATE_HOST_NAME, canvas);
        host.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        host.getComponent(UITransform)!.setContentSize(W, H);
        const wd = host.addComponent(Widget);
        wd.isAlignTop = wd.isAlignBottom = wd.isAlignLeft = wd.isAlignRight = true;
        wd.top = wd.bottom = wd.left = wd.right = 0;
        wd.alignMode = Widget.AlignMode.ALWAYS;
        host.addComponent(BlockInputEvents);
        const content = newUiNode('Content', host);
        content.setPosition(-W / 2, -H / 2, 0);
        placeBox(makeBox(content, 'Scrim', SCRIM), 0, 0, W, H);

        const cardW = W - 120;
        const cardH = 640;
        const cardY = Math.round((H - cardH) / 2);
        const card = makeBox(content, 'Card', GOLD_DIM);
        placeBox(card, 60, cardY, cardW, cardH);
        placeBox(makeBox(card, 'Inner', BODY), 3, 3, cardW - 6, cardH - 6);
        this._drawPhone(card, cardW / 2, cardH - 190);

        const title = makeLabel(card, 'Title', 52, GOLD);
        placeBox(title.node, 20, cardH - 380, cardW - 40, 80);
        title.string = portraitMenuText(t, 'ui.portrait.rotate.title', '請把手機轉橫');
        const hint = makeLabel(card, 'Hint', 30, GOLD_DIM);
        placeBox(hint.node, 30, cardH - 470, cardW - 60, 80);
        hint.string = portraitMenuText(t, 'ui.portrait.rotate.hint', '轉不動？請先關掉手機的直向鎖定');

        const addBtn = (name: string, x: number, label: string, cb: () => void): void => {
            const btn = makeBox(card, name, ACCEPT);
            placeBox(btn, x, 50, 340, 92);
            const bl = makeLabel(btn, `${name}Label`, 42, hexToColor('FFE9B0'));
            placeBox(bl.node, 0, 0, 340, 92);
            bl.string = label;
            btn.on(Node.EventType.TOUCH_END, cb);
        };
        const { onBack, onContinue } = this._deps;
        const both = !!onBack && !!onContinue;
        if (onBack) addBtn('Back', both ? cardW / 2 - 360 : cardW / 2 - 170, portraitMenuText(t, 'ui.portrait.rotate.back', '返回大廳'), onBack);
        if (onContinue) addBtn('Continue', both ? cardW / 2 + 20 : cardW / 2 - 170, portraitMenuText(t, 'ui.portrait.rotate.continue', '仍要繼續'), onContinue);

        this._host = host;
        this._raise();
    }

    hide(): void {
        if (this._host?.isValid) this._host.destroy();
        this._host = null;
    }

    /** 蓋在其他彈窗之上、提示條之下 */
    private _raise(): void {
        const host = this._host;
        if (!host?.isValid || !host.parent) return;
        const toast = host.parent.getChildByName('ToastContainer');
        host.setSiblingIndex(toast ? Math.max(0, toast.getSiblingIndex() - 1) : host.parent.children.length - 1);
    }

    /** 手機輪廓＋旋轉箭頭（不靠字型）：直立長方形，旁邊一條橫向的短桿示意 */
    private _drawPhone(parent: Node, cx: number, cy: number): void {
        const ph = makeBox(parent, 'Phone', GOLD);
        placeBox(ph, cx - 50, cy - 80, 100, 160);
        placeBox(makeBox(ph, 'Screen', BODY), 8, 14, 84, 124);
        const ph2 = makeBox(parent, 'PhoneLand', GOLD);
        placeBox(ph2, cx + 110, cy - 50, 160, 100);
        placeBox(makeBox(ph2, 'Screen', BODY), 14, 8, 124, 84);
        const arrow = makeBox(parent, 'Arrow', GOLD_DIM);
        placeBox(arrow, cx + 60, cy - 3, 40, 6);
    }
}

// @spec-source → 大廳「更多」整頁（PROG-2-12439）
/**
 * LobbyMoreButton — 大廳 ☰ 鈕與亮點，橫屏與直屏共用；按下去開「更多」整頁（由 onOpen 決定）。
 * 直屏放在頂列第一排右緣（日期右邊）；橫屏放在右下角、換季鈕上方。方向改變時大廳會重載，所以只在建立時看方向。
 */
import { hallMoreButtonSize, type HallLandscapeChromeConfig } from '../../../core/systems/HallLandscapeChrome';
import { currentScreenCssScale } from '../../core/ReadableText';
import hallTheme from '../../../../resources/data/hall-map/hall-theme.json';
import { Color, Node, UITransform, Widget } from 'cc';
import { moreButtonAnchor } from './LobbyCoreUxModel';
import { dressLobbyNode } from '../../core/LobbyMaterialSkin';
import { hexToColor, makeBox, newUiNode, placeBox } from '../../life/cocos/LifeUiKit';

export const MORE_BUTTON_NAME = 'PortraitMenuButton';

const GOLD = hexToColor('E8C879');
const GOLD_DIM = hexToColor('8A7B58');
const BODY = new Color(44, 30, 22, 245);
const DOT = hexToColor('FFD54A');
/** 橫拿尺寸規則與大廳留白同一份資料 */
const HALL_CHROME = (hallTheme as unknown as { landscape: { chrome: HallLandscapeChromeConfig } }).landscape.chrome;

export class LobbyMoreButton {
    private _root: Node | null = null;
    private _dot: Node | null = null;

    constructor(
        private readonly _parent: Node,
        private readonly _portrait: boolean,
        private readonly _hasDot: () => boolean,
        private readonly _onOpen: () => void,
    ) {}

    public mount(): void {
        if (this._root?.isValid) return;
        // 大廳畫面跨場景保留：舊場景留下的同名鈕先摘掉，不疊兩顆
        for (const stale of this._parent.children.filter((c) => c.name === MORE_BUTTON_NAME)) { stale.removeFromParent(); stale.destroy(); }
        const root = newUiNode(MORE_BUTTON_NAME, this._parent);
        root.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        const size = this._portrait ? { width: 110, height: 90 } : hallMoreButtonSize(HALL_CHROME, currentScreenCssScale());
        const { width: W, height: H } = size;
        root.getComponent(UITransform)!.setContentSize(W, H);
        const anchor = moreButtonAnchor(this._portrait);
        const w = root.addComponent(Widget);
        w.isAlignRight = true;
        w.isAbsoluteRight = true;
        w.right = anchor.right;
        if (anchor.top !== undefined) { w.isAlignTop = true; w.isAbsoluteTop = true; w.top = anchor.top; }
        if (anchor.bottom !== undefined) { w.isAlignBottom = true; w.isAbsoluteBottom = true; w.bottom = anchor.bottom; }
        w.alignMode = Widget.AlignMode.ALWAYS;
        placeBox(makeBox(root, 'Frame', GOLD_DIM), 0, 0, W, H);
        placeBox(makeBox(root, 'Body', BODY), 3, 3, W - 6, H - 6);
        for (let i = 0; i < 3; i++) placeBox(makeBox(root, `Bar${i}`, GOLD), 30, 24 + i * 18, W - 60, 7);
        const dot = makeBox(root, 'Dot', DOT);
        placeBox(dot, W - 26, H - 26, 20, 20);
        this._dot = dot;
        for (const c of root.children) c.setPosition(c.position.x - W / 2, c.position.y - H / 2, 0);
        root.on(Node.EventType.TOUCH_END, () => this._onOpen());
        this._root = root;
        this.refresh();
        w.updateAlignment();
        // Same plate as the other side buttons; the drawn frame and body give way to it.
        dressLobbyNode(root, { kind: 'square', keep: ['Dot'], ink: ['Bar0', 'Bar1', 'Bar2'] });
    }

    /** 重新判斷亮點（換季、解鎖、關掉頁面後呼叫） */
    public refresh(): void {
        if (this._dot?.isValid) this._dot.active = this._hasDot();
    }
}

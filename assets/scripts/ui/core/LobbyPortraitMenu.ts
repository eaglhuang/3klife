// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決）：內政等入口收進 ☰「更多」
/**
 * LobbyPortraitMenu — 直式大廳右上角的 ☰ 鈕與「更多」面板
 *
 *  - 只在直屏大廳建立（橫屏不建，橫屏畫面完全不動）；
 *  - 面板三組：內政（內政／招賢館／天下沙盤／太守府）、紀錄（榮譽牆／風雲榜／世家總覽／日報）、設定與存檔（設定／存檔備份）；
 *  - 頂端一行顯示銀兩與兵（頂列只留金／玉／糧）；
 *  - 亮點：☰ 鈕與列各自依 dotOf 亮點，點進該列即熄（由場景決定條件）；
 *  - 面板節點掛在 Canvas 上，名稱 PortraitMenuHost 已列入 LOBBY_POPUP_HOST_ORDER，會壓在大廳殿之上。
 */
import { Color, Node, UITransform, Widget, BlockInputEvents } from 'cc';
import { dressLobbyNode } from './LobbyMaterialSkin';
import { LOBBY_PORTRAIT_MENU_GROUPS, portraitMenuText, type LobbyPortraitMenuItemId } from './LobbyPortraitMenuData';
import { hexToColor, makeBox, makeLabel, newUiNode, placeBox } from '../life/cocos/LifeUiKit';

export { LOBBY_PORTRAIT_MENU_GROUPS, portraitMenuText };
export type { LobbyPortraitMenuItemId };
export const PORTRAIT_MENU_HOST_NAME = 'PortraitMenuHost';
export const PORTRAIT_MENU_BUTTON_NAME = 'PortraitMenuButton';

export interface LobbyPortraitMenuDeps {
    /** 面板掛載的父節點（Canvas） */
    readonly canvas: Node;
    /** ☰ 鈕掛載的父節點（大廳殿宿主，隨殿顯示與隱藏） */
    readonly buttonParent: Node;
    readonly t: (key: string) => string;
    /** 頂端銀兩與兵的一行字 */
    readonly resourcesText: () => string;
    readonly dotOf: (id: LobbyPortraitMenuItemId) => boolean;
    /** 未解鎖列要變暗 */
    readonly lockedOf: (id: LobbyPortraitMenuItemId) => boolean;
    readonly onPick: (id: LobbyPortraitMenuItemId) => void;
    /** 面板開／關（橫幅提示開著時先排隊、關掉再播） */
    readonly onOpen?: () => void;
    readonly onClose?: () => void;
}

const GOLD = hexToColor('E8C879');
const GOLD_DIM = hexToColor('8A7B58');
const BODY = new Color(44, 30, 22, 245);
const ROW = new Color(58, 40, 28, 255);
const DOT = hexToColor('FFD54A');
const SCRIM = new Color(0, 0, 0, 170);

const BTN_W = 110;
const BTN_H = 90;
/** Touch size: 44 css px needs about 116 design units; the drawn button keeps BTN_W x BTN_H. */
const BTN_HIT = 116;
const ROW_H = 88;
const ROW_GAP = 8;
const SIDE = 20;
const SHEET_PAD = 24;

export class LobbyPortraitMenu {
    private _button: Node | null = null;
    private _buttonDot: Node | null = null;
    private _host: Node | null = null;
    private _rowDots = new Map<LobbyPortraitMenuItemId, Node>();

    constructor(private readonly _deps: LobbyPortraitMenuDeps) {}

    /** 建 ☰ 鈕（已建過就不重建） */
    mountButton(): void {
        const parent = this._deps.buttonParent;
        if (this._button?.isValid) return;
        const root = newUiNode(PORTRAIT_MENU_BUTTON_NAME, parent);
        root.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        root.getComponent(UITransform)!.setContentSize(BTN_HIT, BTN_HIT);
        // 與頂列第二排（三顆資源）同一列：頂列 top 16 + 136；右緣 20
        const w = root.addComponent(Widget);
        w.isAlignTop = true;
        w.isAlignRight = true;
        w.isAbsoluteTop = true;
        w.isAbsoluteRight = true;
        w.top = 152 - (BTN_HIT - BTN_H) / 2;
        w.right = SIDE - (BTN_HIT - BTN_W) / 2;
        w.alignMode = Widget.AlignMode.ALWAYS;
        const frame = makeBox(root, 'Frame', GOLD_DIM);
        placeBox(frame, 0, 0, BTN_W, BTN_H);
        const body = makeBox(root, 'Body', BODY);
        placeBox(body, 3, 3, BTN_W - 6, BTN_H - 6);
        // 三條橫線
        for (let i = 0; i < 3; i++) placeBox(makeBox(root, `Bar${i}`, GOLD), 30, 24 + i * 18, BTN_W - 60, 7);
        const dot = makeBox(root, 'Dot', DOT);
        placeBox(dot, BTN_W - 26, BTN_H - 26, 20, 20);
        this._buttonDot = dot;
        for (const c of root.children) c.setPosition(c.position.x - BTN_W / 2, c.position.y - BTN_H / 2, 0);
        root.on(Node.EventType.TOUCH_END, () => this.open());
        this._button = root;
        this.refreshDots();
        w.updateAlignment();
        dressLobbyNode(root, { kind: 'square', width: BTN_W, height: BTN_H, keep: ['Dot'], ink: ['Bar0', 'Bar1', 'Bar2'] });
    }

    /** 重新判斷亮點（換季、解鎖、關閉功能後呼叫） */
    refreshDots(): void {
        let any = false;
        for (const group of LOBBY_PORTRAIT_MENU_GROUPS) {
            for (const item of group.items) {
                const on = this._deps.dotOf(item.id);
                if (on) any = true;
                const d = this._rowDots.get(item.id);
                if (d?.isValid) d.active = on;
            }
        }
        if (this._buttonDot?.isValid) this._buttonDot.active = any;
    }

    isOpen(): boolean { return !!this._host?.isValid && this._host.active; }

    open(): void {
        this.close();
        const canvas = this._deps.canvas;
        const ct = canvas.getComponent(UITransform)!;
        const W = ct.width;
        const H = ct.height;
        const host = newUiNode(PORTRAIT_MENU_HOST_NAME, canvas);
        host.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        host.getComponent(UITransform)!.setContentSize(W, H);
        const wd = host.addComponent(Widget);
        wd.isAlignTop = wd.isAlignBottom = wd.isAlignLeft = wd.isAlignRight = true;
        wd.top = wd.bottom = wd.left = wd.right = 0;
        wd.alignMode = Widget.AlignMode.ALWAYS;
        host.addComponent(BlockInputEvents);
        host.setSiblingIndex(canvas.children.length - 1);
        // 內容以左下為原點，整體偏移半個畫面讓中心對齊
        const content = newUiNode('Content', host);
        content.setPosition(-W / 2, -H / 2, 0);
        const scrim = makeBox(content, 'Scrim', SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => this.close());

        const t = this._deps.t;
        const rows = LOBBY_PORTRAIT_MENU_GROUPS.reduce((n, g) => n + g.items.length, 0);
        const sectionH = 56;
        const sheetH = 100 + 64 + LOBBY_PORTRAIT_MENU_GROUPS.length * (sectionH + 8) + rows * (ROW_H + ROW_GAP) + SHEET_PAD;
        const sheetW = W - SIDE * 2;
        const sheetTop = 250;
        const sheetY = Math.max(40, H - sheetTop - sheetH);
        const sheet = makeBox(content, 'Sheet', GOLD_DIM);
        placeBox(sheet, SIDE, sheetY, sheetW, sheetH);
        sheet.addComponent(BlockInputEvents);
        const inner = makeBox(sheet, 'Inner', BODY);
        placeBox(inner, 3, 3, sheetW - 6, sheetH - 6);

        // 標題與右上角關閉鈕
        const title = makeLabel(sheet, 'Title', 40, GOLD);
        placeBox(((title as unknown as { node: Node }).node), 0, sheetH - 96, sheetW, 90);
        title.string = portraitMenuText(t, 'ui.portrait.menu.title', '更多');
        const close = makeBox(sheet, 'Close', ROW);
        placeBox(close, sheetW - 96 - 12, sheetH - 96 - 4, 88, 88);
        // 用兩條斜線畫 ✕，不靠字型是否有這個字
        for (const deg of [45, -45]) {
            const bar = makeBox(close, 'XBar', GOLD);
            placeBox(bar, 44 - 24, 44 - 3, 48, 6);
            bar.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            bar.setPosition(44, 44, 0);
            bar.setRotationFromEuler(0, 0, deg);
        }
        close.on(Node.EventType.TOUCH_END, () => this.close());

        let y = sheetH - 100;
        // 銀兩與兵
        const res = makeLabel(sheet, 'Resources', 32, GOLD, 'left');
        y -= 64;
        placeBox(res.node, SHEET_PAD, y, sheetW - SHEET_PAD * 2, 56);
        res.string = this._deps.resourcesText();

        this._rowDots.clear();
        for (const group of LOBBY_PORTRAIT_MENU_GROUPS) {
            const gl = makeLabel(sheet, 'Group', 30, GOLD_DIM, 'left');
            y -= sectionH + 8;
            placeBox(gl.node, SHEET_PAD, y, sheetW - SHEET_PAD * 2, sectionH);
            gl.string = portraitMenuText(t, group.titleKey, group.titleZh);
            for (const item of group.items) {
                y -= ROW_H + ROW_GAP;
                const locked = this._deps.lockedOf(item.id);
                const row = makeBox(sheet, `Row_${item.id}`, ROW);
                placeBox(row, SHEET_PAD, y + ROW_GAP, sheetW - SHEET_PAD * 2, ROW_H);
                const lb = makeLabel(row, 'Label', 38, locked ? GOLD_DIM : GOLD, 'left');
                placeBox(lb.node, 24, 0, sheetW - SHEET_PAD * 2 - 90, ROW_H);
                lb.string = portraitMenuText(t, item.key, item.zh);
                const dot = makeBox(row, 'Dot', DOT);
                placeBox(dot, sheetW - SHEET_PAD * 2 - 52, ROW_H / 2 - 12, 24, 24);
                dot.active = this._deps.dotOf(item.id);
                this._rowDots.set(item.id, dot);
                row.on(Node.EventType.TOUCH_END, () => {
                    this.close();
                    this._deps.onPick(item.id);
                });
            }
        }
        this._host = host;
        this._deps.onOpen?.();
    }

    close(): void {
        const had = !!this._host?.isValid;
        if (this._host?.isValid) this._host.destroy();
        this._host = null;
        this._rowDots.clear();
        if (had) this._deps.onClose?.();
    }

    destroy(): void {
        this.close();
        if (this._button?.isValid) this._button.destroy();
        this._button = null;
        this._buttonDot = null;
    }
}

// @spec-source → 武將人物介面規格書 §寶頁 2x3 格位；武將裝備道具系統 §「寶 / GEAR」一般裝備六槽
/**
 * GearPickPopupView — 裝備選取彈窗（預覽版加 ?gearDrop=1 才用；沒開仍用 GearPickPanelView）。
 *
 * 舊面板掛在裝備分頁的內容節點裡：沒有底板、字疊在格子上，嵌進新版詳情頁還會被遮罩裁掉。
 * 這裡改用 ui/kit 的彈窗與按鈕，蓋在整個畫面上；吃的是同一份 FlowView。
 * Unity 對照：同一個 Presenter 換一個 Modal View。
 */
import { Node, UITransform, type Label } from 'cc';
import { mountUiButton, type UiButtonHandle } from '../../kit/UiButton';
import { mountUiPopup, type UiPopupHandle } from '../../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiPx, uiWrite } from '../../kit/UiKitNodes';
import type { UiText } from '../../kit/UiKitTypes';
import type { GearSlotPickFlowView } from '../../core/GearSlotPickController';
import type { GearPickClick } from './GearPickPanelView';

export const GEAR_SCREEN_TEXT = Object.freeze({
    'ui.gear_screen.title': '裝備',
    'ui.gear_screen.no_gear': '倉庫裡沒有這一格能用的裝備。穿在別人身上的，要先到那位武將卸下。',
    'ui.gear_screen.locked_slot': '這一格尚未解鎖',
    'ui.gear_screen.item': '{0}',
    'ui.gear_screen.unequip': '卸下',
    'ui.gear_screen.manage_on': '管理：開',
    'ui.gear_screen.manage_off': '管理：關',
    'ui.gear_screen.lock': '鎖定',
    'ui.gear_screen.unlock': '解鎖',
    'ui.gear_screen.decompose': '分解',
    'ui.gear_screen.more': '看其他裝備',
    'ui.gear_screen.close': '關閉',
} as const);

export function gearScreenText(key: keyof typeof GEAR_SCREEN_TEXT, ...args: string[]): UiText {
    return { key, zhTW: GEAR_SCREEN_TEXT[key], args };
}

/** 往上找到畫布（父節點沒有 UITransform 就是場景根了） */
export function screenRootOf(node: Node): Node {
    let root = node;
    while (root.parent?.getComponent(UITransform)) root = root.parent;
    return root;
}

export class GearPickPopupView {
    private _popup: UiPopupHandle | null = null;
    private _view: GearSlotPickFlowView | null = null;
    private _buttons: UiButtonHandle[] = [];
    private readonly _lines: Label[] = [];
    private _page = 0;

    constructor(
        private readonly _host: Node,
        private readonly _onClick: (kind: GearPickClick, index: number) => void,
    ) {}

    public render(view: GearSlotPickFlowView): void {
        this._view = view;
        if (!view.actives.gearPickPanel) { this.destroy(); return; }
        if (!this._popup || !this._popup.node.isValid) {
            this._page = 0;
            this._buttons = [];
            this._lines.length = 0;
            this._popup = mountUiPopup(screenRootOf(this._host), {
                key: 'general.gearPick', size: 'medium', title: gearScreenText('ui.gear_screen.title'), close: { corner: true, mask: false },
            }, (event) => {
                if (event.type === 'close') this._onClick('close', -1);
                else if (event.type === 'relayout') this._draw();
            });
        }
        this._draw();
    }

    public destroy(): void {
        const popup = this._popup;
        this._popup = null;
        this._buttons = [];
        this._lines.length = 0;
        popup?.destroy();
    }

    private _draw(): void {
        const popup = this._popup;
        const view = this._view;
        if (!popup || !view || !popup.node.isValid) return;
        for (const button of this._buttons) button.destroy();
        this._buttons = [];
        const { width, height } = popup.contentSize();
        const line = uiPx(20);
        const row = uiPx(44);
        const gap = uiPx(6);
        const top = height / 2;
        const bottom = -height / 2;

        const heading = [view.texts.gearPickTitle ?? '', view.texts.gearPickMessage ?? ''];
        heading.forEach((value, i) => {
            const label = this._lines[i] ?? (this._lines[i] = uiLabel(popup.content, `GearPickLine${i}`));
            const h = i === 0 ? line : line * 2;
            const y = i === 0 ? top - line / 2 : top - line * 2;
            uiWrite(label, value, { x: 0, y, w: width, h }, 14, i === 1);
            uiInk(label, uiMaterial(popup.node), false);
        });

        const add = (id: `gearPick.${string}`, text: UiText, x: number, y: number, w: number, press: () => void): void => {
            const button = mountUiButton(popup.content, { id, role: 'secondary', text }, (event) => { if (event.type === 'press') press(); });
            button.place(x, y, w, row);
            this._buttons.push(button);
        };
        const on = (key: string): boolean => view.actives[key] === true;
        const footer: Array<[`gearPick.${string}`, UiText, GearPickClick]> = [];
        if (on('btnGearUnequip')) footer.push(['gearPick.unequip', gearScreenText('ui.gear_screen.unequip'), 'unequip']);
        const manageKey = view.texts.gearManageLabel === '管理：開' ? 'ui.gear_screen.manage_on' : 'ui.gear_screen.manage_off';
        if (on('btnGearPick0')) footer.push(['gearPick.manage', gearScreenText(manageKey), 'manage']);
        if (on('btnGearLock')) footer.push(['gearPick.lock', gearScreenText(view.texts.gearLockLabel === '解鎖' ? 'ui.gear_screen.unlock' : 'ui.gear_screen.lock'), 'lock']);
        if (on('btnGearDecompose')) footer.push(['gearPick.decompose', gearScreenText('ui.gear_screen.decompose'), 'decompose']);
        footer.push(['gearPick.close', gearScreenText('ui.gear_screen.close'), 'close']);

        const column = (width - gap) / 2;
        const footerRows = Math.ceil(footer.length / 2);
        footer.forEach(([id, text, click], i) => {
            const y = bottom + row / 2 + (footerRows - 1 - Math.floor(i / 2)) * (row + gap);
            add(id, text, (i % 2 === 0 ? -1 : 1) * (column + gap) / 2, y, column, () => this._onClick(click, -1));
        });

        const items: number[] = [];
        for (let i = 0; view.actives[`btnGearPick${i}`]; i++) items.push(i);
        const listTop = top - line * 3 - gap;
        const room = listTop - (bottom + footerRows * (row + gap));
        let perPage = Math.max(1, Math.floor((room + gap) / (row + gap)));
        const paged = items.length > perPage;
        if (paged) perPage = Math.max(1, perPage - 1);
        const pages = Math.max(1, Math.ceil(items.length / perPage));
        this._page %= pages;
        const shown = items.slice(this._page * perPage, (this._page + 1) * perPage);
        shown.forEach((index, i) => {
            const name = view.texts[`gearPickLabel${index}`] ?? '';
            add(`gearPick.row${index}`, gearScreenText('ui.gear_screen.item', name), 0, listTop - row / 2 - i * (row + gap), width, () => this._onClick('pick', index));
        });
        if (paged) add('gearPick.more', gearScreenText('ui.gear_screen.more'), 0, listTop - row / 2 - shown.length * (row + gap), width, () => { this._page++; this._draw(); });
    }
}

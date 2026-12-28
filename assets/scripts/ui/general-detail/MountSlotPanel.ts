// @spec-source → docs/cloud-drivers/mount-design.md 第 4 節
/** MountSlotPanel — 武將詳情「裝備」分頁的坐騎欄與選馬清單（?mount=1）。要顯示什麼在 MountSlotView。 */
import { Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../core/systems/ResourceScope';
import type { MountDef } from '../../core/systems/mount/MountData';
import { buildMountSlot, type MountChoice, type MountSlot } from '../../core/systems/mount/MountSlotView';
import { MaterialPlate } from '../components/MaterialPlate';
import { setMaterialScope } from '../core/MaterialPlateLogic';
import { mountUiButton } from '../kit/UiButton';
import { uiHostSize, uiInk, uiLabel, uiNode, uiPlace, uiPx, uiScroll, uiScrollSize, uiString, uiWrite } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { mountUiPopup, uiConfirm, type UiPopupHandle } from '../kit/UiPopup';

/** 坐騎欄高度（css px） */
export const MOUNT_SLOT_CSS = 60;

export const MOUNT_SLOT_UI = {
    title: { key: 'ui.mount.slot_title', zhTW: '坐騎' },
    none: { key: 'ui.mount.none', zhTW: '未配坐騎' },
    pick: { key: 'ui.mount.pick', zhTW: '選馬' },
    change: { key: 'ui.mount.change', zhTW: '換馬' },
    stable: { key: 'ui.mount.to_stable', zhTW: '回廄' },
    pickTitle: { key: 'ui.mount.pick_title', zhTW: '馬廄' },
    empty: { key: 'ui.mount.empty', zhTW: '馬廄裡沒有可配的馬' },
    inStable: { key: 'ui.mount.in_stable', zhTW: '在馬廄' },
    ridden: (name: string): UiText => ({ key: 'ui.mount.ridden_by', zhTW: '{0} 騎著', args: [name] }),
    assign: { key: 'ui.mount.assign', zhTW: '配上' },
    confirmTitle: { key: 'ui.mount.confirm_title', zhTW: '換手' },
    confirmBody: (rider: string, mount: string): UiText => ({ key: 'ui.mount.confirm_body', zhTW: '{0} 正騎著{1}，要換給這位嗎？', args: [rider, mount] }),
    confirmYes: { key: 'ui.mount.confirm_yes', zhTW: '換給這位' },
    confirmNo: { key: 'ui.mount.confirm_no', zhTW: '先不要' },
} as const;

const mountName = (def: MountDef): UiText => ({ key: def.nameKey, zhTW: def.name });

export interface MountSlotPanelOptions {
    detail(): { id: string; templateId?: string | null } | null;
    /** 彈窗掛載處（整個畫面大小的節點） */
    overlay: Node;
    onChanged(): void;
}

/** 一批馬圖的借用：關掉時先拿掉畫面引用再整批歸還 */
class MountArt {
    private _scope: ResourceScope | null = null;
    private readonly _sprites: Sprite[] = [];

    /** 沒圖的馬不建節點，回 false */
    show(parent: Node, def: MountDef, x: number, y: number, size: number): boolean {
        if (!def.artKey) return false;
        const node = uiNode(parent, 'MountIcon');
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        uiPlace(node, { x, y, w: size, h: size });
        this._sprites.push(sprite);
        const scope = this._scope ??= services().resource.scope('MountSlot');
        void scope.load<SpriteFrame>(`sprites/items/${def.artKey}`, 'sprite').then((lease) => {
            if (!lease || scope.disposed || !node.isValid) return;
            sprite.spriteFrame = lease.asset;
            node.getComponent(UITransform)?.setContentSize(size, size);
        }).catch(() => { /* 缺圖只顯示名字 */ });
        return true;
    }

    release(): void {
        for (const sprite of this._sprites.splice(0)) if (sprite.isValid) sprite.spriteFrame = null;
        this._scope?.dispose();
        this._scope = null;
    }
}

export class MountSlotPanel {
    private readonly _root: Node;
    private _body: Node | null = null;
    private _picker: UiPopupHandle | null = null;
    private readonly _art = new MountArt();
    private readonly _pickArt = new MountArt();
    private _busy = false;

    constructor(host: Node, private readonly _options: MountSlotPanelOptions) {
        this._root = uiNode(host, 'MountSlotPanel');
        setMaterialScope(this._root, 'titan');
        // 換場景時節點直接被銷毀，借的圖也要還
        this._root.once(Node.EventType.NODE_DESTROYED, () => { this._art.release(); this._pickArt.release(); });
    }

    /** 依 host 目前大小重畫；回傳 false 代表沒有可顯示的內容 */
    public render(host: Node): boolean {
        this._clear();
        const slot = this._slot();
        this._root.active = !!slot;
        if (!slot) return false;
        const { width, height } = uiHostSize(host);
        uiPlace(this._root, { x: 0, y: 0, w: width, h: height });
        const body = this._body = uiNode(this._root, 'Body');
        uiPlace(body, { x: 0, y: 0, w: width, h: height });
        MaterialPlate.attach(body, { kind: 'panel', material: 'titan' });

        const pad = uiPx(8);
        let left = -width / 2 + pad;
        const titleW = uiPx(40);
        this._write(body, 'Title', MOUNT_SLOT_UI.title, left + titleW / 2, 0, titleW, height, 14, true);
        left += titleW + pad;

        const buttons: Array<{ id: `${string}.${string}`; role: 'primary' | 'secondary'; text: UiText; press: () => void }> = [];
        if (slot.own) {
            buttons.push({ id: 'mountSlot.pick', role: 'primary', text: slot.current ? MOUNT_SLOT_UI.change : MOUNT_SLOT_UI.pick, press: () => this._openPicker() });
            if (slot.current) buttons.push({ id: 'mountSlot.stable', role: 'secondary', text: MOUNT_SLOT_UI.stable, press: () => void this._toStable() });
        }
        const buttonW = uiPx(68);
        const buttonsW = buttons.length * (buttonW + pad);
        buttons.forEach((item, i) => {
            const button = mountUiButton(body, { id: item.id, role: item.role, text: item.text }, (event) => { if (event.type === 'press') item.press(); });
            button.place(width / 2 - buttonsW + buttonW / 2 + i * (buttonW + pad), 0, buttonW, uiPx(44));
        });

        const icon = uiPx(40);
        if (slot.current && this._art.show(body, slot.current.def, left + icon / 2, 0, icon)) left += icon + pad;
        const room = Math.max(1, width / 2 - buttonsW - pad - left);
        this._write(body, 'Name', slot.current ? mountName(slot.current.def) : MOUNT_SLOT_UI.none, left + room / 2, 0, room, height, 16, true);
        return true;
    }

    /** 關掉選馬清單（換人、離開分頁、關畫面） */
    public closeOverlays(): void {
        const picker = this._picker;
        this._picker = null;
        this._pickArt.release();
        picker?.destroy();
    }

    /** 整欄收掉並還圖 */
    public release(): void {
        this.closeOverlays();
        this._clear();
    }

    private _clear(): void {
        this._art.release();
        this._body?.destroy();
        this._body = null;
    }

    private _slot(): MountSlot | null {
        const detail = this._options.detail();
        return detail ? buildMountSlot(services().session, detail) : null;
    }

    private _write(parent: Node, name: string, text: UiText, x: number, y: number, w: number, h: number, font: number, bold: boolean): void {
        const label = uiLabel(parent, name);
        uiWrite(label, uiString(text), { x, y, w, h }, font, true);
        uiInk(label, 'titan', bold);
    }

    private _openPicker(): void {
        this.closeOverlays();
        let body: Node | null = null;
        const popup: UiPopupHandle = mountUiPopup(this._options.overlay, {
            key: 'mountSlot.pick', size: 'full', title: MOUNT_SLOT_UI.pickTitle, close: { corner: true, mask: true }, back: false,
        }, (event) => {
            if (event.type === 'close') this.closeOverlays();
            else if (event.type === 'relayout') draw(event.width, event.height);
        });
        this._picker = popup;
        const draw = (width: number, height: number): void => {
            const slot = this._slot();
            if (!slot || width <= 0) return;
            this._pickArt.release();
            body?.destroy();
            body = uiNode(popup.content, 'Body');
            setMaterialScope(body, 'titan');
            if (!slot.choices.length) {
                this._write(body, 'Empty', MOUNT_SLOT_UI.empty, 0, 0, width, uiPx(44), 15, false);
                return;
            }
            const list = uiScroll(body, 'List');
            const rows = uiNode(list.content, 'Rows');
            const rowH = uiPx(52);
            const gap = uiPx(8);
            const icon = uiPx(40);
            const buttonW = uiPx(72);
            slot.choices.forEach((choice, i) => {
                const y = -i * (rowH + gap) - rowH / 2;
                this._pickArt.show(rows, choice.def, -width / 2 + icon / 2, y, icon);
                // 沒圖的列也留同樣的位置，名字才對齊
                const left = -width / 2 + icon + gap;
                const room = Math.max(1, width - icon - buttonW - gap * 2);
                this._write(rows, 'Name', mountName(choice.def), left + room / 2, y + rowH / 4, room, rowH / 2, 15, true);
                this._write(rows, 'Where', choice.riderName === null ? MOUNT_SLOT_UI.inStable : MOUNT_SLOT_UI.ridden(choice.riderName), left + room / 2, y - rowH / 4, room, rowH / 2, 12, false);
                const button = mountUiButton(rows, { id: `mountSlot.assign${i}`, role: 'primary', text: MOUNT_SLOT_UI.assign }, (event) => {
                    if (event.type === 'press') void this._assign(choice);
                });
                button.place(width / 2 - buttonW / 2, y, buttonW, uiPx(44));
            });
            uiScrollSize(list, { x: 0, y: 0, w: width, h: height }, slot.choices.length * (rowH + gap));
        };
        const size = popup.contentSize();
        draw(size.width, size.height);
    }

    private async _assign(choice: MountChoice): Promise<void> {
        const slot = this._slot();
        if (!slot?.own || this._busy) return;
        this._busy = true;
        try {
            let result = await services().session.assignMountTo(choice.rowId, slot.personId);
            if (result && 'reason' in result && result.reason === 'needs_confirm') {
                const answer = await uiConfirm(this._options.overlay, {
                    key: 'mountSlot.swap', title: MOUNT_SLOT_UI.confirmTitle,
                    body: MOUNT_SLOT_UI.confirmBody(choice.riderName ?? '', uiString(mountName(choice.def))),
                    confirm: MOUNT_SLOT_UI.confirmYes, cancel: MOUNT_SLOT_UI.confirmNo,
                });
                // 等回答時換了人或關了清單：不動
                if (answer !== 'confirm' || !this._picker || this._slot()?.personId !== slot.personId) return;
                result = await services().session.assignMountTo(choice.rowId, slot.personId, true);
            }
            if (!result?.ok) return;
            this.closeOverlays();
            this._options.onChanged();
        } finally {
            this._busy = false;
        }
    }

    private async _toStable(): Promise<void> {
        const current = this._slot()?.current;
        if (!current || this._busy) return;
        this._busy = true;
        try {
            await services().session.unassignMountOf(current.holder);
            this._options.onChanged();
        } finally {
            this._busy = false;
        }
    }
}

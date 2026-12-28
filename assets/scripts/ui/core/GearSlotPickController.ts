// @spec-source → 武將人物介面規格書 §寶頁 2x3 格位；武將裝備道具系統 §「寶 / GEAR」一般裝備六槽；PROG-2-1044
/**
 * GearSlotPickController — 寶頁格位點擊後的選取面板流程（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - open(slot) 開啟某一格，列出可放入的裝備（buildGearPickerRows）
 *   - choose(index) 選一件裝備後直接呼叫穿戴；unequip() 卸下該格裝備
 *   - 把穿戴或卸下的結果轉成提示文字；成功後清空選取狀態
 *   - 輸出扁平 FlowView，key 與選取面板的 layout 節點 id 對應（layout 另卡）
 *
 * 寫入一律經 deps.equip／deps.unequip（即 GameSession.equipGear／unequipGear），這裡不改物件庫。
 *
 * Unity 對照：Presenter。點格子開 Picker，點項目才呼叫 Model 的 Equip，錯誤碼轉成 Dialog 文字。
 */
import { EquipSlot } from '../../core/systems/GeneralBackpack';
import { buildGearPickerRows, GearPickerRow, hasEquippedInSlot } from '../../core/systems/GearPickerView';
import type { GearEquipRejectReason, GearEquipResult } from '../../core/systems/GearEquipFlow';
import type { InventoryRecord } from '../../core/systems/InventoryProjection';
import { GEAR_SLOT_NAMES } from '../../core/systems/GearPageSlots';
import { boundGearReplacedBy, GEAR_BIND_TEXT, gearBindPlainText, gearRefundText, type GearBindRefund, type GearBindTextKey, type TextArgs } from '../../core/systems/GearBind';
import type { GearDecomposeResult } from '../../core/systems/GearLockDecompose';
import { gearDefinitionOf } from '../../core/systems/GearDefinitions';
import { gearIconPath } from './ItemIconArt';
import { equipHorseLine } from '../../core/systems/BackpackScripts';

/** 選取面板的列節點數（與 layout 固定列對應，之後接 layout 時使用）。 */
export const GEAR_PICK_ROW_SLOTS = 8;

export interface GearSlotPickDeps {
    records: () => readonly InventoryRecord[];
    generalUid: () => string;
    /** 目前武將姓名；裝備名馬的劇本句用（§G），沒給時用一般提示 */
    generalName?: () => string;
    equip: (gearUid: string, generalUid: string, slotId: EquipSlot) => GearEquipResult;
    unequip: (generalUid: string, slotId: EquipSlot) => GearEquipResult;
    /** 設定鎖定（BAG-07，GameSession.setInventoryLocked）；回傳是否找到該列 */
    setLocked: (gearUid: string, locked: boolean) => boolean;
    /** 分解一件一般裝備（BAG-07，GameSession.decomposeGear） */
    decompose: (gearUid: string) => GearDecomposeResult;
    /** 查翻譯；沒給就用繁中 */
    translate?: (key: string, zh: string) => string;
    /** 裝備卸不下來（?gearBind=1）；沒給＝關 */
    bound?: () => boolean;
    /** 翻譯；沒給用繁中後備 */
    text?: (key: string, zhTW: string, ...args: string[]) => string;
    /** 分解一件會退什麼（GameSession.gearRefundOf） */
    refundOf?: (gearUid: string) => GearBindRefund;
    /** 退還的銀兩入帳（wallet.earn） */
    paySilver?: (amount: number) => void;
    /** 壓住存檔並回傳放行函式（GameSession.holdActionSaves）：分解和付銀兩要寫在同一筆 */
    holdSaves?: () => () => Promise<void>;
}

/** 換裝前要玩家確認的事；choose 帶著它回來才會真的換 */
export interface GearSwapPlan {
    gearUid: string;
    oldUid: string;
    newName: string;
    oldName: string;
    refund: GearBindRefund;
}

export interface GearSlotPickFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    /** 每列按鈕 id → 裝備圖路徑；沒有圖是 null，只顯示文字 */
    icons: Record<string, string | null>;
}

const DECOMPOSE_REJECT_TEXT: Record<Extract<GearDecomposeResult, { ok: false }>['reason'], string> = {
    NOT_FOUND: '找不到這件裝備',
    NOT_GEAR: '這不是一般裝備',
    LOCKED: '已鎖定，請先解鎖再分解',
    EQUIPPED: '裝備中，請先卸下再分解',
    SEASON_KEEP: '重打舊關撿到的裝備，下一季才能分解',
};

const REJECT_TEXT: Record<GearEquipRejectReason, string> = {
    NOT_FOUND: '找不到這件裝備',
    NOT_GEAR: '這不是一般裝備',
    OWNED_ELSEWHERE: '這件裝備已在其他武將身上，請先卸下',
    NOT_EQUIPABLE: '這件裝備不能放進這一格',
    SLOT_LOCKED: '這一格尚未解鎖',
    OLD_LOCKED: GEAR_BIND_TEXT['ui.gear_bind.old_locked'],
    BOUND: GEAR_BIND_TEXT['ui.gear_bind.no_unequip'],
};

export class GearSlotPickController {
    private _slot: EquipSlot | null = null;
    private _rows: GearPickerRow[] = [];
    private _message = '';
    /** 管理模式：點列是選取（供鎖定／分解），不是穿戴（BAG-07 暫定 UI） */
    private _manage = false;
    private _selectedGearUid: string | null = null;

    constructor(private readonly _deps: GearSlotPickDeps) {}

    /** 目前開啟的格位；未開啟為 null。 */
    public slot(): EquipSlot | null {
        return this._slot;
    }

    /** 開啟某一格，重新列出可放入的裝備。 */
    /** 這格有沒有東西可看：身上穿著，或倉庫裡有放得進來的裝備（舊存檔） */
    public hasGearFor(slot: EquipSlot): boolean {
        const records = this._deps.records();
        const uid = this._deps.generalUid();
        return hasEquippedInSlot(records, uid, slot) || buildGearPickerRows(records, uid, slot).length > 0;
    }

    public open(slot: EquipSlot, emptyMessage = ''): void {
        this._slot = slot;
        this._message = '';
        this._selectedGearUid = null;
        this._refreshRows();
        if (this._rows.length === 0) this._message = emptyMessage;
    }

    public close(): void {
        this._slot = null;
        this._rows = [];
        this._message = '';
        this._manage = false;
        this._selectedGearUid = null;
    }

    /** 切換管理模式；切換時清掉選取與提示。 */
    public toggleManage(): void {
        this._manage = !this._manage;
        this._selectedGearUid = null;
        this._message = '';
    }

    /** 目前選取的裝備列（管理模式才會有）。 */
    public selectedRow(): GearPickerRow | null {
        return this._rows.find((row) => row.gearUid === this._selectedGearUid) ?? null;
    }

    /** 鎖定或解鎖目前選取的裝備；沒有選取回傳 false。 */
    public toggleLockSelected(): boolean {
        const row = this.selectedRow();
        if (!row) {
            this._message = '請先選擇裝備';
            return false;
        }
        const locked = this._isLocked(row.gearUid);
        const ok = this._deps.setLocked(row.gearUid, !locked);
        this._message = ok ? (locked ? `已解鎖 ${row.name}` : `已鎖定 ${row.name}`) : '找不到這件裝備';
        this._refreshRows();
        return ok;
    }

    /** 分解目前選取的裝備；成功後關閉選取並提示拿到的材料。 */
    public decomposeSelected(): GearDecomposeResult | null {
        const row = this.selectedRow();
        if (!row) {
            this._message = '請先選擇裝備';
            return null;
        }
        const refund = this._bound() ? this._deps.refundOf?.(row.gearUid) : undefined;
        const result = this._withSilver(refund?.silver ?? 0, () => this._deps.decompose(row.gearUid));
        if (result.ok === true) {
            this._selectedGearUid = null;
            this._message = refund && refund.silver > 0
                ? this._textArgs('ui.gear_bind.swapped', row.name, gearRefundText(refund, this._textArgs))
                : `已分解 ${row.name}，獲得 ${result.material.amount} 件竹簡`;
            this._refreshRows();
        } else {
            const zh = DECOMPOSE_REJECT_TEXT[result.reason];
            this._message = result.reason === 'SEASON_KEEP' ? this._deps.translate?.('ui.gear_pick.season_keep', zh) ?? zh
                : result.reason === 'EQUIPPED' && this._bound() ? this._text('ui.gear_bind.equipped_no_decompose') : zh;
        }
        return result;
    }

    private _paying = 0;
    private _releaseSaves: (() => Promise<void>) | undefined;

    /** 有銀兩要退時：分解成功才付，銀兩入帳前不落盤，中途關掉就整段沒發生 */
    private _withSilver<T extends { ok: boolean }>(silver: number, run: () => T): T {
        if (silver <= 0) return run();
        if (this._paying++ === 0) this._releaseSaves = this._deps.holdSaves?.();
        let paid: unknown;
        try {
            const result = run();
            if (result.ok === true) paid = this._deps.paySilver?.(silver);
            return result;
        } finally {
            void Promise.resolve(paid).catch(() => undefined).then(() => {
                if (--this._paying === 0) void this._releaseSaves?.();
            });
        }
    }

    /** 目前列表（未開啟時為空）。 */
    public rows(): GearPickerRow[] {
        return this._rows.slice(0, GEAR_PICK_ROW_SLOTS);
    }

    /** 選第 index 件會分解掉身上那件時，回傳要確認的內容；不用確認（或舊的鎖定、換不了）回 null */
    public swapPlan(index: number): GearSwapPlan | null {
        const row = this.rows()[index];
        if (this._slot === null || this._manage || !row || !this._bound()) return null;
        const old = boundGearReplacedBy(this._deps.records(), this._deps.generalUid(), this._slot, row.gearUid);
        if (!old || old.isLocked === true) return null;
        return {
            gearUid: row.gearUid, oldUid: old.Inventory_ID, newName: row.name,
            oldName: gearDefinitionOf(old.Gear_ID)?.name ?? old.Inventory_ID,
            refund: this._deps.refundOf?.(old.Inventory_ID) ?? { material: 0, silver: 0 },
        };
    }

    /** 換完跳給玩家看的一句 */
    public swappedText(plan: GearSwapPlan): string {
        return this._textArgs('ui.gear_bind.swapped', plan.oldName, gearRefundText(plan.refund, this._textArgs));
    }

    /**
     * 選第 index 件裝備並穿上；成功後關閉面板，失敗則留在面板上顯示原因。
     * 裝備卸不下來時，會分解舊裝備的那一次要帶玩家確認過的 confirmed，對不上就什麼都不做。
     */
    public choose(index: number, confirmed?: GearSwapPlan): GearEquipResult | null {
        if (this._slot === null) return null;
        const row = this.rows()[index];
        if (!row) return null;
        if (this._manage) {
            this._selectedGearUid = row.gearUid;
            this._message = '';
            return null;
        }
        // 點身上這一件等於不換：直接收面板，不重穿（重穿會再給一次賞賜好感）
        const held = this._deps.records().find((record) => record.Inventory_ID === row.gearUid);
        if (held?.equippedBy === this._deps.generalUid() && held.slotId === this._slot) {
            this.close();
            return null;
        }
        const plan = this.swapPlan(index);
        if (plan && (confirmed?.gearUid !== plan.gearUid || confirmed.oldUid !== plan.oldUid)) return null;
        const slot = this._slot;
        const result = this._withSilver(plan?.refund.silver ?? 0, () => this._deps.equip(row.gearUid, this._deps.generalUid(), slot));
        const generalName = this._deps.generalName?.();
        this._finish(result, this._slot === 'MOUNT' && generalName ? equipHorseLine(row.name, generalName) : `已穿上 ${row.name}`);
        return result;
    }

    /** 卸下該格裝備回到倉庫；該格沒有裝備時回傳 null。 */
    public unequip(): GearEquipResult | null {
        if (this._slot === null || !hasEquippedInSlot(this._deps.records(), this._deps.generalUid(), this._slot)) return null;
        const result = this._deps.unequip(this._deps.generalUid(), this._slot);
        this._finish(result, `已卸下${GEAR_SLOT_NAMES[this._slot]}`);
        return result;
    }

    /** 扁平 FlowView：key 與選取面板 layout 節點 id 對應（layout 另卡）。 */
    public getFlowView(): GearSlotPickFlowView {
        const rows = this.rows();
        const texts: Record<string, string> = {
            gearPickTitle: this._slot ? `選擇${GEAR_SLOT_NAMES[this._slot]}` : '',
            gearPickMessage: this._message,
        };
        const actives: Record<string, boolean> = {};
        const icons: Record<string, string | null> = {};
        for (let i = 0; i < GEAR_PICK_ROW_SLOTS; i++) {
            texts[`gearPickLabel${i}`] = rows[i] ? (rows[i].quality ? `${rows[i].quality}｜${rows[i].name}` : rows[i].name) : '';
            actives[`btnGearPick${i}`] = rows[i] !== undefined;
            icons[`btnGearPick${i}`] = gearIconPath(rows[i]?.gearId);
        }
        const equipped = this._slot !== null && hasEquippedInSlot(this._deps.records(), this._deps.generalUid(), this._slot);
        actives.btnGearUnequip = equipped && !this._bound();
        actives.gearPickPanel = this._slot !== null;
        const selected = this.selectedRow();
        texts.gearManageLabel = this._manage ? '管理：開' : '管理：關';
        texts.gearLockLabel = selected && this._isLocked(selected.gearUid) ? '解鎖' : '鎖定';
        texts.gearDecomposeLabel = '分解';
        actives.btnGearManage = this._slot !== null;
        actives.btnGearLock = selected !== null;
        actives.btnGearDecompose = selected !== null;
        actives.btnGearPickClose = this._slot !== null;
        texts.gearPickCloseLabel = '關閉';
        return { texts, actives, icons };
    }

    private _finish(result: GearEquipResult, okText: string): void {
        if (result.ok === true) {
            this.close();
            this._message = okText;
            return;
        }
        this._message = this._rejectText(result.reason);
        this._refreshRows();
    }

    private _rejectText(reason: GearEquipRejectReason): string {
        if (reason === 'BOUND') return this._text('ui.gear_bind.no_unequip');
        if (reason === 'OWNED_ELSEWHERE' && this._bound()) return this._text('ui.gear_bind.owned_elsewhere');
        if (reason === 'OLD_LOCKED') return this._text('ui.gear_bind.old_locked');
        return REJECT_TEXT[reason];
    }

    private _bound(): boolean {
        return this._deps.bound?.() === true;
    }

    private _text(key: GearBindTextKey): string {
        return this._textArgs(key);
    }

    private readonly _textArgs: TextArgs = (key, ...args) =>
        this._deps.text?.(key, GEAR_BIND_TEXT[key], ...args) ?? gearBindPlainText(key, ...args);

    private _isLocked(gearUid: string): boolean {
        return this._deps.records().find((record) => record.Inventory_ID === gearUid)?.isLocked === true;
    }

    private _refreshRows(): void {
        this._rows = this._slot === null ? [] : buildGearPickerRows(this._deps.records(), this._deps.generalUid(), this._slot);
    }
}

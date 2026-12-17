// @spec-source → 道具系統（付費免費道具）.md §道具背包 UI；PROG-2-12418 背包新畫面
/**
 * BagChooseController — 背包新畫面的流程（純邏輯，不依賴 cc）。
 *
 * - 一頁 8 格，點格子只是選中；能在背包裡用的道具（刷新券、安胎藥、延壽丹）金鈕寫「使用」，
 *   按下先確認一次；其他道具金鈕灰掉，說明「這個不能在背包裡用」。
 * - 延壽丹要先選武將（pickGeneral），選定後才進確認。
 * - 背包空了：顯示提示與「去商城」。
 * - 使用規則沿用 useItem／generalTargetUses，數量與規則不在這裡算。
 */
import { type ItemUseResult } from '../../core/systems/ItemUseFlow';
import { buildItemBagRows, type ItemBagRow } from '../../core/systems/ItemBagView';
import { ITEM_ADMISSION_TOKEN, ITEM_DIPLOMACY_LETTER, ITEM_FERTILITY, ITEM_JOB_CHANGE_ORDER, ITEM_LEGENDARY_MENTORING_TICKET, ITEM_LONGEVITY_PILL, ITEM_MERGE_TOKEN, ITEM_ORACLE_TOKEN, ITEM_PREMIUM_VITALITY_PILL, ITEM_REFRESH, ITEM_TRIAL_TICKET, ITEM_VITALITY_PILL, ITEM_WISH_SPEED_CARD, itemDefOf } from '../../core/systems/ItemDef';
import { itemCount, type PlayerInventory } from '../../core/systems/PlayerInventory';
import type { ItemBagGeneralTarget } from './ItemBagController';
import { itemIconPath } from './ItemIconArt';

export const BAG_TILE_SLOTS = 8;

/** 能在背包裡直接用的道具 */
export const BAG_USABLE_ITEMS: readonly string[] = [ITEM_REFRESH, ITEM_FERTILITY, ITEM_LONGEVITY_PILL];

/**
 * 不能在背包用的道具，說明要去哪用（只寫程式裡查得到實際用途的）。
 * 沒列的道具用通用說明；用途查不到的交給企劃補。
 */
const WHERE_TO_USE: Readonly<Record<string, { key: string; text: string }>> = {
    [ITEM_ORACLE_TOKEN]: { key: 'bagChoose.where.oracle', text: '到名士占卜時用' },
    [ITEM_ADMISSION_TOKEN]: { key: 'bagChoose.where.admission', text: '培育子嗣入學時用' },
    [ITEM_JOB_CHANGE_ORDER]: { key: 'bagChoose.where.job', text: '武將 20 歲轉職時用' },
    [ITEM_VITALITY_PILL]: { key: 'bagChoose.where.pill', text: '到培育畫面，對子嗣用' },
    [ITEM_PREMIUM_VITALITY_PILL]: { key: 'bagChoose.where.pill', text: '到培育畫面，對子嗣用' },
    [ITEM_TRIAL_TICKET]: { key: 'bagChoose.where.trial', text: '招募傭兵時用' },
    [ITEM_DIPLOMACY_LETTER]: { key: 'bagChoose.where.diplomacy', text: '送禮給他國時附上用' },
    [ITEM_MERGE_TOKEN]: { key: 'bagChoose.where.merge', text: '血統歸宗時用' },
    [ITEM_LEGENDARY_MENTORING_TICKET]: { key: 'bagChoose.where.mentoring', text: '請傳奇教官指導時用' },
    [ITEM_WISH_SPEED_CARD]: { key: 'bagChoose.where.wishSpeed', text: '到許願祭壇加速時用' },
};

export interface BagChooseView {
    /** 道具圖路徑（resources 不含副檔名）；key 是圖節點 id，沒有圖的道具不放 */
    icons: Record<string, string>;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface BagChooseDeps {
    inventory: () => PlayerInventory;
    useItem: (itemId: string, nowMs: number) => ItemUseResult;
    now: () => number;
    generalTargetUses?: Readonly<Record<string, (target: ItemBagGeneralTarget) => Promise<string>>>;
    pickGeneral?: (onPick: (target: ItemBagGeneralTarget) => void) => void;
    /** 許願祭壇有幾個可以領；沒給當 0 */
    wishReadyCount?: () => number;
    openWish?: () => void;
    translate?: (key: string, fallback: string, ...args: (string | number)[]) => string;
}

export class BagChooseController {
    private _page = 0;
    private _selectedId: string | null = null;
    private _confirming = false;
    private _target: ItemBagGeneralTarget | null = null;
    private _notice = '';
    private _busy = false;
    private _pickToken = 0;

    constructor(private readonly _deps: BagChooseDeps) {}

    private _t(key: string, fallback: string, ...args: (string | number)[]): string {
        const text = this._deps.translate ? this._deps.translate(key, fallback, ...args) : fallback;
        return text.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
    }

    open(): void {
        this._page = 0;
        this._notice = '';
        this._reset();
        this._selectedId = this._rows()[0]?.itemId ?? null;
    }

    get confirming(): boolean { return this._confirming; }
    get selectedId(): string | null { return this._selectedId; }
    get page(): number { return Math.min(this._page, this._pageCount() - 1); }

    private _rows(): ItemBagRow[] {
        return buildItemBagRows(this._deps.inventory(), { onlyOwned: true });
    }
    private _pageCount(): number { return Math.max(1, Math.ceil(this._rows().length / BAG_TILE_SLOTS)); }
    private _pageRows(): ItemBagRow[] { return this._rows().slice(this.page * BAG_TILE_SLOTS, this.page * BAG_TILE_SLOTS + BAG_TILE_SLOTS); }
    private _selected(): ItemBagRow | null {
        if (!this._selectedId) return null;
        const def = itemDefOf(this._selectedId);
        const count = itemCount(this._deps.inventory(), this._selectedId);
        return def && count > 0 ? { itemId: def.id, name: def.name, count, category: def.category, rarity: def.rarity } : null;
    }
    private _reset(): void {
        this._confirming = false;
        this._target = null;
        this._pickToken++;
    }

    turnPage(delta: number): void {
        const next = this.page + delta;
        if (this._busy || this._confirming || next < 0 || next >= this._pageCount()) return;
        this._page = next;
        this._selectedId = this._pageRows()[0]?.itemId ?? null;
        this._notice = '';
    }

    select(index: number): boolean {
        const row = this._pageRows()[index];
        if (!row || this._busy || this._confirming) return false;
        this._selectedId = row.itemId;
        this._notice = '';
        this._reset();
        return true;
    }

    private _usable(row: ItemBagRow | null): boolean {
        return !!row && BAG_USABLE_ITEMS.includes(row.itemId);
    }

    /** 金鈕「使用」：不能用的沒反應；延壽丹先選武將；其他直接進確認 */
    askUse(): boolean {
        const row = this._selected();
        if (!row || !this._usable(row) || this._busy || this._confirming) return false;
        this._notice = '';
        if (this._deps.generalTargetUses?.[row.itemId]) {
            const pick = this._deps.pickGeneral;
            if (!pick) return false;
            const token = ++this._pickToken;
            pick((target) => {
                if (token !== this._pickToken || this._selectedId !== row.itemId) return;
                this._target = target;
                this._confirming = true;
            });
            return true;
        }
        this._confirming = true;
        return true;
    }

    cancel(): void { this._reset(); }

    /** 確認視窗「用」：真的使用才回 true */
    async confirmUse(): Promise<boolean> {
        const row = this._selected();
        if (!this._confirming || !row || this._busy) return false;
        const target = this._target;
        this._reset();
        this._busy = true;
        try {
            const special = this._deps.generalTargetUses?.[row.itemId];
            if (special) {
                if (!target) return false;
                this._notice = await special(target);
                return true;
            }
            const result = this._deps.useItem(row.itemId, this._deps.now());
            if (result.ok === true) {
                this._notice = result.fertilityMultiplier !== undefined
                    ? this._t('bagChoose.fertilityUsed', '安胎藥服下，下一次結緣成功率大增')
                    : this._t('bagChoose.used', '用了{0}', row.name);
                return true;
            }
            this._notice = result.reason === 'ALREADY_ARMED'
                ? this._t('bagChoose.alreadyArmed', '安胎藥已經在生效，下一次結緣成功才會用掉')
                : result.reason === 'LACK'
                    ? this._t('bagChoose.lack', '{0}不夠了', row.name)
                    : this._t('bagChoose.cannot', '現在用不了這個');
            return false;
        } catch {
            this._notice = this._t('bagChoose.error', '用{0}時出了問題，請再試一次', row.name);
            return false;
        } finally {
            this._busy = false;
            if (this._selected() === null) this._selectedId = this._pageRows()[0]?.itemId ?? null;
        }
    }

    getView(): BagChooseView {
        const rows = this._pageRows();
        const sel = this._selected();
        const pages = this._pageCount();
        const empty = this._rows().length === 0;
        const ready = Math.max(0, this._deps.wishReadyCount?.() ?? 0);
        const icons: Record<string, string> = {};
        const iconOf = (nodeId: string, itemId: string | null): boolean => {
            const path = itemId ? itemIconPath(itemId) : null;
            if (path) icons[nodeId] = path;
            return !!path;
        };
        const texts: Record<string, string> = {
            bagTitle: this._t('bagChoose.title', '背包'),
            btnBagBackLabel: this._t('life.panel.backToLobby', '回大廳'),
            btnBagWishLabel: ready > 0 ? this._t('bagChoose.wishReady', '許願 有 {0} 個可以領', ready) : this._t('ui.portrait.hud.wish', '許願'),
            bagPager: pages > 1 ? this._t('ui.academy.shop.page', '第 {0}／{1} 頁', this.page + 1, pages) : '',
            btnBagPrevLabel: this._t('bagChoose.prev', '‹ 上一頁'),
            btnBagNextLabel: this._t('bagChoose.next', '下一頁 ›'),
            bagEmpty: empty ? this._t('bagChoose.empty', '背包空空的，先去商城逛逛') : '',
            btnBagShopLabel: this._t('bagChoose.toShop', '去商城'),
            bagDetailName: sel ? sel.name : '',
            bagDetailOwned: sel ? this._t('bagChoose.owned', '手上有 {0} 個', sel.count) : '',
            bagDetailHint: '',
            bagNotice: this._notice,
            bagUseLabel: '',
            bagConfirmTitle: '',
            bagConfirmText: '',
            btnBagNoLabel: this._t('bagChoose.no', '先不用'),
            btnBagYesLabel: this._t('bagChoose.yes', '用掉'),
        };
        const actives: Record<string, boolean> = {
            bagConfirm: this._confirming, bagEmpty: empty, btnBagShop: empty, bagDetail: !empty,
            bagDetailIconImg: iconOf('bagDetailIconImg', sel?.itemId ?? null), bagConfirmIconImg: iconOf('bagConfirmIconImg', sel?.itemId ?? null),
            btnBagPrev: pages > 1 && this.page > 0, btnBagNext: pages > 1 && this.page < pages - 1,
        };
        const enabled: Record<string, boolean> = { btnBagBack: !this._confirming, btnBagWish: !this._confirming, btnBagUse: false, btnBagNo: this._confirming, btnBagYes: this._confirming, btnBagShop: empty };
        for (let i = 0; i < BAG_TILE_SLOTS; i++) {
            const r = rows[i];
            actives[`btnBagTile${i}`] = !!r;
            actives[`bagTileSel${i}`] = !!r && r.itemId === this._selectedId;
            enabled[`btnBagTile${i}`] = !!r && !this._confirming && !this._busy;
            texts[`bagTileName${i}`] = r ? r.name : '';
            texts[`bagTileCount${i}`] = r ? `×${r.count}` : '';
            actives[`bagTileIcon${i}Img`] = iconOf(`bagTileIcon${i}Img`, r?.itemId ?? null);
        }
        if (sel) {
            const usable = this._usable(sel);
            texts.bagUseLabel = usable ? this._t('bagChoose.use', '使用') : this._t('bagChoose.cannotUse', '這裡不能用');
            enabled.btnBagUse = usable && !this._confirming && !this._busy;
            if (!usable) {
                const where = WHERE_TO_USE[sel.itemId];
                texts.bagDetailHint = where
                    ? this._t('bagChoose.hintWhere', '這個不能在背包裡用，{0}', this._t(where.key, where.text))
                    : this._t('bagChoose.hintOther', '這個不能在背包裡用，要到用得到的畫面才會用上');
            }
            else texts.bagDetailHint = sel.itemId === ITEM_LONGEVITY_PILL ? this._t('bagChoose.hintPick', '按使用後，先選一位武將') : this._t('bagChoose.hintUse', '按使用後會再問你一次');
            texts.bagConfirmTitle = this._t('bagChoose.confirmTitle', '用 1 個{0}？', sel.name);
            texts.bagConfirmText = this._target ? this._t('bagChoose.confirmFor', '給{0}用，用掉就沒了', this._target.name) : this._t('bagChoose.confirmText', '用掉就沒了');
        }
        return { icons, texts, actives, enabled };
    }

    /** 右上角「許願」 */
    openWish(): void {
        if (!this._confirming) this._deps.openWish?.();
    }
}

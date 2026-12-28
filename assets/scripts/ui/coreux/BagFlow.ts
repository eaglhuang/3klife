// @spec-source → 道具系統（付費免費道具）.md §道具背包 UI；背包新畫面（PROG-2-12430）
/**
 * BagFlow — 背包的流程（純 TS）：選頁籤、選一格、按使用、用前問一次；延壽丹先選武將。
 * 點格子只是選中；真的使用規則沿用 useItem／useOnGeneral，這裡不算數量與效果。
 * Unity 對照：Presenter，BagPage 是 View。
 */
import { buildItemBagRows, type ItemBagRow } from '../../core/systems/ItemBagView';
import type { ItemUseResult } from '../../core/systems/ItemUseFlow';
import { LONGEVITY_PILL_YEARS } from '../../core/systems/LongevityPill';
import { itemCount, type PlayerInventory } from '../../core/systems/PlayerInventory';
import type { TreasureCodexView } from '../../core/systems/TreasureCodex';
import type { CodexExtras } from './CodexTabsText';
import { treasureCodexEntryLabel } from './TreasureCodexText';
import { bagScreen, BAG_PICK_PER_PAGE, bagPerPage, type UxScreen } from './BagLayout';
import { BAG_TABS, BAG_USABLE_ITEMS, bagDetail, bagTab, bagTabLabels, bagTile, type BagGeneral, type BagView } from './BagModel';
import { bagText, type BagT } from './BagText';
import type { UxInsets } from './UxDraw';
import type { UxLookup } from './UxText';

export interface BagFlowHost {
    inventory: () => PlayerInventory;
    useItem: (itemId: string, nowMs: number) => ItemUseResult;
    now: () => number;
    /** 延壽丹這類要先選武將的道具：可以吃的武將清單與真正使用 */
    generals?: () => readonly BagGeneral[];
    useOnGeneral?: Readonly<Record<string, (target: { id: string; name: string }) => Promise<string>>>;
    /** 許願祭壇有幾個可以領；沒給當 0 */
    wishReady?: () => number;
    openWish: () => void;
    openShop: () => void;
    /** 寶物圖鑑（預覽開關開著才給）；沒給就沒有入口 */
    treasureCodex?: () => TreasureCodexView;
    /** 圖鑑的信物、裝備、名產分頁資料；和寶物圖鑑同一個預覽開關 */
    codexExtras?: () => CodexExtras;
    /** 第一年學府還沒開：入學令說明多一句 */
    academyNextYear?: () => boolean;
    lookup?: UxLookup;
}

export type BagNext = { kind: 'render' } | { kind: 'close'; after?: () => void } | { kind: 'none' };

export class BagFlow {
    private readonly _t: BagT;
    private _tab = 0;
    private _selected: string | null = null;
    private _notice = '';
    private _confirming = false;
    private _picking = false;
    private _who: string | null = null;
    private _whoPage = 0;
    private _perPage = 8;
    private _busy = false;

    constructor(private readonly _host: BagFlowHost) {
        this._t = bagText(_host.lookup);
        this._selected = this._rows()[0]?.itemId ?? null;
    }

    private _all(): ItemBagRow[] { return buildItemBagRows(this._host.inventory(), { onlyOwned: true }); }
    /** 能在背包直接用的排最前面（同組維持原順序），預設選第一個能用的 */
    private _rows(): ItemBagRow[] {
        const rows = bagTab(this._all(), this._tab);
        return [...rows.filter((r) => BAG_USABLE_ITEMS.includes(r.itemId)), ...rows.filter((r) => !BAG_USABLE_ITEMS.includes(r.itemId))];
    }
    private _row(): ItemBagRow | null {
        const rows = this._rows();
        return rows.find((r) => r.itemId === this._selected) ?? null;
    }
    private _usable(row: ItemBagRow | null): boolean { return !!row && BAG_USABLE_ITEMS.includes(row.itemId); }
    private _general(): BagGeneral | null { return this._host.generals?.().find((g) => g.id === this._who) ?? null; }

    public get modal(): 'confirm' | 'pick' | null { return this._confirming ? 'confirm' : this._picking ? 'pick' : null; }
    public get selectedId(): string | null { return this._selected; }
    public get tab(): number { return this._tab; }

    /** 目前要畫的內容；換螢幕方向時每頁格數會變，頁碼由選中那一格推出來，不會跳掉 */
    public view(perPage: number): BagView {
        const t = this._t;
        this._perPage = perPage;
        const rows = this._rows();
        if (!rows.some((r) => r.itemId === this._selected)) this._selected = rows[0]?.itemId ?? null;
        const index = Math.max(0, rows.findIndex((r) => r.itemId === this._selected));
        const pages = Math.max(1, Math.ceil(rows.length / perPage));
        const page = Math.min(pages - 1, Math.floor(index / perPage));
        const row = this._row();
        const ready = Math.max(0, this._host.wishReady?.() ?? 0);
        const detail = row ? bagDetail(row, this._notice, t, this._host.academyNextYear?.() === true) : null;
        const empty = rows.length === 0 ? { title: t('ui.bag.empty.title'), sub: t('ui.bag.empty.sub'), go: t('ui.bag.toShop') } : null;
        const view: BagView = {
            title: t('ui.bag.title'), sub: t('ui.bag.sub', String(this._all().length)),
            wish: ready > 0 ? t('ui.bag.wishReady', String(ready)) : t('ui.portrait.hud.wish'),
            tabs: bagTabLabels(t, this._tab),
            tiles: rows.slice(page * perPage, page * perPage + perPage).map((r) => bagTile(r, r.itemId === this._selected)),
            page, pages, empty, detail, pick: null, confirm: null,
        };
        const codex = BAG_TABS[this._tab] === '寶物' ? this._host.treasureCodex?.() : undefined;
        if (codex) view.codex = treasureCodexEntryLabel(codex, this._host.lookup);
        if (row && this._picking) {
            const all = this._host.generals?.() ?? [];
            const pages2 = Math.max(1, Math.ceil(all.length / BAG_PICK_PER_PAGE));
            this._whoPage = Math.min(this._whoPage, pages2 - 1);
            const who = this._general();
            view.pick = {
                title: t('ui.bag.pick.title', row.name), page: this._whoPage, pages: pages2, none: all.length === 0 ? t('ui.bag.pick.none') : '',
                people: all.slice(this._whoPage * BAG_PICK_PER_PAGE, (this._whoPage + 1) * BAG_PICK_PER_PAGE).map((g) => ({ id: g.id, name: g.name, age: t('ui.bag.pick.age', String(g.age)), on: g.id === this._who })),
                go: who ? { label: t('ui.bag.pick.go', who.name), sub: t('ui.bag.pick.goSub', String(LONGEVITY_PILL_YEARS), row.name) } : null,
            };
        }
        if (row && this._confirming) {
            view.confirm = { title: t('ui.bag.confirm.title', row.name), lines: [t('ui.bag.confirm.line')], no: t('ui.bag.confirm.no'), yes: t('ui.bag.confirm.yes') };
        }
        return view;
    }

    public draw(width: number, height: number, insets?: UxInsets): UxScreen {
        return bagScreen(width, height, this.view(bagPerPage(width, height, insets)), this._t, insets);
    }

    public async act(action: string): Promise<BagNext> {
        if (this._busy) return { kind: 'none' };
        const [verb, arg] = action.split(':');
        if (this._confirming) return this._actConfirm(verb);
        if (this._picking) return this._actPick(verb, arg);
        switch (verb) {
            case 'back': return { kind: 'close' };
            case 'wish': return { kind: 'close', after: () => this._host.openWish() };
            case 'shop': return { kind: 'close', after: () => this._host.openShop() };
            case 'tab':
                this._tab = Math.max(0, Math.min(BAG_TABS.length - 1, Number(arg)));
                this._selected = this._rows()[0]?.itemId ?? null;
                this._notice = '';
                break;
            case 'pick': this._selected = arg; this._notice = ''; break;
            case 'page': {
                const rows = this._rows();
                const pages = Math.max(1, Math.ceil(rows.length / this._perPage));
                const now = Math.floor(Math.max(0, rows.findIndex((r) => r.itemId === this._selected)) / this._perPage);
                const next = Math.max(0, Math.min(pages - 1, now + Number(arg)));
                this._selected = rows[next * this._perPage]?.itemId ?? this._selected;
                this._notice = '';
                break;
            }
            case 'use': this._askUse(); break;
            default: return { kind: 'none' };
        }
        return { kind: 'render' };
    }

    private _askUse(): void {
        const row = this._row();
        if (!row || !this._usable(row)) return;
        this._notice = '';
        if (this._host.useOnGeneral?.[row.itemId]) {
            this._who = null;
            this._whoPage = 0;
            this._picking = true;
        } else this._confirming = true;
    }

    private async _actPick(verb: string, arg: string): Promise<BagNext> {
        switch (verb) {
            case 'no': this._picking = false; this._who = null; break;
            case 'who': this._who = arg; break;
            case 'page': this._whoPage = Math.max(0, this._whoPage + Number(arg)); break;
            case 'go': {
                const row = this._row();
                const who = this._general();
                const use = row ? this._host.useOnGeneral?.[row.itemId] : undefined;
                if (!row || !who || !use) return { kind: 'none' };
                this._picking = false;
                this._busy = true;
                try {
                    this._notice = await use({ id: who.id, name: who.name });
                } catch {
                    this._notice = this._t('ui.bag.res.error', row.name);
                } finally {
                    this._busy = false;
                }
                break;
            }
            default: return { kind: 'none' };
        }
        return { kind: 'render' };
    }

    private async _actConfirm(verb: string): Promise<BagNext> {
        if (verb === 'no') { this._confirming = false; return { kind: 'render' }; }
        if (verb !== 'yes') return { kind: 'none' };
        const row = this._row();
        this._confirming = false;
        if (!row) return { kind: 'render' };
        this._busy = true;
        try {
            const result = this._host.useItem(row.itemId, this._host.now());
            const t = this._t;
            if (result.ok === true) this._notice = result.fertilityMultiplier !== undefined ? t('ui.bag.res.fertility') : t('ui.bag.res.used', row.name);
            else this._notice = result.reason === 'ALREADY_ARMED' ? t('ui.bag.res.armed') : result.reason === 'LACK' ? t('ui.bag.res.lack', row.name) : t('ui.bag.res.cannot');
        } catch {
            this._notice = this._t('ui.bag.res.error', row.name);
        } finally {
            this._busy = false;
        }
        return { kind: 'render' };
    }

    /** 測試與預覽用：手上這個道具還剩幾個 */
    public count(itemId: string): number { return itemCount(this._host.inventory(), itemId); }
}

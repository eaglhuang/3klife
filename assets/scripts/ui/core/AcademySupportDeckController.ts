// @spec-source → 學府培育畫面對齊設計稿第 2 頁；教官系統（支援卡）規格書 §A；PROG-2-11337
/**
 * AcademySupportDeckController — 支援卡編組畫面的狀態與操作（不依賴 cc，畫面能力由宿主注入）
 *
 * 呼叫端用 open() 交進可選卡與目前編組；按「確定編組」才把結果經 onConfirm 交回，按「返回」不改任何東西。
 * 清單只有固定數量的列節點，捲動時由 handleScroll() 換資料並搬位置。
 */
import type { MentorDeck } from '../../core/systems/MentorDeck';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';
import {
    academySupportDeckView,
    filterSupportCards,
    normalizeSupportDeck,
    placeSupportCard,
    SUPPORT_DECK_FILTERS,
    SUPPORT_DECK_FRIEND_SLOT,
    SUPPORT_DECK_POOL,
    SUPPORT_DECK_ROW_HEIGHT,
    SUPPORT_DECK_SLOT_COUNT,
    supportDeckFirstRow,
    supportDeckRowCenterY,
    supportDeckRowSlots,
    supportDeckText,
    type SupportDeckCard,
    type SupportDeckFilter,
    type SupportDeckViewModel,
} from './AcademySupportDeckView';

export interface SupportDeckButtonBinding {
    buttonId: string;
    handler: () => void;
}

export interface SupportDeckHostLike {
    node: { active: boolean };
}

/** 捲動清單的畫面能力（Cocos 實作見 AcademySupportDeckList） */
export interface SupportDeckListLike {
    setContentHeight(height: number): void;
    placeRow(poolIndex: number, centerY: number): void;
    scrollOffsetY(): number;
    scrollToTop(): void;
}

export interface SupportDeckDeps<H extends SupportDeckHostLike> {
    mountHost(bindings: SupportDeckButtonBinding[]): Promise<H>;
    /** 建立清單能力；onScroll 要在捲動時呼叫 */
    createList(host: H, onScroll: () => void): SupportDeckListLike | null;
    apply(host: H, view: AcademyFlowViewState): void;
    lookup(): AcademyFlowTextLookup;
    bringToFront(host: H): void;
    toast(message: string): void;
}

export interface SupportDeckOpenRequest {
    cards: readonly SupportDeckCard[];
    deck: MentorDeck;
    usableSlots: number;
    /** 修業中進入時為唯讀 */
    readOnly?: boolean;
    onConfirm?: (deck: MentorDeck) => void;
    onClose?: () => void;
}

export class AcademySupportDeckController<H extends SupportDeckHostLike> {
    private _host: H | null = null;
    private _list: SupportDeckListLike | null = null;
    private _request: SupportDeckOpenRequest | null = null;
    private _vm: SupportDeckViewModel | null = null;

    constructor(private readonly _deps: SupportDeckDeps<H>) {}

    public get host(): H | null {
        return this._host;
    }

    public get viewModel(): Readonly<SupportDeckViewModel> | null {
        return this._vm;
    }

    public async mount(): Promise<void> {
        const indexed = (count: number, prefix: string, run: (i: number) => void): SupportDeckButtonBinding[] =>
            Array.from({ length: count }, (_, i) => ({ buttonId: `${prefix}${i}`, handler: () => run(i) }));
        this._host = await this._deps.mountHost([
            { buttonId: 'btnDeckBack', handler: () => this.close() },
            { buttonId: 'btnDeckConfirm', handler: () => this.confirm() },
            { buttonId: 'btnDeckRemove', handler: () => this.removeSelected() },
            ...SUPPORT_DECK_FILTERS.map((filter) => ({
                buttonId: `btnDeckFilter${filter.charAt(0).toUpperCase()}${filter.slice(1)}`,
                handler: () => this.setFilter(filter),
            })),
            ...indexed(SUPPORT_DECK_SLOT_COUNT, 'btnDeckSlot', (i) => this.selectSlot(i)),
            ...indexed(SUPPORT_DECK_POOL, 'btnDeckRow', (k) => this.selectRow(k)),
            ...indexed(SUPPORT_DECK_POOL, 'btnDeckAdd', (k) => this.addRow(k)),
        ]);
        this._host.node.active = false;
        this._list = this._deps.createList(this._host, () => this.handleScroll());
    }

    public open(request: SupportDeckOpenRequest): void {
        const host = this._host;
        if (!host) return;
        const deck = normalizeSupportDeck(request.deck, request.cards, request.usableSlots);
        this._request = request;
        this._vm = {
            cards: request.cards,
            deck,
            usableSlots: request.usableSlots,
            activeSlot: 0,
            selectedUid: deck[0] ?? request.cards[0]?.uid ?? null,
            filter: 'all',
            readOnly: request.readOnly ?? false,
            firstRow: 0,
        };
        host.node.active = true;
        this._deps.bringToFront(host);
        this._resetList();
    }

    public close(): void {
        const request = this._request;
        if (this._host) this._host.node.active = false;
        this._request = null;
        this._vm = null;
        request?.onClose?.();
    }

    public confirm(): void {
        const vm = this._vm;
        if (!vm || vm.readOnly || vm.deck.every((uid) => uid === null)) return;
        this._request?.onConfirm?.([...vm.deck]);
        this.close();
    }

    public selectSlot(slot: number): void {
        const vm = this._vm;
        if (!vm || slot === SUPPORT_DECK_FRIEND_SLOT || slot < 0 || slot >= vm.usableSlots) return;
        this._vm = { ...vm, activeSlot: slot, selectedUid: vm.deck[slot] ?? vm.selectedUid };
        this.refresh();
    }

    public setFilter(filter: SupportDeckFilter): void {
        if (!this._vm) return;
        this._vm = { ...this._vm, filter, firstRow: 0 };
        this._resetList();
    }

    /** 點清單列：只看詳細，不改編組 */
    public selectRow(poolIndex: number): void {
        const card = this._rowCard(poolIndex);
        if (!this._vm || !card) return;
        this._vm = { ...this._vm, selectedUid: card.uid };
        this.refresh();
    }

    public addRow(poolIndex: number): void {
        const vm = this._vm;
        const card = this._rowCard(poolIndex);
        if (!vm || !card || vm.readOnly) return;
        const placed = placeSupportCard(vm.deck, card.uid, vm.usableSlots, vm.activeSlot);
        if (placed.slot < 0) {
            this._deps.toast(supportDeckText(this._deps.lookup(), 'full'));
            return;
        }
        this._vm = { ...vm, deck: placed.deck, activeSlot: placed.slot, selectedUid: card.uid };
        this.refresh();
    }

    public removeSelected(): void {
        const vm = this._vm;
        if (!vm || vm.readOnly || !vm.selectedUid) return;
        const slot = vm.deck.indexOf(vm.selectedUid);
        if (slot < 0) return;
        this._vm = { ...vm, deck: vm.deck.map((uid, i) => (i === slot ? null : uid)), activeSlot: slot };
        this.refresh();
    }

    /** 捲動中：視窗第一筆沒變就不重畫 */
    public handleScroll(): void {
        const vm = this._vm;
        if (!vm || !this._list) return;
        const firstRow = supportDeckFirstRow(filterSupportCards(vm.cards, vm.filter).length, this._list.scrollOffsetY());
        if (firstRow === vm.firstRow) return;
        this._vm = { ...vm, firstRow };
        this.refresh();
    }

    public refresh(): void {
        const vm = this._vm;
        if (!vm || !this._host) return;
        this._deps.apply(this._host, academySupportDeckView(vm, this._deps.lookup()));
        const total = filterSupportCards(vm.cards, vm.filter).length;
        supportDeckRowSlots(total, vm.firstRow).forEach((index, k) => {
            if (index >= 0) this._list?.placeRow(k, supportDeckRowCenterY(index));
        });
    }

    private _resetList(): void {
        const vm = this._vm;
        if (!vm) return;
        this._list?.setContentHeight(filterSupportCards(vm.cards, vm.filter).length * SUPPORT_DECK_ROW_HEIGHT);
        this._list?.scrollToTop();
        this.refresh();
    }

    private _rowCard(poolIndex: number): SupportDeckCard | undefined {
        const vm = this._vm;
        if (!vm) return undefined;
        const list = filterSupportCards(vm.cards, vm.filter);
        return list[supportDeckRowSlots(list.length, vm.firstRow)[poolIndex] ?? -1];
    }
}

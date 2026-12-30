// @spec-source → 學府怪答案與童言圖鑑規格書 shard-a §4 童言圖鑑（COL：collection.childWhimsy）；PROG-2-11602
/**
 * AcademyWhimsyCollectionListController — 學府童言圖鑑清單（純邏輯，不依賴 cc）
 *
 * - 未解鎖條目顯示問號（ui.academy_whimsy.locked），已解鎖顯示題目原文。
 * - 物件池精神：一次只產出一頁（ACADEMY_WHIMSY_PAGE_SIZE 筆），翻頁時才重算。
 * - 文案全走 i18n（t 由呼叫端注入）；題目原文來自 academy-whimsy-config.json。
 * - 只提供 API，尚未掛到任何畫面；接線時由畫面層讀 getView 的結果。
 */
import type { CollectionDefV1, CollectionStateV1 } from '../../shared/collection/CollectionRules';
import { unlockedEntries } from '../../shared/collection/CollectionRules';

export const ACADEMY_WHIMSY_PAGE_SIZE = 6;

/** 清單需要的題目欄位（童言題庫的子集） */
export interface AcademyWhimsyListEntry {
    readonly id: string;
    readonly category: string;
    readonly paper: string;
}

export interface AcademyWhimsyRow {
    entryId: string;
    category: string;
    categoryLabel: string;
    unlocked: boolean;
    text: string;
}

export interface AcademyWhimsyListView {
    open: boolean;
    title: string;
    progressText: string;
    pageText: string;
    /** 0 起算 */
    page: number;
    pageCount: number;
    rows: AcademyWhimsyRow[];
}

export class AcademyWhimsyCollectionListController {
    private _def: CollectionDefV1 | null = null;
    private _state: CollectionStateV1 = { unlocked: {}, claimed: {} };
    private _subject: string | null = null;
    private _entries: readonly AcademyWhimsyListEntry[] = [];
    private _page = 0;

    public open(
        def: CollectionDefV1,
        state: CollectionStateV1,
        subject: string,
        entries: readonly AcademyWhimsyListEntry[],
    ): void {
        this._def = def;
        this._state = state;
        this._subject = subject;
        this._entries = entries;
        this._page = 0;
    }

    public close(): void {
        this._def = null;
        this._entries = [];
        this._page = 0;
    }

    public setPage(page: number): void {
        const last = Math.max(0, this.pageCount() - 1);
        this._page = Math.min(last, Math.max(0, Math.floor(page)));
    }

    public getView(t: (key: string, ...args: string[]) => string): AcademyWhimsyListView {
        const total = this._entries.length;
        const pageCount = Math.max(1, Math.ceil(total / ACADEMY_WHIMSY_PAGE_SIZE));
        if (!this._def || this._subject === null) {
            return {
                open: false,
                title: '',
                progressText: '',
                pageText: '',
                page: 0,
                pageCount,
                rows: [],
            };
        }

        const unlocked = new Set(unlockedEntries(this._state, this._def, this._subject));
        const start = this._page * ACADEMY_WHIMSY_PAGE_SIZE;
        const rows: AcademyWhimsyRow[] = this._entries
            .slice(start, start + ACADEMY_WHIMSY_PAGE_SIZE)
            .map((e) => {
                const isUnlocked = unlocked.has(e.id);
                return {
                    entryId: e.id,
                    category: e.category,
                    categoryLabel: t(`ui.academy_whimsy.category.${e.category}`),
                    unlocked: isUnlocked,
                    text: isUnlocked ? e.paper : t('ui.academy_whimsy.locked'),
                };
            });

        return {
            open: true,
            title: t('ui.academy_whimsy.title'),
            progressText: t('ui.academy_whimsy.progress', String(this._entries.filter((e) => unlocked.has(e.id)).length), String(total)),
            pageText: t('ui.academy_whimsy.page', String(this._page + 1), String(pageCount)),
            page: this._page,
            pageCount,
            rows,
        };
    }

    private pageCount(): number {
        return Math.max(1, Math.ceil(this._entries.length / ACADEMY_WHIMSY_PAGE_SIZE));
    }
}

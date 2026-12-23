// @spec-source → 教官卡圖鑑（PROG-2-12645）
/**
 * AlbumFlow — 教官卡圖鑑的流程（純 TS）：篩選（同一顆再點取消）、捲動、開詳情與說明。
 * 唯讀：只讀 InstructorAlbumSource，不寫任何存檔。
 * Unity 對照：Presenter，AlbumPage 是 View。
 */
import {
    ALBUM_NO_FILTER, albumProgress, albumRarities, buildAlbumCards, filterAlbumCards,
    type AlbumCard, type AlbumData, type AlbumDim, type AlbumFilter, type InstructorAlbumSource,
} from '../../core/gacha/InstructorAlbumModel';
import { INSTRUCTOR_RARITY_ORDER, type InstructorRarity } from '../../core/gacha/InstructorCardCatalog';
import { albumGeom, albumMaxScrollRow, albumScreen, type AlbumCardView, type AlbumGeom, type AlbumOverlay } from './AlbumLayout';
import { albumText, type AlbumT } from './AlbumText';
import type { UxScreen } from './BagLayout';
import type { UxInsets } from './UxDraw';
import type { UxLookup } from './UxText';

export interface AlbumFlowHost {
    data: AlbumData;
    source: InstructorAlbumSource;
    lookup?: UxLookup;
    /** 測試資料模式（畫面標明） */
    demo?: boolean;
}

export type AlbumNext = 'render' | 'close' | 'none' | 'support';

export class AlbumFlow {
    private readonly _t: AlbumT;
    private _filter: AlbumFilter = { ...ALBUM_NO_FILTER };
    private _scrollRow = 0;
    private _overlay: { kind: 'help' } | { kind: 'detail'; cardId: string } | null = null;
    private _size = { width: 390, height: 844, insets: undefined as UxInsets | undefined };

    constructor(private readonly _host: AlbumFlowHost) {
        this._t = albumText(_host.lookup);
    }

    public get scrollRow(): number { return this._scrollRow; }
    public get filter(): AlbumFilter { return this._filter; }
    public get overlayKind(): 'help' | 'detail' | null { return this._overlay?.kind ?? null; }

    private _all(): AlbumCard[] { return buildAlbumCards(this._host.data, this._host.source); }

    /** 目前尺寸的版面（拖曳換算用） */
    public geom(): AlbumGeom { return albumGeom(this._size.width, this._size.height, this._size.insets); }

    /** 目前篩選下最多能捲到第幾列 */
    public maxScrollRow(): number { return albumMaxScrollRow(this._view().cards.length, this.geom()); }

    private _label(c: AlbumCard): string {
        const found = this._host.lookup?.(c.nameKey);
        return found && found !== c.nameKey ? found : c.name;
    }

    private _view(): { cards: AlbumCardView[]; all: AlbumCard[] } {
        const all = this._all();
        const cards = filterAlbumCards(all, this._filter).map((c): AlbumCardView => ({ ...c, label: this._label(c) }));
        return { cards, all };
    }

    public draw(width: number, height: number, insets?: UxInsets): UxScreen {
        this._size = { width, height, insets };
        const { cards, all } = this._view();
        const max = albumMaxScrollRow(cards.length, albumGeom(width, height, insets));
        this._scrollRow = Math.max(0, Math.min(max, this._scrollRow));
        const prog = albumProgress(all);
        let overlay: AlbumOverlay | null = null;
        if (this._overlay?.kind === 'help') overlay = { kind: 'help' };
        else if (this._overlay?.kind === 'detail') {
            const id = this._overlay.cardId;
            const hit = all.find((c) => c.cardId === id);
            if (hit) overlay = { kind: 'detail', card: { ...hit, label: this._label(hit) } };
        }
        return albumScreen(width, height, {
            cards,
            ownedCount: prog.owned,
            totalCount: prog.total,
            shards: this._host.source.shards(),
            filter: this._filter,
            rarities: albumRarities(all, INSTRUCTOR_RARITY_ORDER),
            scrollRow: this._scrollRow,
            overlay,
            demo: this._host.demo,
        }, this._t, insets);
    }

    /** 拖曳捲動：直接到某一列，夾在範圍內；有詳情或說明時不動 */
    public scrollTo(row: number): AlbumNext {
        if (this._overlay) return 'none';
        const next = Math.max(0, Math.min(this.maxScrollRow(), Math.round(row)));
        if (next === this._scrollRow) return 'none';
        this._scrollRow = next;
        return 'render';
    }

    private _scrollBy(rows: number): AlbumNext {
        const { cards } = this._view();
        const g = albumGeom(this._size.width, this._size.height, this._size.insets);
        const next = Math.max(0, Math.min(albumMaxScrollRow(cards.length, g), this._scrollRow + rows));
        if (next === this._scrollRow) return 'none';
        this._scrollRow = next;
        return 'render';
    }

    public act(action: string): AlbumNext {
        if (this._overlay) {
            if (action === 'overlayClose') { this._overlay = null; return 'render'; }
            return 'none';
        }
        if (action === 'back') return 'close';
        if (action === 'support') return 'support';
        if (action === 'help') { this._overlay = { kind: 'help' }; return 'render'; }
        if (action.startsWith('card:')) { this._overlay = { kind: 'detail', cardId: action.slice(5) }; return 'render'; }
        if (action.startsWith('fr:')) {
            const r = action.slice(3) as InstructorRarity;
            this._filter = { ...this._filter, rarity: this._filter.rarity === r ? null : r };
        } else if (action.startsWith('fd:')) {
            const d = action.slice(3) as AlbumDim;
            this._filter = { ...this._filter, dim: this._filter.dim === d ? null : d };
        } else if (action.startsWith('fo:')) {
            const o = action.slice(3) as 'have' | 'none';
            this._filter = { ...this._filter, owned: this._filter.owned === o ? null : o };
        } else if (action.startsWith('page:')) {
            const g = albumGeom(this._size.width, this._size.height, this._size.insets);
            return this._scrollBy(Number(action.slice(5)) * g.rows);
        } else if (action.startsWith('scroll:')) {
            return this._scrollBy(Number(action.slice(7)));
        } else return 'none';
        this._scrollRow = 0;
        return 'render';
    }
}

/**
 * HonorWallCollectionController — 歷年榮譽牆 COL（第 9 套收藏/圖鑑框架）分頁控制器（純邏輯，不依賴 cc）
 *
 * 對應規格：docs/遊戲規格文件/系統規格書/歷年榮譽牆系統規格書.md (PROG-2-10284)
 * 職責：
 *   - 掛載於收藏/圖鑑 COL 分頁下，提供歷年名門榜卡片清單（首年開局即置頂「今年進行中」預覽卡片）
 *   - badgeUnlocked 一律透過注入之獎勵框架查詢鍵（badgeNameResolver）取得名稱與進度，不自建發獎或第二份徽章清單
 *   - 輸出之 texts / actives 與 honor-wall-panel-main.json 節點 id 對齊
 */
import {
    getHonorWallDisplayList,
    type HonorWallSaveSlice,
    type HonorWallYearRecord,
} from '../../core/systems/HonorWallModel';

export const HONOR_WALL_PAGE_SIZE = 4;

export interface HonorWallCollectionProgress {
    recordedYears: number;
    unlockedBadges: number;
}

export interface HonorWallCollectionView {
    open: boolean;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    selectedYear: number | null;
    progress: HonorWallCollectionProgress;
}

export class HonorWallCollectionController {
    private _slice: HonorWallSaveSlice = { honorWallRecords: [], currentYearSnapshot: null };
    private _currentYear = 1;
    private _selectedYear: number | null = null;
    private _open = false;
    private _badgeNameResolver: (badgeId: string) => string = (id) => id;

    public open(
        slice: HonorWallSaveSlice,
        currentYear: number,
        badgeNameResolver?: (badgeId: string) => string,
    ): void {
        this._slice = slice;
        this._currentYear = Math.max(1, currentYear);
        if (badgeNameResolver) {
            this._badgeNameResolver = badgeNameResolver;
        }
        const list = getHonorWallDisplayList(this._slice, this._currentYear);
        this._selectedYear = list[0]?.year ?? null;
        this._open = true;
    }

    public close(): void {
        this._open = false;
        this._selectedYear = null;
    }

    public selectYear(year: number): void {
        const list = getHonorWallDisplayList(this._slice, this._currentYear);
        if (list.some((item) => item.year === year)) {
            this._selectedYear = year;
        }
    }

    public progress(): HonorWallCollectionProgress {
        const badgeSet = new Set<string>();
        for (const rec of this._slice.honorWallRecords) {
            if (rec.badgeUnlocked) badgeSet.add(rec.badgeUnlocked);
        }
        return {
            recordedYears: this._slice.honorWallRecords.length,
            unlockedBadges: badgeSet.size,
        };
    }

    public getView(t: (key: string, ...args: string[]) => string): HonorWallCollectionView {
        const prog = this.progress();
        if (!this._open) {
            return {
                open: false,
                texts: {},
                actives: {},
                selectedYear: null,
                progress: prog,
            };
        }

        const list = getHonorWallDisplayList(this._slice, this._currentYear);
        const visible = list.slice(0, HONOR_WALL_PAGE_SIZE);
        const selected: HonorWallYearRecord | undefined =
            list.find((r) => r.year === this._selectedYear) ?? list[0];

        const texts: Record<string, string> = {
            titleLabel: t('ui.honor_wall.title'),
            emptyNotice: this._slice.honorWallRecords.length === 0 ? t('ui.honor_wall.empty') : '',
            detailHeader: selected
                ? selected.isPreview
                    ? t('ui.honor_wall.current_year_preview', String(selected.year), String(selected.playerRank), String(selected.playerScore))
                    : t('ui.honor_wall.year_row', String(selected.year), String(selected.playerRank), String(selected.playerScore))
                : '',
            topThreeHeader: t('ui.honor_wall.top_three_label'),
            topThreeBody: selected && selected.topThree.length > 0
                ? selected.topThree.map((e) => `#${e.rank} ${e.familyName} (${e.score})`).join(' ｜ ')
                : '-',
            speechSummary: selected?.speechSummaryKey
                ? t('ui.honor_wall.speech_summary', t(selected.speechSummaryKey))
                : '',
            badgeLabel: selected?.badgeUnlocked
                ? t('ui.honor_wall.badge_label', this._badgeNameResolver(selected.badgeUnlocked))
                : '',
        };

        const actives: Record<string, boolean> = {
            emptyNotice: this._slice.honorWallRecords.length === 0,
            speechSummary: Boolean(selected?.speechSummaryKey),
            badgeLabel: Boolean(selected?.badgeUnlocked),
        };

        for (let i = 0; i < HONOR_WALL_PAGE_SIZE; i++) {
            const rec = visible[i];
            actives[`yearCard${i}`] = Boolean(rec);
            texts[`yearCard${i}Label`] = rec
                ? rec.isPreview
                    ? t('ui.honor_wall.current_year_preview', String(rec.year), String(rec.playerRank), String(rec.playerScore))
                    : t('ui.honor_wall.year_row', String(rec.year), String(rec.playerRank), String(rec.playerScore))
                : '';
        }

        return {
            open: true,
            texts,
            actives,
            selectedYear: selected?.year ?? null,
            progress: prog,
        };
    }
}

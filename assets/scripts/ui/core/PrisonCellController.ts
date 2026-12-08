/**
 * PrisonCellController — 監獄列表與探望的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 列出 session.prison.prisoners 的關押中俘虜（資料列見 PrisonCell.buildPrisonCellRows），每頁 PAGE_SIZE 位
 *   - 每列的「探望」按鈕：選中該人並回傳一句台詞，同時放進 notice
 *   - getView() 產出畫面節點 id → 文字／顯示／可按 的對照表（畫面層只套用，不判斷）
 *   - 大廳入口 entryView()：有俘虜才顯示，並標出人數
 *   - 沒有招降、釋放按鈕：規格未定，不在此實作（按鈕位置預留，不顯示）
 */
import {
    buildPrisonCellRows,
    PRISON_TEXT,
    pickVisitLine,
    type PrisonCellRow,
    type PrisonEntryWithOptionalFields,
} from '../../core/systems/PrisonCell';
import type { PrisonState } from '../../core/systems/PrisonerOfWar';

export const PRISON_PAGE_SIZE = 6;

export interface PrisonCellDeps {
    /** 選填：語系查詢（i18n key → 譯文）；未給或查無則用 zh-TW 基底字串 */
    readonly translate?: (key: string) => string | undefined;
    session: {
        readonly prison: PrisonState;
        /** 與 GameSession.gameTime 同一座標；PrisonEntry.imprisonedSeason 亦為此季數 */
        readonly gameTime: { readonly totalSeasonsElapsed: number };
    };
}

export interface PrisonCellView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export class PrisonCellController {
    private _selectedUid: string | null = null;
    private _page = 0;
    private _notice = '';

    constructor(private readonly _deps: PrisonCellDeps) {}

    private get _unknownLabel(): string {
        return this._deps.translate?.('prison.unknown') || PRISON_TEXT.unknown;
    }

    private get _now(): number {
        return this._deps.session.gameTime.totalSeasonsElapsed;
    }

    private get _entries(): PrisonEntryWithOptionalFields[] {
        return this._deps.session.prison.prisoners as PrisonEntryWithOptionalFields[];
    }

    rows(): PrisonCellRow[] {
        return buildPrisonCellRows(this._entries, this._now);
    }

    count(): number {
        return this._entries.length;
    }

    pageCount(): number {
        return Math.max(1, Math.ceil(this.count() / PRISON_PAGE_SIZE));
    }

    get page(): number {
        return Math.min(this._page, this.pageCount() - 1);
    }

    /** 換頁；超出範圍就停在邊界 */
    turnPage(step: number): void {
        this._page = Math.min(Math.max(this.page + step, 0), this.pageCount() - 1);
    }

    /** 目前頁的資料列（最多 PAGE_SIZE 位） */
    pageRows(): PrisonCellRow[] {
        const start = this.page * PRISON_PAGE_SIZE;
        return this.rows().slice(start, start + PRISON_PAGE_SIZE);
    }

    get selectedUid(): string | null {
        const rows = this.rows();
        if (rows.some((r) => r.targetUid === this._selectedUid)) return this._selectedUid;
        return rows[0]?.targetUid ?? null;
    }

    select(targetUid: string): boolean {
        if (!this.rows().some((r) => r.targetUid === targetUid)) return false;
        this._selectedUid = targetUid;
        return true;
    }

    /** 探望選中的俘虜；沒有人可探望回 null */
    visit(): string | null {
        const uid = this.selectedUid;
        if (!uid) return null;
        const line = pickVisitLine(uid, this._now);
        const name = this.rows().find((r) => r.targetUid === uid)?.targetName ?? '';
        this._notice = `${name}：${line}`;
        return line;
    }

    /** 列上的「探望」：先選中該人再探望 */
    visitRow(targetUid: string): string | null {
        if (!this.select(targetUid)) return null;
        return this.visit();
    }

    /** 大廳入口：沒有俘虜就隱藏；標出人數 */
    entryView(): { visible: boolean; label: string } {
        const n = this.count();
        return { visible: n > 0, label: `${PRISON_TEXT.entry}（${n}）` };
    }

    getView(): PrisonCellView {
        const rows = this.pageRows();
        const texts: Record<string, string> = {
            prisonTitle: PRISON_TEXT.title,
            prisonCount: fill(PRISON_TEXT.countLine, { n: this.count() }),
            prisonPager: fill(PRISON_TEXT.pageLine, { page: this.page + 1, total: this.pageCount() }),
            prisonEmptyHint: this.count() === 0 ? PRISON_TEXT.empty : '',
            prisonNotice: this._notice,
            prisonPrevLabel: PRISON_TEXT.prev,
            prisonNextLabel: PRISON_TEXT.next,
            closePrisonLabel: PRISON_TEXT.close,
        };
        const actives: Record<string, boolean> = {
            prisonEmptyHint: this.count() === 0,
        };
        const enabled: Record<string, boolean> = {
            btnPrisonPrev: this.page > 0,
            btnPrisonNext: this.page < this.pageCount() - 1,
        };
        for (let i = 0; i < PRISON_PAGE_SIZE; i++) {
            const row = rows[i];
            actives[`prisonRow${i}`] = row !== undefined;
            enabled[`btnPrisonVisit${i}`] = row !== undefined;
            texts[`prisonVisitLabel${i}`] = PRISON_TEXT.visit;
            texts[`prisonRowName${i}`] = row?.targetName ?? '';
            texts[`prisonRowHeld${i}`] = row
                ? fill(PRISON_TEXT.heldLine, { v: row.seasonsHeld === null ? this._unknownLabel : `${row.seasonsHeld} ${PRISON_TEXT.seasonUnit}` })
                : '';
            texts[`prisonRowFaction${i}`] = row
                ? fill(PRISON_TEXT.factionLine, { v: row.factionLabel ?? this._unknownLabel })
                : '';
        }
        return { texts, actives, enabled };
    }
}

/**
 * PrisonCellController — 監獄列表與探望的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 列出 session.prison.prisoners 的關押中俘虜（資料列見 PrisonCell.buildPrisonCellRows）
 *   - 選一位後可「探望」，回傳一句台詞
 *   - 沒有招降、釋放按鈕：規格未定，不在此實作
 *
 * 畫面層（監獄 screen）只呼叫 rows() / select() / visit()，再依回傳值刷新。
 */
import { buildPrisonCellRows, pickVisitLine, type PrisonCellRow } from '../../core/systems/PrisonCell';
import type { PrisonState } from '../../core/systems/PrisonerOfWar';

export interface PrisonCellDeps {
    session: {
        readonly prison: PrisonState;
        /** 目前累計季數（與 PrisonEntry.imprisonedSeason 同一座標） */
        readonly totalSeasonsElapsed: number;
    };
}

export class PrisonCellController {
    private _selectedUid: string | null = null;

    constructor(private readonly _deps: PrisonCellDeps) {}

    rows(): PrisonCellRow[] {
        return buildPrisonCellRows(this._deps.session.prison.prisoners, this._deps.session.totalSeasonsElapsed);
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
        return pickVisitLine(uid, this._deps.session.totalSeasonsElapsed);
    }
}

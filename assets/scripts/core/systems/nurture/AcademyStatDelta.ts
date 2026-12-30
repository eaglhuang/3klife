/**
 * AcademyStatDelta — 單次訓練後五維「+N」顯示的純邏輯（不依賴 cc，可直接單元測試）
 *
 * - N 一律取真實套用結果：after - before，不另外重算。
 * - 只顯示增加的屬性（delta > 0）；沒增加的列隱藏。
 * - 截斷文字只看 fx.challengeCapped：'stat' → 「屬性已滿」（同時有時只顯示這個）；
 *   'aptitude' → 「已達適性上限」；沒有訊號就沒有截斷文字。
 * - 顯示 1.2 秒後自動隱藏；新的一次訓練直接覆蓋（立即換成新的）。
 * - 槽位（slot）在板子建構時一次建好，之後只改內容，不重建（節點重用由 UI 端對應）。
 *
 * Unity 對照：像一組預先掛好的 TextMeshPro 池，每次訓練只改字與顯示開關，倒數由同一個 Behaviour 管。
 */
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';
import type { IAcademyTrainFx } from './AcademyCoursePlacement';

export type AcademyStatDeltaCap = 'aptitude' | 'stat';

/** 自動隱藏時間（秒） */
export const ACADEMY_STAT_DELTA_HOLD_SEC = 1.2;

/** 截斷文字的繁中後備（語系表沒有這個 key 時使用） */
export const ACADEMY_STAT_DELTA_CAP_ZH: Readonly<Record<AcademyStatDeltaCap, string>> = {
    aptitude: '已達適性上限',
    stat: '屬性已滿',
};

/** 截斷文字的語系 key（新增到 i18n-requests/academy-stat-delta-1216.json） */
export const ACADEMY_STAT_DELTA_CAP_KEY: Readonly<Record<AcademyStatDeltaCap, string>> = {
    aptitude: 'academy.stat_delta.cap_aptitude',
    stat: 'academy.stat_delta.cap_stat',
};

export interface AcademyStatDeltaSlot {
    readonly stat: AcademyStatKey;
    /** 這一列要不要顯示（delta > 0） */
    visible: boolean;
    /** 「+N」，不顯示時為空字串 */
    deltaText: string;
    /** 截斷文字，沒有截斷時為空字串 */
    capText: string;
    /** 截斷種類（給 UI 決定顏色等），沒有時為 null */
    cap: AcademyStatDeltaCap | null;
}

/** 這一列的截斷種類；只對本次訓練的屬性有效，且只在該列有正增量時才會顯示 */
export function academyStatDeltaCapOf(
    fx: Pick<IAcademyTrainFx, 'stat' | 'challengeCapped'> | null | undefined,
    stat: AcademyStatKey,
): AcademyStatDeltaCap | null {
    if (!fx || fx.stat !== stat) return null;
    if (fx.challengeCapped === 'stat') return 'stat';
    if (fx.challengeCapped === 'aptitude') return 'aptitude';
    return null;
}

/** 把一列的截斷種類轉成文字；cap 為 null 回傳空字串 */
export function academyStatDeltaCapText(
    cap: AcademyStatDeltaCap | null,
    lookup?: (key: string) => string,
): string {
    if (!cap) return '';
    const key = ACADEMY_STAT_DELTA_CAP_KEY[cap];
    const localized = lookup ? lookup(key) : key;
    return localized && localized !== key ? localized : ACADEMY_STAT_DELTA_CAP_ZH[cap];
}

/** 純計算：五列（順序同 ACADEMY_STAT_KEYS）；只有 after > before 的列可見，N = after - before */
export function academyStatDeltaRows(
    before: Readonly<Record<AcademyStatKey, number>>,
    after: Readonly<Record<AcademyStatKey, number>>,
    fx: Pick<IAcademyTrainFx, 'stat' | 'challengeCapped'> | null | undefined,
): Array<{ stat: AcademyStatKey; delta: number; visible: boolean; cap: AcademyStatDeltaCap | null }> {
    return ACADEMY_STAT_KEYS.map((stat) => {
        const delta = Math.round((after[stat] ?? 0) - (before[stat] ?? 0));
        const visible = delta > 0;
        return { stat, delta: visible ? delta : 0, visible, cap: visible ? academyStatDeltaCapOf(fx, stat) : null };
    });
}

/**
 * 五列顯示板：槽位一次建好、之後原地更新（重用，不為每次訓練新建物件）。
 * tick(dt) 倒數到 0 自動隱藏；show() 會立即覆蓋前一次的內容與倒數。
 */
export class AcademyStatDeltaBoard {
    /** 固定五個槽位（順序同 ACADEMY_STAT_KEYS），整個生命週期只建立一次 */
    readonly slots: AcademyStatDeltaSlot[] = ACADEMY_STAT_KEYS.map((stat) => ({
        stat,
        visible: false,
        deltaText: '',
        capText: '',
        cap: null,
    }));
    private _left = 0;
    private readonly _hold: number;

    constructor(holdSec: number = ACADEMY_STAT_DELTA_HOLD_SEC) {
        this._hold = holdSec;
    }

    /** 顯示一次訓練的結果；before/after 為訓練前後的五維數值（真實套用值） */
    show(
        before: Readonly<Record<AcademyStatKey, number>>,
        after: Readonly<Record<AcademyStatKey, number>>,
        fx: Pick<IAcademyTrainFx, 'stat' | 'challengeCapped'> | null | undefined,
        lookup?: (key: string) => string,
    ): void {
        const rows = academyStatDeltaRows(before, after, fx);
        for (let i = 0; i < this.slots.length; i++) {
            const slot = this.slots[i];
            const row = rows[i];
            slot.visible = row.visible;
            slot.deltaText = row.visible ? `+${row.delta}` : '';
            slot.cap = row.cap;
            slot.capText = academyStatDeltaCapText(row.cap, lookup);
        }
        this._left = this.slots.some((s) => s.visible) ? this._hold : 0;
    }

    /** 立即隱藏全部（例如離開畫面、或下一次行動前） */
    hide(): void {
        for (const slot of this.slots) {
            slot.visible = false;
            slot.deltaText = '';
            slot.capText = '';
            slot.cap = null;
        }
        this._left = 0;
    }

    /** 推進倒數；本次呼叫剛好隱藏時回傳 true（UI 據此更新一次） */
    tick(dt: number): boolean {
        if (this._left <= 0) return false;
        this._left -= Math.max(0, dt);
        if (this._left > 0) return false;
        this.hide();
        return true;
    }

    get showing(): boolean {
        return this._left > 0;
    }
}

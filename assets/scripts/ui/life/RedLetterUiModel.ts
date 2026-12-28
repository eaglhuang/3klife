/**
 * RedLetterUiModel — 紅顏往來 B 段（畫面）純資料模型，不 import cc。
 *
 * 功能預設關閉：RED_LETTER_UI_ENABLED 為 false。所有入口（信箱、往來頁、寫信頁）
 * 都先檢查 isRedLetterUiEnabled()，為 false 時不建節點、不顯示。
 * 文字一律走 i18n key（i18n-requests/red-letters-v66-b.json），本檔不含任何顯示用文字。
 * 信件台詞由 Antigravity 寫；這裡只做讀取與顯示。
 */
import { RED_LETTER_MAX_OPTIONS, RED_LETTER_MIN_OPTIONS, type RedLetterBox } from '../../core/systems/RedLetterLogic';

// ───────── 功能旗標（預設關閉，內容審過才開） ─────────

export const RED_LETTER_UI_ENABLED: boolean = false;

let enabledOverride: boolean | null = null;

export function isRedLetterUiEnabled(): boolean {
    return enabledOverride ?? RED_LETTER_UI_ENABLED === true;
}

/** 測試或預覽用：覆寫旗標；傳 null 還原為預設 */
export function setRedLetterUiEnabledForTest(on: boolean | null): void {
    enabledOverride = on;
}

// ───────── 底圖與配色（佔位用素色；拉伸模式固定為 SLICED，長短信不變形） ─────────

export type RedLetterSender = 'her' | 'mine';

export interface RedLetterPaperStyle {
    /** 底色（佔位，素粉／米白；定稿後換成美術底圖） */
    fill: string;
    /** 是否為絲綢質感（她的信）；只影響底圖選擇，不影響版面 */
    silk: boolean;
}

/** 她的信：淡粉絲綢；我的回信：米白 */
export function paperStyleFor(sender: RedLetterSender): RedLetterPaperStyle {
    if (sender === 'her') return { fill: '#F6D7E0', silk: true };
    return { fill: '#F5F0E1', silk: false };
}

/** 底圖一律可拉伸，不用固定寬高比，避免長短信變形 */
export const RED_LETTER_BG_SIZE_MODE = 'SLICED' as const;

/** 按鈕最小高度（px），回信／寄出都要夠大 */
export const RED_LETTER_BUTTON_MIN_HEIGHT = 44;

// ───────── 信封：收到新信先摺好，點開再展開 ─────────

export type RedLetterEnvelopeState = 'folded' | 'opened';

/** 新信預設摺好；點開後才展開（已開過的 seq 記在 openedSeqs） */
export function envelopeStateFor(seq: number, openedSeqs: ReadonlySet<number>): RedLetterEnvelopeState {
    return openedSeqs.has(seq) ? 'opened' : 'folded';
}

// ───────── 信箱列表 ─────────

export interface RedLetterMailboxRow {
    personId: string;
    /** 未讀信數（超過上次已讀的 seq 的信） */
    unread: number;
}

/**
 * 每位寄信者一列；有未讀的排前面，其餘依 personId 穩定排序。
 * lastReadSeq：每人已讀到的最大 seq（沒有則視為 0）。
 */
export function mailboxRows(
    boxes: Readonly<Record<string, RedLetterBox>>,
    lastReadSeq: Readonly<Record<string, number>>,
): RedLetterMailboxRow[] {
    const rows: RedLetterMailboxRow[] = Object.keys(boxes).map((personId) => {
        const read = lastReadSeq[personId] ?? 0;
        const unread = boxes[personId].letters.filter((l) => l.seq > read).length;
        return { personId, unread };
    });
    rows.sort((a, b) => {
        if ((a.unread > 0) !== (b.unread > 0)) return a.unread > 0 ? -1 : 1;
        return a.personId < b.personId ? -1 : a.personId > b.personId ? 1 : 0;
    });
    return rows;
}

/** 有未讀就顯示紅點 */
export function showsRedDot(row: RedLetterMailboxRow): boolean {
    return row.unread > 0;
}

// ───────── 寫信頁：2～3 種寫法選 ─────────

export interface RedLetterComposeOptions {
    ok: boolean;
    /** 取前 RED_LETTER_MAX_OPTIONS 個；不足 RED_LETTER_MIN_OPTIONS 時 ok 為 false */
    options: readonly string[];
}

/** 寫法選項數量檢查；只接受 2～3 個，超過就截斷，不足就不可寄 */
export function composeOptionsFor(optionKeys: readonly string[]): RedLetterComposeOptions {
    const options = optionKeys.slice(0, RED_LETTER_MAX_OPTIONS);
    return { ok: options.length >= RED_LETTER_MIN_OPTIONS, options };
}

/** 寄出按鈕可按：已選一種寫法，且寫法數量合格 */
export function canSend(options: RedLetterComposeOptions, pickedIndex: number | null): boolean {
    return options.ok && pickedIndex !== null && pickedIndex >= 0 && pickedIndex < options.options.length;
}

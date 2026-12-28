// @spec-source → 正式版劇本文案 §2.1（開場信件）；大廳系統 開場信件先做簡易面板（新局首次進大廳開啟）（PROG-2-1302，COPY-02 面板）
/**
 * OpeningLetter — 開場信件的已讀狀態與段落切分（純邏輯，不依賴 cc）
 *
 * - 新局首次進大廳時開啟一次；關閉後記為已讀，之後不再自動開。
 * - 已讀狀態可存進存檔；讀回來的資料不合法時視為未讀，不拋例外。
 * - 信件本文以 \n\n 分段，段落文字取自 copy.letter.opening.body。
 *
 * Unity 對照：像 PlayerPrefs 裡的一個 bool 旗標，第一次開啟時設為 true，之後檢查旗標決定要不要彈窗。
 */

export interface OpeningLetterState {
    /** true 表示玩家已經關閉過這封信 */
    seen: boolean;
}

export const FRESH_OPENING_LETTER: Readonly<OpeningLetterState> = Object.freeze({ seen: false });

/** 首次進大廳時是否要自動開啟信件。 */
export function shouldShowOpeningLetter(state: OpeningLetterState): boolean {
    return !state.seen;
}

/** 關閉信件後的新狀態；不修改輸入。 */
export function markOpeningLetterSeen(state: OpeningLetterState): OpeningLetterState {
    return { ...state, seen: true };
}

/**
 * 開新局（宿命轉蛋確定）時沿用的信件狀態。
 * 開場信在轉蛋之前讀完，開新局會把玩家狀態洗回初始；已讀旗標不屬於新局內容，必須保留，
 * 否則重整後再進大廳會把信重彈一次（PROG-2-9124）。
 */
export function carryOpeningLetterOnNewGame(prev: OpeningLetterState): OpeningLetterState {
    return prev.seen ? { seen: true } : { ...FRESH_OPENING_LETTER };
}

/** 讀存檔時使用：非物件或 seen 不是布林值時回傳未讀狀態。 */
export function normalizeOpeningLetterState(raw: unknown): OpeningLetterState {
    if (typeof raw !== 'object' || raw === null) return { ...FRESH_OPENING_LETTER };
    const seen = (raw as { seen?: unknown }).seen;
    if (typeof seen !== 'boolean') return { ...FRESH_OPENING_LETTER };
    return { seen };
}

/** 信件本文切成段落；去掉前後空白，略過空段。 */
export function splitLetterParagraphs(body: string): string[] {
    return body
        .split('\n\n')
        .map((paragraph) => paragraph.trim())
        .filter((paragraph) => paragraph.length > 0);
}

/** 開場信整頁的尺寸（css px）：內文 ≥18、按鈕高 ≥48，直橫同一套 */
export const OPENING_LETTER_PAGE = { title: 22, body: 18, line: 27, button: 56, gap: 12, maxWidth: 640 } as const;

/**
 * 信文可視高度：放得下就用整塊；要捲的時候對齊整行，最後一行不會停在半截。
 * lineHeight 與 available、textHeight 同一種單位。
 */
export function openingLetterViewHeight(available: number, textHeight: number, lineHeight: number): number {
    if (textHeight <= available || lineHeight <= 0) return Math.max(0, available);
    return Math.max(0, Math.floor(available / lineHeight) * lineHeight);
}

/** 本文需要的高度（css px）。寬度打九折估行數、再多一行，寧可多留也不讓引擎把字縮小 */
export function openingLetterTextHeight(paragraphs: readonly string[], widthCss: number, textWidth: (text: string, font: number) => number): number {
    const usable = Math.max(OPENING_LETTER_PAGE.body, widthCss * 0.9);
    const lines = paragraphs.reduce((sum, p) => sum + Math.max(1, Math.ceil(textWidth(p, OPENING_LETTER_PAGE.body) / usable)), 0);
    return (lines + Math.max(0, paragraphs.length - 1) + 1) * OPENING_LETTER_PAGE.line;
}

/** 第一年：信的最後一段換成定稿結尾（不接趣味台詞，結尾就停在「推開大門」） */
export function firstYearOpeningLetterBody(body: string, ending: string): string {
    const paragraphs = splitLetterParagraphs(body);
    return [...paragraphs.slice(0, -1), ending].join('\n\n');
}

/**
 * 讀信頁「回一句」選項（占位，文字待模擬市民定稿）。
 * 本輪只定義常數與純函式，不寫存檔、不接流程。
 */
export interface LetterReplyOption { id: string; label: string }

/** 占位：兩個選項的按鈕文字 */
export const LETTER_REPLY_OPTIONS: readonly LetterReplyOption[] = [
    { id: 'reply_a', label: '占位：回覆一' },
    { id: 'reply_b', label: '占位：回覆二' },
];

/** 占位：每個選項選後顯示的一行回應（定稿前請勿當正式文案） */
export const LETTER_REPLY_RESPONSE: Readonly<Record<string, string>> = Object.freeze({
    reply_a: '占位：回覆一的一行回應。',
    reply_b: '占位：回覆二的一行回應。',
});

/** 選項 id 對應的回應行；未知 id、undefined 一律回 null。 */
export function letterReplyResponseOf(choiceId: string | undefined): string | null {
    if (choiceId === undefined) return null;
    if (!Object.prototype.hasOwnProperty.call(LETTER_REPLY_RESPONSE, choiceId)) return null;
    return LETTER_REPLY_RESPONSE[choiceId];
}

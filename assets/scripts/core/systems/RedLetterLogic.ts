/**
 * 紅顏往來（v66 A 段）純邏輯模組
 *
 * 範圍：寄信條件、回信決策（含原因代碼）、近況與下次提示代碼、每人 20 封上限、
 * 季好感上限（注入介面）、年齡門檻、信件序號與表情數、選項紀錄、存讀 toSave／fromSave、
 * 台詞佔位符解析與寄出前檢查。
 *
 * 規則：
 * 1. 無 Cocos、無 UI、無中文台詞字串；台詞由 Antigravity 寫，以穩定編號 letter.{personId}.{序號}.{行} 供翻譯。
 * 2. 好感只用既有 FriendshipService 那一本帳；季上限不在此計數，由注入的 port 接 friendshipSeason。
 * 3. 年齡來源目前為佔位（女性武將資料全為 30），30 或未知一律視為「不明」。
 * 4. 存檔欄位 redLetters 只記互動過的人；每人最多 20 封；選項只存「信件編號＋選項編號」。
 */

// ───────── 常數 ─────────

/** 浪漫類信件（愛慕來信、愛慕送禮、提親）的最低年齡（雙方都要達到） */
export const ROMANCE_MIN_AGE = 20;

/** 資料中的佔位年齡（女性武將 74 人全為 30）；視為「不明」 */
export const UNKNOWN_AGE_PLACEHOLDER = 30;

/** 每位武將最多保留的信件數 */
export const RED_LETTER_CAP_PER_PERSON = 20;

/** 每季由紅顏來信可得的好感上限 */
export const RED_LETTER_SEASON_GAIN_CAP = 20;

/** 交情低於此值不回信 */
export const RED_LETTER_MIN_BOND = 10;

/** 剛收過禮的冷卻天數（距上次送禮小於此天數就不回） */
export const RED_LETTER_GIFT_COOLDOWN_DAYS = 3;

/** 來信機率（有互動才擲骰） */
export const RED_LETTER_SEND_CHANCE = 0.3;

/** 回信天數上限 */
export const RED_LETTER_MAX_REPLY_DAYS = 4;

/** 選項數範圍 */
export const RED_LETTER_MIN_OPTIONS = 2;
export const RED_LETTER_MAX_OPTIONS = 3;

// ───────── 型別 ─────────

export type RedLetterInteractionKind = 'work' | 'gift' | 'battle' | 'festival';

/** 互動事件（由呼叫端注入；目前來源：一起打工、送禮、戰役、節日） */
export interface RedLetterInteraction {
    personId: string;
    kind: RedLetterInteractionKind;
    day: number;
}

export type RedLetterPersonality = 'Loyal' | 'Brave' | 'Wise' | 'Playful';

/** 近況狀態（注入）：忙不忙、距上次送禮幾天（無送禮為 null） */
export interface RedLetterStatus {
    busy: boolean;
    giftedDaysAgo: number | null;
}

export type RedLetterReplyReason = 'busy' | 'low-bond' | 'just-gifted' | 'ok';

/** 不回時給 UI 的「下次怎麼做比較好」提示代碼（不寫「遺失」） */
export type RedLetterHintCode = 'hint.wait-busy' | 'hint.meet-first' | 'hint.gap-gift';

export interface RedLetterReplyInput {
    personId: string;
    personality: RedLetterPersonality;
    friendship: number;
    status: RedLetterStatus;
}

export interface RedLetterReplyDecision {
    replies: boolean;
    reason: RedLetterReplyReason;
    /** 幾天後回信；不回為 null */
    replyDays: number | null;
    /** 不回時的下次提示代碼；回信時為 null */
    hint: RedLetterHintCode | null;
}

export type RedLetterKind = 'greeting' | 'romance-letter' | 'romance-gift' | 'proposal';

/** 單封信的存檔紀錄：信件編號＋選項編號（無問題或未回答則無 choice） */
export interface RedLetterEntry {
    seq: number;
    choice?: number;
}

/** 單人信箱：count 為歷來寄出總數（不受上限影響），letters 最多 20 封 */
export interface RedLetterBox {
    count: number;
    letters: RedLetterEntry[];
}

/** 存檔欄位 redLetters：只含互動過的人 */
export type RedLettersState = Record<string, RedLetterBox>;
export type RedLettersSave = RedLettersState;

/** 季好感介面（由雲端 friendshipSeason 接上；目前 master 沒有） */
export interface RedLetterSeasonGainPort {
    seasonGainOf(personId: string): number;
    addGain(personId: string, amount: number): number;
}

export interface RedLetterTemplateLine {
    /** 穩定編號：letter.{personId}.{序號}.{行} */
    id: string;
    /** 含佔位符的台詞（{smile}、{lastWork}）；台詞本身由 Antigravity 寫 */
    text: string;
}

/** 往事紀錄（每封信必須有；lastWork 為最近一次一起做的事的代號） */
export interface RedLetterMemory {
    lastWork?: string;
}

export interface RedLetterDraft {
    personId: string;
    seq: number;
    lines: readonly RedLetterTemplateLine[];
    memory: RedLetterMemory | null | undefined;
}

export type RedLetterSendableReason = 'no-lines' | 'no-memory' | 'unknown-placeholder';

export interface RedLetterSendableResult {
    ok: boolean;
    reason?: RedLetterSendableReason;
    detail?: string;
}

export type RedLetterToken =
    | { kind: 'text'; value: string }
    | { kind: 'smile' }
    | { kind: 'lastWork' };

// ───────── 寄信條件 ─────────

/** 是否有任一筆互動紀錄屬於此人（沒互動過的人不寄） */
export function hasInteractedWith(personId: string, interactions: readonly RedLetterInteraction[]): boolean {
    return interactions.some((it) => it.personId === personId);
}

/**
 * 是否本次擲到來信。沒互動過一律 false；互動過才擲骰。
 * rng 注入（回傳 [0,1)），便於測試。
 */
export function rollRedLetter(
    personId: string,
    interactions: readonly RedLetterInteraction[],
    rng: () => number,
    chance: number = RED_LETTER_SEND_CHANCE,
): boolean {
    if (!hasInteractedWith(personId, interactions)) return false;
    return rng() < chance;
}

// ───────── 回信決策 ─────────

const BASE_REPLY_DAYS: Record<RedLetterPersonality, number> = {
    Loyal: 1,
    Brave: 2,
    Wise: 2,
    Playful: 1,
};

/** 依交情、個性、近況決定回不回、幾天回 */
export function decideRedLetterReply(input: RedLetterReplyInput): RedLetterReplyDecision {
    const { status, friendship, personality } = input;

    if (status.busy) {
        return { replies: false, reason: 'busy', replyDays: null, hint: 'hint.wait-busy' };
    }
    if (friendship < RED_LETTER_MIN_BOND) {
        return { replies: false, reason: 'low-bond', replyDays: null, hint: 'hint.meet-first' };
    }
    if (status.giftedDaysAgo !== null && status.giftedDaysAgo < RED_LETTER_GIFT_COOLDOWN_DAYS) {
        return { replies: false, reason: 'just-gifted', replyDays: null, hint: 'hint.gap-gift' };
    }

    let days = BASE_REPLY_DAYS[personality] ?? 2;
    if (friendship < 40) days += 1;
    days = Math.min(RED_LETTER_MAX_REPLY_DAYS, Math.max(1, days));
    return { replies: true, reason: 'ok', replyDays: days, hint: null };
}

// ───────── 年齡 ─────────

/**
 * 解析年齡來源值：undefined、非有限數、或佔位 30 → null（不明）；其餘回傳整數年齡。
 */
export function resolveAgeForRomance(raw: unknown): number | null {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
    if (raw === UNKNOWN_AGE_PLACEHOLDER) return null;
    return Math.floor(raw);
}

/** 此年齡能否寫浪漫類信件（不明或未滿 20 為 false） */
export function canRomance(age: number | null | undefined): boolean {
    const resolved = resolveAgeForRomance(age);
    return resolved !== null && resolved >= ROMANCE_MIN_AGE;
}

/**
 * 依雙方年齡列出可寫的信件種類。普通問候永遠可寫；
 * 浪漫類（愛慕來信、愛慕送禮、提親）需雙方都能 canRomance。
 */
export function allowedRedLetterKinds(playerAge: unknown, personAge: unknown): RedLetterKind[] {
    const kinds: RedLetterKind[] = ['greeting'];
    if (canRomance(resolveAgeForRomance(playerAge)) && canRomance(resolveAgeForRomance(personAge))) {
        kinds.push('romance-letter', 'romance-gift', 'proposal');
    }
    return kinds;
}

// ───────── 信件序號與表情 ─────────

/** 第 1、2 封純古風無表情；第 3 封起帶表情：第 3 封 1 次，之後每 3 封多 1 次 */
export function smileCountOf(seq: number): number {
    if (!Number.isInteger(seq) || seq < 3) return 0;
    return 1 + Math.floor((seq - 3) / 3);
}

// ───────── 信箱（每人 20 封） ─────────

function trimToCap(letters: RedLetterEntry[]): RedLetterEntry[] {
    return letters.length > RED_LETTER_CAP_PER_PERSON
        ? letters.slice(letters.length - RED_LETTER_CAP_PER_PERSON)
        : letters;
}

/** 新增一封來信：序號 = 歷來總數 + 1；超過 20 封丟最舊的 */
export function appendRedLetter(state: RedLettersState, personId: string): { state: RedLettersState; seq: number } {
    const prev = state[personId] ?? { count: 0, letters: [] };
    const seq = prev.count + 1;
    const letters = trimToCap([...prev.letters, { seq }]);
    return {
        state: { ...state, [personId]: { count: seq, letters } },
        seq,
    };
}

/** 回答信件的問題：選項需在 [0, optionCount)，optionCount 須為 2 或 3 */
export function answerRedLetter(
    state: RedLettersState,
    personId: string,
    seq: number,
    choice: number,
    optionCount: number,
): { state: RedLettersState; ok: boolean; reason?: 'no-letter' | 'bad-options' } {
    if (optionCount < RED_LETTER_MIN_OPTIONS || optionCount > RED_LETTER_MAX_OPTIONS) {
        return { state, ok: false, reason: 'bad-options' };
    }
    if (!Number.isInteger(choice) || choice < 0 || choice >= optionCount) {
        return { state, ok: false, reason: 'bad-options' };
    }
    const box = state[personId];
    const idx = box ? box.letters.findIndex((l) => l.seq === seq) : -1;
    if (!box || idx < 0) return { state, ok: false, reason: 'no-letter' };

    const letters = box.letters.map((l, i) => (i === idx ? { seq: l.seq, choice } : l));
    return { state: { ...state, [personId]: { count: box.count, letters } }, ok: true };
}

/** 最近一次已回答的信件（分支與「提起的往事」都用它） */
export function latestAnsweredLetter(state: RedLettersState, personId: string): RedLetterEntry | null {
    const box = state[personId];
    if (!box) return null;
    for (let i = box.letters.length - 1; i >= 0; i--) {
        const l = box.letters[i];
        if (l.choice !== undefined) return l;
    }
    return null;
}

/** 下一封信的分支：沿用最近回答的選項；沒有則 null */
export function nextLetterBranch(state: RedLettersState, personId: string): number | null {
    const last = latestAnsweredLetter(state, personId);
    return last ? (last.choice ?? null) : null;
}

/** 「會提起哪段往事」的代碼；沒有回答過則 null */
export function recallCodeFor(state: RedLettersState, personId: string): string | null {
    const last = latestAnsweredLetter(state, personId);
    if (!last || last.choice === undefined) return null;
    return `recall.${personId}.${last.seq}.${last.choice}`;
}

// ───────── 台詞佔位符與寄出檢查 ─────────

const KNOWN_PLACEHOLDERS = new Set(['smile', 'lastWork']);

/** 台詞行編號 */
export function redLetterLineId(personId: string, seq: number, line: number): string {
    return `letter.${personId}.${seq}.${line}`;
}

/** 解析 {smile}、{lastWork}；未知佔位符會列在 unknown */
export function parseRedLetterLine(text: string): { tokens: RedLetterToken[]; unknown: string[] } {
    const tokens: RedLetterToken[] = [];
    const unknown: string[] = [];
    const re = /\{(\w+)\}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) tokens.push({ kind: 'text', value: text.slice(last, m.index) });
        const name = m[1];
        if (name === 'smile') tokens.push({ kind: 'smile' });
        else if (name === 'lastWork') tokens.push({ kind: 'lastWork' });
        else unknown.push(name);
        last = m.index + m[0].length;
    }
    if (last < text.length) tokens.push({ kind: 'text', value: text.slice(last) });
    return { tokens, unknown: unknown.filter((n) => !KNOWN_PLACEHOLDERS.has(n)) };
}

/**
 * 寄出前檢查：缺往事紀錄的信不可寄（回傳 false 與原因）。
 * 規則：無台詞 → no-lines；無 memory 或台詞用到 {lastWork} 但 memory 無 lastWork → no-memory；含未知佔位 → unknown-placeholder。
 */
export function checkRedLetterSendable(draft: RedLetterDraft): RedLetterSendableResult {
    if (draft.lines.length === 0) return { ok: false, reason: 'no-lines' };

    for (const line of draft.lines) {
        const parsed = parseRedLetterLine(line.text);
        if (parsed.unknown.length > 0) {
            return { ok: false, reason: 'unknown-placeholder', detail: line.id };
        }
        const usesLastWork = parsed.tokens.some((t) => t.kind === 'lastWork');
        if (usesLastWork && !draft.memory?.lastWork) {
            return { ok: false, reason: 'no-memory', detail: line.id };
        }
    }
    if (!draft.memory) return { ok: false, reason: 'no-memory' };
    return { ok: true };
}

// ───────── 季好感上限（注入） ─────────

/**
 * 紅顏來信的好感加成，受季上限 RED_LETTER_SEASON_GAIN_CAP 約束。
 * 回傳實際加入的量（可能被截為 0）。amount 非正整數時不加。
 */
export function applyRedLetterGain(
    port: RedLetterSeasonGainPort,
    personId: string,
    amount: number,
): { applied: number; capped: boolean } {
    if (!Number.isInteger(amount) || amount <= 0) return { applied: 0, capped: false };
    const used = Math.max(0, port.seasonGainOf(personId));
    const remaining = Math.max(0, RED_LETTER_SEASON_GAIN_CAP - used);
    const applied = Math.min(amount, remaining);
    if (applied > 0) port.addGain(personId, applied);
    return { applied, capped: applied < amount };
}

// ───────── 存讀 ─────────

function normalizeEntry(raw: unknown): RedLetterEntry | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as { seq?: unknown; choice?: unknown };
    if (typeof r.seq !== 'number' || !Number.isInteger(r.seq) || r.seq < 1) return null;
    const entry: RedLetterEntry = { seq: r.seq };
    if (typeof r.choice === 'number' && Number.isInteger(r.choice) && r.choice >= 0) {
        entry.choice = r.choice;
    }
    return entry;
}

/** 正規化任意來源：壞資料跳過；每人只留最新 20 封；count 至少等於最大序號 */
export function normalizeRedLetters(raw: unknown): RedLettersState {
    const out: RedLettersState = {};
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;

    for (const [personId, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value !== 'object' || value === null) continue;
        const v = value as { count?: unknown; letters?: unknown };
        const letters: RedLetterEntry[] = [];
        if (Array.isArray(v.letters)) {
            for (const item of v.letters) {
                const e = normalizeEntry(item);
                if (e) letters.push(e);
            }
        }
        letters.sort((a, b) => a.seq - b.seq);
        const maxSeq = letters.length > 0 ? letters[letters.length - 1].seq : 0;
        const count = typeof v.count === 'number' && Number.isInteger(v.count) && v.count >= 0
            ? Math.max(v.count, maxSeq)
            : maxSeq;
        if (count === 0 && letters.length === 0) continue;
        out[personId] = { count, letters: trimToCap(letters) };
    }
    return out;
}

/** 存檔用：深拷貝並正規化 */
export function toSave(state: RedLettersState): RedLettersSave {
    return normalizeRedLetters(state);
}

/** 讀檔用：舊檔缺欄位（undefined／null）給空預設值，不會丟例外 */
export function fromSave(raw: unknown): RedLettersState {
    if (raw === undefined || raw === null) return {};
    return normalizeRedLetters(raw);
}

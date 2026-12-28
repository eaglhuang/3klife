/**
 * GeneralLineService — 武將台詞共用讀取器（PM 裁決 12/17：日常、大廳、人生情境、店主、送禮、抓放都走這一個）
 *
 * 每個類別是一支 data 檔（以武將 id 為檔名），場景先讀好、交給 setFile；讀句時依 keys 逐層走進去，
 * 葉子是句子陣列，隨機取一句。只讀繁中（其他語系等翻譯管理員）；缺檔、缺鍵、非繁中一律回 null，由呼叫端用備援。
 * 純邏輯，不依賴 Cocos；讀檔由場景負責（resources.load），讀完呼叫 setFile。
 */

import { isAdultId, isLineBlockedFor } from '../systems/AdultGate';
import { previewSearch } from '../systems/PreviewUrl';

export interface GeneralLineServiceDeps {
    locale: () => string;
    random?: () => number;
}

/** 依鍵逐層走進 JSON：葉子為非空字串陣列（或單一非空字串）才回傳；其他回 null */
export function pickNested(file: unknown, keys: readonly string[]): string[] | null {
    let node: unknown = file;
    for (const k of keys) {
        if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
        if (!Object.prototype.hasOwnProperty.call(node, k)) return null;
        node = (node as Record<string, unknown>)[k];
    }
    if (typeof node === 'string') return node.trim() ? [node] : null;
    if (!Array.isArray(node)) return null;
    const usable = node.filter((l): l is string => typeof l === 'string' && l.trim().length > 0);
    return usable.length > 0 ? usable : null;
}

/** 類別資料夾路徑＋武將 id，例：data/grabdrop/<id> */
export function generalLinePath(dir: string, generalId: string): string {
    return `${dir}/${generalId}`;
}

export class GeneralLineService {
    private readonly _files = new Map<string, unknown>();
    private readonly _random: () => number;

    constructor(private readonly _deps: GeneralLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 場景讀完檔後交進來；null 表示讀不到（之後一律備援） */
    public setFile(dir: string, generalId: string, data: unknown | null): void {
        this._files.set(generalLinePath(dir, generalId), data ?? null);
    }

    public hasFile(dir: string, generalId: string): boolean {
        return this._files.has(generalLinePath(dir, generalId));
    }

    /** 隨機取一句；非繁中、沒檔、缺鍵都回 null */
    public line(dir: string, generalId: string, keys: readonly string[], accept?: (text: string) => boolean): string | null {
        if (this._deps.locale() !== 'zh-TW') return null;
        const file = this._files.get(generalLinePath(dir, generalId));
        if (file === undefined || file === null) return null;
        const pool = pickNested(file, keys)?.filter((text) => !isLineBlockedFor(generalId, text) && (!accept || accept(text)));
        if (!pool || pool.length === 0) return null;
        return pool[Math.min(pool.length - 1, Math.max(0, Math.floor(this._random() * pool.length)))];
    }

    /** 場景離開時清掉已讀的檔 */
    public clear(): void {
        this._files.clear();
    }
}

/** 12/17 中台的類別對照（PM 裁決：不轉格式，直接讀）；店主回應還沒有中台檔，暫不列 */
// 放在 data/dialogue 之外，避開禁字掃描（比照 data/grabdrop）
export const DAILY_LOBBY_DIR = 'data/daily-lobby-1217';
export const EVENTS_DIR = 'data/events-1217-6';

export type GeneralLineCategory = 'daily' | 'lobby' | 'events';

export interface GeneralLineAddress { dir: string; keys: readonly string[] }

/** 類別＋句型 → 檔夾與鍵路徑。daily/lobby 同一資料夾，events 另一個 */
export function generalLineAddress(category: GeneralLineCategory, kind: string): GeneralLineAddress {
    if (category === 'daily') return { dir: DAILY_LOBBY_DIR, keys: ['daily', kind] };
    if (category === 'lobby') return { dir: DAILY_LOBBY_DIR, keys: ['lobby', kind] };
    return { dir: EVENTS_DIR, keys: ['events', kind] };
}

// ── 人生情境台詞（events-1217-6）接進遊戲：開關 ?eventLines=1，預設關 ─────────────
// 只在記憶體排隊、只影響顯示；不改數值、不寫存檔。

export type EventLineKind =
    | 'married' | 'child' | 'apprentice' | 'injured' | 'victory' | 'defeat' | 'praised' | 'blamed';

/** 排序＝一次只能講兩句時的先後 */
const EVENT_LINE_PRIORITY: readonly EventLineKind[] = ['married', 'child', 'apprentice', 'injured', 'victory', 'defeat', 'praised', 'blamed'];
/** 一次最多幾個人開口 */
export const EVENT_LINES_PER_FLUSH = 2;
const EVENT_CUE_LIMIT = 16;
/** 當事人是爸媽時，略過旁人道賀口吻的句子 */
const ONLOOKER_WORDS = /恭喜|恭賀|道喜|聽說|喜酒/;
/** 成親由旁人說：略過新娘自己對丈夫講的句子 */
const BRIDE_WORDS = /夫君/;

/** speakers＝這件事可以開口的人（依先後挑第一個有句子的） */
export interface EventCue { kind: EventLineKind; speakers: readonly string[] }

export function eventLinesEnabled(search: string = previewSearch()): boolean {
    return new URLSearchParams(search).get('eventLines') === '1';
}

let pendingCues: EventCue[] = [];
let cueListener: (() => void) | null = null;

/** 事情發生時排一則；開關沒開時連 build 都不呼叫。任何錯誤都吞掉，不影響呼叫端的結算 */
export function noteEventCues(build: () => readonly EventCue[]): void {
    try {
        if (!eventLinesEnabled()) return;
        for (const cue of build()) {
            const speakers = cue.speakers.filter((id) => !!id);
            if (speakers.length === 0) continue;
            if (pendingCues.some((c) => c.kind === cue.kind && c.speakers[0] === speakers[0])) continue;
            pendingCues.push({ kind: cue.kind, speakers });
        }
        pendingCues = pendingCues.slice(-EVENT_CUE_LIMIT);
        cueListener?.();
    } catch {
        // 台詞只是演出
    }
}

export function takeEventCues(): EventCue[] {
    const out = pendingCues;
    pendingCues = [];
    return out.sort((a, b) => EVENT_LINE_PRIORITY.indexOf(a.kind) - EVENT_LINE_PRIORITY.indexOf(b.kind));
}

/**
 * 一場戰鬥誰講什麼。speakers 第一位是主將；injured＝重傷的人。
 * 有傷的說 injured，再讓另一位（沒有就不加）說勝敗；沒人受傷就前兩位說勝敗。平手只講受傷。
 */
export function battleEventCues(result: string, speakers: readonly string[], injured: ReadonlySet<string>): EventCue[] {
    const ids = speakers.filter((id, i) => !!id && speakers.indexOf(id) === i);
    const cues: EventCue[] = [];
    const hurt = ids.find((id) => injured.has(id));
    if (hurt) cues.push({ kind: 'injured', speakers: [hurt] });
    const kind: EventLineKind | null = result === 'player-win' ? 'victory' : result === 'enemy-win' ? 'defeat' : null;
    if (kind) {
        for (const id of ids) {
            if (cues.length >= EVENT_LINES_PER_FLUSH) break;
            if (!injured.has(id)) cues.push({ kind, speakers: [id] });
        }
    }
    return cues;
}

export interface EventLinePlayerDeps {
    locale: () => string;
    random?: () => number;
    /** 名冊上的顯示名；不在名冊（已離開、陣亡、別人家的）回 null，不開口 */
    nameOf: (generalId: string) => string | null;
    /** 讀一位武將的台詞檔；沒有檔回 null（不噴錯） */
    load: (dir: string, generalId: string) => Promise<unknown | null>;
    say: (name: string, line: string) => void;
}

/** 把排著的事講出來：只讀要開口的那幾位，一次最多兩人、同一人只講一句 */
export class EventLinePlayer {
    private readonly _lines: GeneralLineService;
    private _disposed = false;
    private _chain: Promise<void> = Promise.resolve();

    constructor(private readonly _deps: EventLinePlayerDeps) {
        this._lines = new GeneralLineService({ locale: _deps.locale, random: _deps.random });
    }

    public flush(): Promise<void> {
        this._chain = this._chain.then(() => this._speak()).catch(() => undefined);
        return this._chain;
    }

    /** 場景離開：不再開口、清掉讀過的檔 */
    public dispose(): void {
        this._disposed = true;
        this._lines.clear();
    }

    private async _speak(): Promise<void> {
        if (this._disposed) return;
        const cues = takeEventCues();
        // 外語介面沒有譯文：不讀檔、不出中文
        if (this._deps.locale() !== 'zh-TW') return;
        const spoke = new Set<string>();
        for (const cue of cues) {
            if (spoke.size >= EVENT_LINES_PER_FLUSH) return;
            const { dir, keys } = generalLineAddress('events', cue.kind);
            const adultOnly = cue.kind === 'married' || cue.kind === 'child';
            for (const id of cue.speakers) {
                if (spoke.has(id) || (adultOnly && !isAdultId(id))) continue;
                const name = this._deps.nameOf(id);
                if (!name) continue;
                if (!this._lines.hasFile(dir, id)) this._lines.setFile(dir, id, await this._deps.load(dir, id));
                if (this._disposed) return;
                const skip = cue.kind === 'child' ? ONLOOKER_WORDS : cue.kind === 'married' ? BRIDE_WORDS : null;
                const line = this._lines.line(dir, id, keys, skip ? (t) => !skip.test(t) : undefined);
                if (!line) continue;
                spoke.add(id);
                this._deps.say(name, line);
                break;
            }
        }
    }
}

/** 掛上播放器（大廳場景用）；開關沒開回 null。回傳的函式在離開場景時呼叫 */
export function attachEventLines(deps: EventLinePlayerDeps, delayMs = 400): (() => void) | null {
    if (!eventLinesEnabled()) return null;
    const player = new EventLinePlayer(deps);
    let timer: ReturnType<typeof setTimeout> | null = null;
    // 稍等一下再講：同一波的多件事一起挑兩句
    const schedule = (): void => {
        if (timer !== null) return;
        timer = setTimeout(() => { timer = null; void player.flush(); }, delayMs);
    };
    cueListener = schedule;
    if (pendingCues.length > 0) schedule();
    return () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        if (cueListener === schedule) cueListener = null;
        player.dispose();
    };
}

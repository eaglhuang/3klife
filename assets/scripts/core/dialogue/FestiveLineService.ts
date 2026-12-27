// @spec-source → 武將台詞系統（PROG-2-9964）；應景台詞：換季與節慶當天（本卡 PROG-2-11273）
/**
 * FestiveLineService — 換季與節慶當天，大廳／生活圈武將說應景的話。
 *
 * 台詞依「語系 × 應景時節」拆成 data/dialogue/season/<lang>/<key>.json（內容為 武將 id → 兩句），
 * 只在當天的應景時節第一次需要時載入，離開即釋放（手機記憶體優先）。
 * 應景時節判斷：節慶日優先，其次為換季日（見 data/dialogue/festival-calendar.json）；非應景日回 null。
 * 退回順序：目前語系缺檔 → zh-TW 同時節檔；武將沒有句子 → 通用句（data/dialogue/generic/<lang>.json）；兩者都沒有 → null。
 * 用法：先 ensureCurrent() 預載（非同步），之後 pick(武將, 上一句) 同步取句。
 */
import type { LobbyLineLoader } from './LobbyLineService';
import festivalCalendarRaw from '../../../resources/data/dialogue/festival-calendar.json';
import { isLineBlockedFor } from '../systems/AdultGate';

export type FestiveKey = 'spring' | 'summer' | 'autumn' | 'winter' | 'new_year' | 'lantern' | 'dragon_boat' | 'mid_autumn' | 'double_ninth';
export type FestiveLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const FESTIVE_KEYS: readonly FestiveKey[] = ['spring', 'summer', 'autumn', 'winter', 'new_year', 'lantern', 'dragon_boat', 'mid_autumn', 'double_ninth'];
export const FESTIVE_LOCALES: readonly FestiveLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
export const DIALOGUE_DATA_DIR = 'data/dialogue';
const FALLBACK_LOCALE: FestiveLocale = 'zh-TW';
const SEASON_KEYS = ['spring', 'summer', 'autumn', 'winter'] as const;

/** 曆法表：換季日（MM-DD）與各年節慶日（MM-DD，公曆） */
export interface FestivalCalendar {
    seasonStarts: Partial<Record<'spring' | 'summer' | 'autumn' | 'winter', string>>;
    festivals: Record<string, Partial<Record<FestiveKey, string>>>;
}

export interface FestiveDate { year: number; month: number; day: number }

export const FESTIVAL_CALENDAR = festivalCalendarRaw as unknown as FestivalCalendar;

/** 句子檔：武將 id → 句子陣列；通用句檔：時節 → 句子陣列（另含送禮通用句，見 GiftReactionService） */
export type FestiveLineFile = Record<string, string[]>;
export interface GenericDialogueFile { season?: Record<string, string[]>; gift?: Record<string, string[]> }

export interface FestiveLinePick { text: string; lineId: string }

function mmdd(date: FestiveDate): string {
    return `${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

/** 當天的應景時節：節慶日優先，其次換季日；都不是回 null。 */
export function festiveKeyOf(date: FestiveDate, calendar: FestivalCalendar = FESTIVAL_CALENDAR): FestiveKey | null {
    const md = mmdd(date);
    const fest = calendar.festivals[String(date.year)] ?? {};
    for (const key of FESTIVE_KEYS) {
        if (fest[key] === md) return key;
    }
    for (const key of SEASON_KEYS) {
        if (calendar.seasonStarts[key] === md) return key;
    }
    return null;
}

export function festiveLinePath(locale: string, key: FestiveKey): string {
    return `${DIALOGUE_DATA_DIR}/season/${locale}/${key}`;
}

export function genericDialoguePath(locale: string): string {
    return `${DIALOGUE_DATA_DIR}/generic/${locale}`;
}

function normalizeLocale(raw: string): FestiveLocale {
    return (FESTIVE_LOCALES as readonly string[]).includes(raw) ? (raw as FestiveLocale) : FALLBACK_LOCALE;
}

/** 依 語系 → zh-TW 順序讀檔；成功回 { path, data }，都沒有回 null。 */
export async function loadLocalizedDialogueFile(
    loader: LobbyLineLoader,
    locale: string,
    pathOf: (loc: string) => string,
): Promise<{ path: string; data: unknown } | null> {
    const want = normalizeLocale(locale);
    const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
    for (const loc of order) {
        const path = pathOf(loc);
        let raw: unknown | null = null;
        try { raw = await loader.load(path); } catch { raw = null; }
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) return { path, data: raw };
    }
    return null;
}

export function pickAvoiding(lines: readonly string[], lastLineId: string | null, idOf: (index: number) => string, random: () => number): { text: string; index: number } | null {
    const usable = lines.map((text, index) => ({ text: typeof text === 'string' ? text.trim() : '', index })).filter((l) => l.text.length > 0);
    if (usable.length === 0) return null;
    const candidates = usable.length > 1 && lastLineId ? usable.filter((l) => idOf(l.index) !== lastLineId) : usable;
    const pool = candidates.length > 0 ? candidates : usable;
    const chosen = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    return { text: chosen.text, index: chosen.index };
}

export interface FestiveLineServiceDeps {
    loader: LobbyLineLoader;
    locale: () => string;
    /** 目前時間（預設由呼叫端給 new Date()） */
    now: () => FestiveDate;
    calendar?: FestivalCalendar;
    random?: () => number;
}

export class FestiveLineService {
    private readonly _files = new Map<FestiveKey, { path: string; data: FestiveLineFile }>();
    private readonly _pending = new Map<FestiveKey, Promise<boolean>>();
    private _generic: { path: string; data: GenericDialogueFile } | null = null;
    private readonly _random: () => number;
    private readonly _calendar: FestivalCalendar;

    constructor(private readonly _deps: FestiveLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
        this._calendar = _deps.calendar ?? FESTIVAL_CALENDAR;
    }

    /** 今天的應景時節；非應景日回 null。 */
    public currentKey(): FestiveKey | null {
        return festiveKeyOf(this._deps.now(), this._calendar);
    }

    /** 預載今天的應景時節檔（應景日才會讀；非應景日直接回 false）。 */
    public ensureCurrent(): Promise<boolean> {
        const key = this.currentKey();
        return key ? this.ensure(key) : Promise.resolve(false);
    }

    /** 確保某時節檔與通用句檔已載入（重複呼叫不重讀）。 */
    public ensure(key: FestiveKey): Promise<boolean> {
        if (this._files.has(key) && this._generic) return Promise.resolve(true);
        const pending = this._pending.get(key);
        if (pending) return pending;
        const job = this._load(key).finally(() => { this._pending.delete(key); });
        this._pending.set(key, job);
        return job;
    }

    /** 今天的應景句；時節檔未載入、今天不是應景日回 null。武將沒有句子時退回通用句。避開上一句。 */
    public pick(generalId: string, lastLineId: string | null = null): FestiveLinePick | null {
        const key = this.currentKey();
        if (!key) return null;
        const file = this._files.get(key);
        if (!file) return null;
        const own = file.data[generalId];
        if (Array.isArray(own)) {
            const allowed = own.map((text) => (isLineBlockedFor(generalId, text) ? '' : text));
            const hit = pickAvoiding(allowed, lastLineId, (i) => `festive:${key}:${generalId}:${i}`, this._random);
            if (hit) return { text: hit.text, lineId: `festive:${key}:${generalId}:${hit.index}` };
        }
        const generic = this._generic?.data.season?.[key]?.map((text) => (isLineBlockedFor(generalId, text) ? '' : text));
        if (!generic) return null;
        const hit = pickAvoiding(generic, lastLineId, (i) => `festive:${key}:generic:${i}`, this._random);
        return hit ? { text: hit.text, lineId: `festive:${key}:generic:${hit.index}` } : null;
    }

    /** 釋放已載入的檔（release 與 load 成功次數一一對應）。 */
    public releaseAll(): void {
        for (const slot of this._files.values()) this._deps.loader.release(slot.path);
        this._files.clear();
        if (this._generic) this._deps.loader.release(this._generic.path);
        this._generic = null;
    }

    private async _load(key: FestiveKey): Promise<boolean> {
        if (!this._generic) {
            const generic = await loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), genericDialoguePath);
            if (generic) this._generic = { path: generic.path, data: generic.data as GenericDialogueFile };
        }
        if (this._files.has(key)) return true;
        const loaded = await loadLocalizedDialogueFile(this._deps.loader, this._deps.locale(), (loc) => festiveLinePath(loc, key));
        if (loaded) this._files.set(key, { path: loaded.path, data: loaded.data as FestiveLineFile });
        return loaded !== null;
    }
}

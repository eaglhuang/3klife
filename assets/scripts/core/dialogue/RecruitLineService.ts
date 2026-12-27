// @spec-source → 武將台詞系統（PROG-2-9964）；招募／升星／初見／外派情境台詞（PROG-2-11247）
/**
 * RecruitLineService — 招募與養成情境台詞（每武將 × recruit_intro／star_up／first_meet_protagonist／farewell_short）。
 * 台詞依「語系 × 情境」拆成 data/recruit-lines/<lang>/<situation>.json（內容為 武將 id → 句子陣列），
 * 只在第一次需要該情境時載入，不整包常駐（手機記憶體優先）。純邏輯：實際讀檔／釋放由注入的 loader 負責。
 * 退回順序：目前語系缺檔 → zh-TW 同情境檔；武將沒有句子 → pick 回 null，由呼叫端退回既有文案。
 * 用法：先 ensure(情境) 預載（非同步），之後 pick(武將, 情境, 上一句) 同步取句。
 */
import { isLineBlockedFor } from '../systems/AdultGate';

export type RecruitLineSituation = 'recruit_intro' | 'star_up' | 'first_meet_protagonist' | 'farewell_short';
export type RecruitLineLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const RECRUIT_LINES_DIR = 'data/recruit-lines';
export const RECRUIT_LINE_SITUATIONS: readonly RecruitLineSituation[] = ['recruit_intro', 'star_up', 'first_meet_protagonist', 'farewell_short'];
export const RECRUIT_LINE_LOCALES: readonly RecruitLineLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FALLBACK_LOCALE: RecruitLineLocale = 'zh-TW';

/** 單一情境檔：武將 id → 句子陣列 */
export type RecruitLineFile = Record<string, string[]>;

/** 讀檔／釋放介面（與 LobbyLineLoader 同形，可直接共用 createResourcesLifeSkillLineLoader） */
export interface RecruitLineLoader {
    load(path: string): Promise<unknown | null>;
    release(path: string): void;
}

export interface RecruitLineServiceDeps {
    loader: RecruitLineLoader;
    locale: () => string;
    random?: () => number;
}

/** 取到的一句：id 為 `recruit:<情境>:<句序>`，供連點換句比對 */
export interface RecruitLinePick {
    text: string;
    lineId: string;
}

export function recruitLinePath(locale: string, situation: RecruitLineSituation): string {
    return `${RECRUIT_LINES_DIR}/${locale}/${situation}`;
}

function normalizeLocale(raw: string): RecruitLineLocale {
    return (RECRUIT_LINE_LOCALES as readonly string[]).includes(raw) ? (raw as RecruitLineLocale) : FALLBACK_LOCALE;
}

function isLineFile(raw: unknown): raw is RecruitLineFile {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

interface Slot {
    path: string;
    data: RecruitLineFile;
}

export class RecruitLineService {
    private readonly _slots = new Map<RecruitLineSituation, Slot>();
    private readonly _pending = new Map<RecruitLineSituation, Promise<boolean>>();
    private readonly _random: () => number;

    constructor(private readonly _deps: RecruitLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 確保某情境檔已載入（重複呼叫不重讀）。回傳是否已有可用檔。 */
    public ensure(situation: RecruitLineSituation): Promise<boolean> {
        if (this._slots.has(situation)) return Promise.resolve(true);
        const pending = this._pending.get(situation);
        if (pending) return pending;
        const job = this._load(situation).finally(() => { this._pending.delete(situation); });
        this._pending.set(situation, job);
        return job;
    }

    /** 同步取句：情境檔尚未載入、或武將沒有句子時回 null。有第二句可選時避開上一句。 */
    public pick(generalId: string, situation: RecruitLineSituation, lastLineId: string | null = null): RecruitLinePick | null {
        const slot = this._slots.get(situation);
        const lines = slot?.data[generalId];
        if (!slot || !Array.isArray(lines)) return null;
        const usable = lines
            .map((text, index) => ({ text: typeof text === 'string' && !isLineBlockedFor(generalId, text) ? text.trim() : '', index }))
            .filter((line) => line.text.length > 0);
        if (usable.length === 0) return null;
        const candidates = usable.length > 1 && lastLineId
            ? usable.filter((line) => `recruit:${situation}:${line.index}` !== lastLineId)
            : usable;
        const pool = candidates.length > 0 ? candidates : usable;
        const chosen = pool[Math.min(pool.length - 1, Math.floor(this._random() * pool.length))];
        return { text: chosen.text, lineId: `recruit:${situation}:${chosen.index}` };
    }

    /** 離開或換語系時釋放已載入的情境檔（release 與 load 成功次數一一對應）。 */
    public releaseAll(): void {
        for (const slot of this._slots.values()) this._deps.loader.release(slot.path);
        this._slots.clear();
    }

    private async _load(situation: RecruitLineSituation): Promise<boolean> {
        const want = normalizeLocale(this._deps.locale());
        const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
        for (const locale of order) {
            const path = recruitLinePath(locale, situation);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            if (isLineFile(raw)) {
                this._slots.set(situation, { path, data: raw });
                return true;
            }
        }
        return false;
    }
}

import { isHouseholdMinor, isLineBlockedFor, mentionsBrew } from '../systems/AdultGate';
// @spec-source → 天下大勢諸侯來訪（PROG-2-11255）；諸侯台詞檔延遲載入（照 LobbyLineService 寫法）
/**
 * LordLineService — 諸侯來訪面板的台詞（開場／選好選項的反應／選壞選項的反應）。
 *
 * 台詞依語系拆成 data/dialogue/lord-lines/<語系>.json，結構：
 *   { "generic": { opening, accept, reject }, "lords": { 諸侯 id: { 互動種類: { opening, accept, reject } } } }
 * 只在第一次需要時載入該語系檔（ensure），不整包常駐（手機記憶體優先）。
 * 退回順序：目前語系缺檔 → zh-TW；諸侯 id 或互動種類對不到 → generic 通用句；檔未載入 → pick 回 null，由呼叫端退回 i18n 佔位。
 * 純邏輯：實際讀檔／釋放由注入的 loader 負責（可直接用 createResourcesLifeSkillLineLoader）。
 */
export type LordLinePhaseKey = 'opening' | 'accept' | 'reject';
export type LordLineLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const LORD_LINES_DIR = 'data/dialogue/lord-lines';
export const LORD_LINE_LOCALES: readonly LordLineLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FALLBACK_LOCALE: LordLineLocale = 'zh-TW';

export interface LordLineEntry {
    opening?: string[];
    accept?: string[];
    reject?: string[];
}

/** 單一語系檔 */
export interface LordLineFile {
    generic?: LordLineEntry;
    lords?: Record<string, Record<string, LordLineEntry>>;
}

/** 讀檔／釋放介面（與 LifeSkillLineLoader 同形） */
export interface LordLineLoader {
    load(path: string): Promise<unknown | null>;
    release(path: string): void;
}

export interface LordLineServiceDeps {
    loader: LordLineLoader;
    locale: () => string;
    random?: () => number;
}

export function lordLinePath(locale: string): string {
    return `${LORD_LINES_DIR}/${locale}`;
}

function normalizeLocale(raw: string): LordLineLocale {
    return (LORD_LINE_LOCALES as readonly string[]).includes(raw) ? (raw as LordLineLocale) : FALLBACK_LOCALE;
}

function isLineFile(raw: unknown): raw is LordLineFile {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

function usableLines(lines: unknown): string[] {
    if (!Array.isArray(lines)) return [];
    return lines
        .map((text) => (typeof text === 'string' ? text.trim() : ''))
        .filter((text) => text.length > 0);
}

export class LordLineService {
    private _file: LordLineFile | null = null;
    private _path: string | null = null;
    private _pending: Promise<boolean> | null = null;
    private readonly _random: () => number;

    constructor(private readonly _deps: LordLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 確保語系檔已載入（重複呼叫不重讀）。回傳是否已有可用檔。 */
    public ensure(): Promise<boolean> {
        if (this._file) return Promise.resolve(true);
        if (!this._pending) {
            this._pending = this._load().finally(() => { this._pending = null; });
        }
        return this._pending;
    }

    /**
     * 同步取句。lordId 為諸侯 id（NATION id 或 extraLords），kind 為互動種類。
     * 檔未載入回 null；諸侯或種類對不到就用 generic；都沒有句子也回 null。
     */
    public pick(lordId: string, kind: string, phase: LordLinePhaseKey): string | null {
        const file = this._file;
        if (!file) return null;
        const specific = file.lords?.[lordId]?.[kind];
        // 諸侯開口同一道年齡閘（句庫鍵 cao_cao＝名冊 cao-cao）
        const allowed = (raw: unknown): string[] => usableLines(raw).filter((line) => !isLineBlockedFor(lordId.replace(/_/g, '-'), line) && !(isHouseholdMinor() && mentionsBrew(line)));
        const pool = allowed(specific?.[phase]);
        const lines = pool.length > 0 ? pool : allowed(file.generic?.[phase]);
        if (lines.length === 0) return null;
        const index = Math.min(lines.length - 1, Math.floor(this._random() * lines.length));
        return lines[index];
    }

    /** 離開互動或換語系時釋放已載入的語系檔（release 與 load 成功次數一一對應）。 */
    public releaseAll(): void {
        if (this._path) this._deps.loader.release(this._path);
        this._path = null;
        this._file = null;
    }

    private async _load(): Promise<boolean> {
        const want = normalizeLocale(this._deps.locale());
        const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
        for (const locale of order) {
            const path = lordLinePath(locale);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            if (isLineFile(raw)) {
                this._file = raw;
                this._path = path;
                return true;
            }
        }
        return false;
    }
}

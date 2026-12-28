// @spec-source → 武將系統.md (doc_spec_0016)、MVP遊戲驗證規格書.md (doc_spec_0045)；PROG-2-1429 依建檔紀錄補標出處
import { sys } from 'cc';
import type { GeneralConfig } from '../models/GeneralUnit';
import { UCUFLogger, LogCategory } from '../utils/UCUFLogger';
import { isQuotaError } from '../storage/DataStorageAdapter';
import { genesForSave, genesFromSave, type GeneSaveEntry } from '../models/GeneObject';

const BASE_STORAGE_KEY = 'ucuf.player-roster';
let STORAGE_KEY = BASE_STORAGE_KEY;

/** QA 隔離存檔槽（QaSaveSlot）：名冊 key 加前綴並丟掉已載入的快取；prefix 為空字串＝回正式 key。 */
export function setRosterKeyPrefix(prefix: string): void {
    STORAGE_KEY = prefix ? prefix + BASE_STORAGE_KEY : BASE_STORAGE_KEY;
    pendingCorrupt = null;
    // 隔離槽：名冊從空開始（不讀任何舊資料）；回正式 key 時丟掉快取，下次重新讀正式名冊
    cachedRoster = prefix ? [] : null;
    rosterVersion++;
}

/** 解析失敗時原始字串另存的鍵（名冊鍵＋此後綴） */
const CORRUPT_SUFFIX = '.corrupt';
/** 還沒另存成功的壞字串；存在時不可覆寫名冊鍵 */
let pendingCorrupt: string | null = null;

function writeRaw(key: string, value: string): void {
    sys.localStorage.setItem(key, value);
}

/** 把壞字串另存；成功（或沒有待存的）回 true */
function saveCorruptCopy(): boolean {
    if (pendingCorrupt === null) return true;
    try {
        writeRaw(STORAGE_KEY + CORRUPT_SUFFIX, pendingCorrupt);
        pendingCorrupt = null;
        return true;
    } catch (error) {
        UCUFLogger.warn(LogCategory.DATA, '[PlayerRosterService] 壞名冊另存失敗，暫不覆寫原資料。', error);
        return false;
    }
}

let cachedRoster: GeneralConfig[] | null = null;
/** 名冊版本號：任何寫入（含首次載入）都加一，讓讀取端可快取唯讀快照，不必每次深拷貝整份名冊 */
let rosterVersion = 0;

function cloneGeneral(general: GeneralConfig): GeneralConfig {
    try {
        return JSON.parse(JSON.stringify(general)) as GeneralConfig;
    } catch {
        return { ...general };
    }
}

/** 遺傳因子存讀（GEN-02 / FBR-02）：讀入時經同一套解析，格式壞掉只警告，不丟整筆武將 */
function withGenesFromSave(general: GeneralConfig): GeneralConfig {
    if (general.genes === undefined) return { ...general };
    const { genes, valid } = genesFromSave(general.genes);
    if (!valid) {
        UCUFLogger.warn(LogCategory.DATA, `[PlayerRosterService] ${general.id ?? '(無 id)'} 的因子格式有誤，保留原始資料。`);
    }
    return { ...general, genes: genes as GeneralConfig['genes'] };
}

function withGenesForSave(general: GeneralConfig): GeneralConfig {
    if (!Array.isArray(general.genes)) return general;
    return { ...general, genes: genesForSave(general.genes as GeneSaveEntry[]) as GeneralConfig['genes'] };
}

function ensureLoaded(): void {
    if (cachedRoster !== null) {
        return;
    }
    rosterVersion++;

    let stored: string | null = null;
    try { stored = sys.localStorage.getItem(STORAGE_KEY); } catch (error) { UCUFLogger.warn(LogCategory.DATA, '[PlayerRosterService] 名冊讀不到，當作空的。', error); }
    if (!stored) {
        cachedRoster = [];
        return;
    }

    try {
        const parsed = JSON.parse(stored) as unknown;
        if (!Array.isArray(parsed)) throw new Error('名冊不是陣列');
        cachedRoster = parsed
            .filter((item) => item && typeof item === 'object')
            .map((item) => withGenesFromSave(item as GeneralConfig));
    } catch (error) {
        cachedRoster = [];
        pendingCorrupt = stored;
        saveCorruptCopy();
        UCUFLogger.warn(LogCategory.DATA, '[PlayerRosterService] 名冊解析失敗，已重置為空。', error);
    }
}

/** 存檔被封鎖的分頁不可覆寫名冊快取（記憶體照常更新） */
let writeBlock: (() => boolean) | null = null;

function persist(): void {
    rosterVersion++;
    if (cachedRoster === null || writeBlock?.() || !saveCorruptCopy()) {
        return;
    }

    try {
        const value = JSON.stringify(cachedRoster.map(withGenesForSave));
        try {
            writeRaw(STORAGE_KEY, value);
        } catch (error) {
            if (!isQuotaError(error)) throw error;
            // 空間不足：清掉壞名冊副本（此時名冊本身是好的）再寫一次
            writeRaw(STORAGE_KEY + CORRUPT_SUFFIX, '');
            writeRaw(STORAGE_KEY, value);
        }
    } catch (error) {
        UCUFLogger.warn(LogCategory.DATA, '[PlayerRosterService] 名冊寫入失敗。', error);
    }
}

export class PlayerRosterService {
    public static setWriteBlock(blocked: (() => boolean) | null): void {
        writeBlock = blocked;
    }

    public static getAll(): GeneralConfig[] {
        ensureLoaded();
        return (cachedRoster ?? []).map(cloneGeneral);
    }

    /** 名冊版本號（寫入就變）；GameSession 用它判斷唯讀快照是否過期 */
    public static version(): number {
        ensureLoaded();
        return rosterVersion;
    }

    public static getCount(): number {
        ensureLoaded();
        return cachedRoster?.length ?? 0;
    }

    public static addGenerals(generals: GeneralConfig[]): void {
        ensureLoaded();
        if (!Array.isArray(generals) || generals.length === 0) {
            return;
        }

        cachedRoster?.push(...generals.map(cloneGeneral));
        persist();
    }

    public static replaceAll(generals: GeneralConfig[]): void {
        ensureLoaded(); // 整批覆寫前也要先看過舊字串（壞的要另存）
        cachedRoster = Array.isArray(generals) ? generals.map(cloneGeneral) : [];
        persist();
    }

    public static clear(): void {
        ensureLoaded();
        cachedRoster = [];
        persist();
    }
}
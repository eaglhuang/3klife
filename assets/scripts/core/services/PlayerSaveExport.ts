// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.7 存檔即 API；PROG-2-11150
/**
 * PlayerSaveExport — 玩家自己的存檔備份：匯出成一段帶版本與校驗碼的文字，之後可再匯入。
 *
 * - 匯出：把目前存檔包成 { format, exportVersion, schemaVersion, checksum, payload }，payload 是存檔 JSON 字串，
 *   校驗碼算在 payload 上，傳輸或手改後對不上就拒收。
 * - 匯入：先驗格式、匯出版本、存檔版本、校驗碼、存檔內容，全過才寫入；任何一關失敗都不碰現有存檔。
 *   寫入走既有存檔 API（save.full → PlayerSaveService.save），寫入前現有有效主檔會自動留在 .bak 備份槽。
 *
 * Unity 對照：像把 PlayerPrefs 匯出成帶 hash 的檔案，匯入時先驗 hash 與版本才覆蓋。
 */
import { resumeBackgroundSave, suspendBackgroundSave } from './SaveGuard';
import type { SaveFullResult, SaveLoadResult } from '../../shared/api/ApiCommands';
import type { IApiClient } from '../../shared/api/IApiClient';
import {
    PLAYER_SAVE_SCHEMA_VERSION,
    validatePlayerSaveSnapshot,
    type PlayerSaveSnapshot,
} from './PlayerSaveService';

export const SAVE_EXPORT_FORMAT = '3klife-save';
export const SAVE_EXPORT_VERSION = 1;
/** 匯入文字上限（字元）；超過視為不是存檔檔 */
export const SAVE_EXPORT_MAX_CHARS = 8 * 1024 * 1024;

/** 匯入被拒的原因；UI 依此顯示白話提示 */
export type SaveImportFailure =
    | 'EMPTY'
    | 'TOO_LARGE'
    | 'NOT_JSON'
    | 'BAD_FORMAT'
    | 'TOO_NEW'
    | 'BAD_CHECKSUM'
    | 'INVALID_SAVE';

export type SaveImportResult =
    | { readonly ok: true; readonly snapshot: PlayerSaveSnapshot }
    | { readonly ok: false; readonly reason: SaveImportFailure };

interface SaveExportEnvelope {
    format: string;
    exportVersion: number;
    schemaVersion: number;
    savedAt: string;
    checksum: string;
    payload: string;
}

/** 存檔後端的最小介面：讀（含是否由備份救回）與寫 */
export interface SaveExportPort {
    load(): Promise<{ snapshot: PlayerSaveSnapshot | null; recoveredFromBackup: boolean }>;
    save(snapshot: PlayerSaveSnapshot): Promise<void>;
}

/** FNV-1a 32 位元雜湊加長度；只防傳輸損壞與誤改，不是防作弊簽章 */
export function saveChecksum(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return `${hash.toString(16).padStart(8, '0')}-${text.length.toString(16)}`;
}

export function encodeSaveExport(snapshot: PlayerSaveSnapshot): string {
    const validated = validatePlayerSaveSnapshot(snapshot);
    const payload = JSON.stringify(validated);
    const envelope: SaveExportEnvelope = {
        format: SAVE_EXPORT_FORMAT,
        exportVersion: SAVE_EXPORT_VERSION,
        schemaVersion: validated.schemaVersion,
        savedAt: validated.savedAt,
        checksum: saveChecksum(payload),
        payload,
    };
    return JSON.stringify(envelope);
}

/** 只驗證與解開，不寫入任何東西 */
export function decodeSaveExport(text: unknown): SaveImportResult {
    if (typeof text !== 'string' || text.trim().length === 0) return { ok: false, reason: 'EMPTY' };
    if (text.length > SAVE_EXPORT_MAX_CHARS) return { ok: false, reason: 'TOO_LARGE' };
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return { ok: false, reason: 'NOT_JSON' };
    }
    if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'BAD_FORMAT' };
    const env = parsed as Partial<SaveExportEnvelope>;
    if (env.format !== SAVE_EXPORT_FORMAT
        || typeof env.payload !== 'string'
        || typeof env.checksum !== 'string'
        || typeof env.exportVersion !== 'number'
        || typeof env.schemaVersion !== 'number') {
        return { ok: false, reason: 'BAD_FORMAT' };
    }
    if (env.exportVersion > SAVE_EXPORT_VERSION || env.schemaVersion > PLAYER_SAVE_SCHEMA_VERSION) {
        return { ok: false, reason: 'TOO_NEW' };
    }
    if (saveChecksum(env.payload) !== env.checksum) return { ok: false, reason: 'BAD_CHECKSUM' };
    try {
        return { ok: true, snapshot: validatePlayerSaveSnapshot(JSON.parse(env.payload)) };
    } catch {
        return { ok: false, reason: 'INVALID_SAVE' };
    }
}

/** 匯出目前存檔；還沒有存檔時回傳 null */
export async function exportSave(port: SaveExportPort): Promise<string | null> {
    const { snapshot } = await port.load();
    return snapshot ? encodeSaveExport(snapshot) : null;
}

/** 驗證通過才寫入；失敗時回傳原因，現有存檔不動 */
export async function importSave(port: SaveExportPort, text: unknown): Promise<SaveImportResult> {
    const decoded = decodeSaveExport(text);
    if (!decoded.ok) return decoded;
    // 匯入成功後記憶體是舊的，重新讀檔前不可讓切背景把它寫回去
    suspendBackgroundSave();
    await port.save(decoded.snapshot).catch((error) => { resumeBackgroundSave(); throw error; });
    return decoded;
}

/** 走共通 API（save.load／save.full）的存檔埠，遊戲實跑用 */
export function createApiSaveExportPort(api: IApiClient): SaveExportPort {
    return {
        async load() {
            const res = await api.query<SaveLoadResult>('save.load');
            if (!res.ok) throw new Error(`[PlayerSaveExport] 讀檔失敗 ${res.errorCode}：${res.message}`);
            return { snapshot: res.result.snapshot as PlayerSaveSnapshot | null, recoveredFromBackup: res.result.recoveredFromBackup };
        },
        async save(snapshot) {
            const res = await api.cmd<SaveFullResult>('save.full', { snapshot });
            if (!res.ok) throw new Error(`[PlayerSaveExport] 存檔失敗 ${res.errorCode}：${res.message}`);
        },
    };
}

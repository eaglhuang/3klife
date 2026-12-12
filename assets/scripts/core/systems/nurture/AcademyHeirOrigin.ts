/**
 * AcademyHeirOrigin — 子嗣出身查詢（純函式，不接畫面）。
 * 順序：承姓者的出身 → 主傳承者的出身 → undefined（舊檔沒有欄位時）。
 */
import type { AcademyStateSnapshot } from './AcademyTypes';

export interface AcademyHeirOriginSave {
    readonly surnameOriginId?: string;
    readonly primaryOriginId?: string;
}

export interface AcademyHeirOriginRecord {
    surnameFromId?: string;
    surnameOriginId?: string;
    primaryOriginId?: string;
}

function str(v: unknown): string | undefined {
    return typeof v === 'string' && v.trim() !== '' ? v : undefined;
}

/** 讀存檔欄位：壞值或空字串一律當 undefined。 */
export function readHeirOriginRecord(raw: unknown): AcademyHeirOriginRecord {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const out: AcademyHeirOriginRecord = {};
    const a = str(r.surnameFromId); if (a) out.surnameFromId = a;
    const b = str(r.surnameOriginId); if (b) out.surnameOriginId = b;
    const c = str(r.primaryOriginId); if (c) out.primaryOriginId = c;
    return out;
}

export function resolveHeirOrigin(save: AcademyHeirOriginSave | Partial<AcademyStateSnapshot> | null | undefined): string | undefined {
    const r = readHeirOriginRecord(save);
    return r.surnameOriginId ?? r.primaryOriginId;
}

/**
 * IntelSave — 打聽情報與假消息的選填存檔欄位。缺欄位＝空；只留「下一季」的資料；壞資料逐筆丟掉，不擋讀檔；不改存檔版號。
 */
import type { FalseIntelResult } from './FalseIntelService';
import type { IntelMemo } from './IntelService';

export type PlantedIntel = Extract<FalseIntelResult, { ok: true }>;

export function intelKey(season: number, nationId: string): string { return `${season}|${nationId}`; }

const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function normalizeIntelBought(raw: unknown, nextSeason: number): IntelMemo[] {
    if (!Array.isArray(raw)) return [];
    return (raw as IntelMemo[]).filter((m) => {
        const r = m?.report;
        return !!r && typeof m.tierId === 'string' && texts(m.own) && texts(m.lines)
            && typeof r.nationId === 'string' && r.season === nextSeason && typeof r.tierId === 'string'
            && typeof r.reliable === 'boolean' && typeof r.direction === 'string'
            && (r.kinds === undefined || texts(r.kinds))
            && (r.actions === undefined || (Array.isArray(r.actions) && r.actions.every((a) => !!a && typeof a.kind === 'string')));
    }).map((m) => ({
        tierId: m.tierId, own: m.own.slice(), lines: m.lines.slice(),
        report: {
            ...m.report,
            ...(m.report.kinds ? { kinds: m.report.kinds.slice() } : {}),
            ...(m.report.actions ? { actions: m.report.actions.map((a) => ({ ...a })) } : {}),
        },
    }));
}

export function normalizeFalseIntel(raw: unknown, nextSeason: number): PlantedIntel[] {
    if (!Array.isArray(raw)) return [];
    return (raw as PlantedIntel[]).filter((r) => !!r && typeof r.nationId === 'string' && r.season === nextSeason && typeof r.believed === 'boolean')
        .map((r) => ({ ok: true, nationId: r.nationId, season: r.season, believed: r.believed }));
}

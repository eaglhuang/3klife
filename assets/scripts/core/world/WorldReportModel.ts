/**
 * 諸侯戰報與城主轉移的資料轉換（純函式，不碰 cc、不碰存檔）。
 *
 * - 戰報列：只來自 warEnded 事件（誰打誰、哪座城、結果）；雙方折損只在戰事有回合紀錄時才給數字。
 * - 城主轉移：只來自 cityCaptured 事件（舊主→新主）。
 * - 查不到勢力名或城名的事件整筆不顯示，不補、不猜。
 * 文字不在這裡組，只給資料；畫面用 i18n key 組字。
 */
import type { LordWorldEvent, WorldWar, WorldWarOutcome } from './WorldEventContract';

export interface WorldReportNames {
    lordName(lordId: string): string | undefined;
    cityName(cityId: string): string | undefined;
}

export interface WorldReportBattle {
    readonly season: number;
    readonly attackerName: string;
    readonly defenderName: string;
    readonly cityName: string;
    readonly outcome: WorldWarOutcome;
    /** 沒有回合紀錄就是 null，畫面不寫折損 */
    readonly losses: { readonly attacker: number; readonly defender: number } | null;
}

export interface WorldReportTransfer {
    readonly season: number;
    readonly cityId: string;
    readonly cityName: string;
    readonly fromName: string;
    readonly toName: string;
}

export interface WorldReportView {
    readonly battles: readonly WorldReportBattle[];
    readonly transfers: readonly WorldReportTransfer[];
}

const nameOf = (get: (id: string) => string | undefined, id: string | undefined): string | undefined => {
    if (id === undefined) return undefined;
    const n = get(id);
    return n !== undefined && n.trim() !== '' ? n : undefined;
};

export function buildWorldReportView(
    events: readonly LordWorldEvent[],
    names: WorldReportNames,
    wars: readonly WorldWar[] = [],
): WorldReportView {
    const warById = new Map(wars.map((w) => [w.warId, w] as const));
    const battles: WorldReportBattle[] = [];
    const transfers: WorldReportTransfer[] = [];
    const lord = (id: string | undefined) => nameOf((x) => names.lordName(x), id);
    const city = (id: string | undefined) => nameOf((x) => names.cityName(x), id);

    for (const e of events) {
        if (e.kind === 'warEnded' && e.outcome !== undefined) {
            const attackerName = lord(e.lordId);
            const defenderName = lord(e.targetLordId);
            const cityName = city(e.cityId);
            if (attackerName === undefined || defenderName === undefined || cityName === undefined) continue;
            const rounds = e.warId !== undefined ? warById.get(e.warId)?.rounds ?? [] : [];
            const losses = rounds.length > 0
                ? { attacker: rounds.reduce((n, r) => n + r.attackerLoss, 0), defender: rounds.reduce((n, r) => n + r.defenderLoss, 0) }
                : null;
            battles.push({ season: e.season, attackerName, defenderName, cityName, outcome: e.outcome, losses });
        } else if (e.kind === 'cityCaptured') {
            const toName = lord(e.lordId);
            const fromName = lord(e.targetLordId);
            const cityName = city(e.cityId);
            if (e.cityId === undefined || toName === undefined || fromName === undefined || cityName === undefined) continue;
            transfers.push({ season: e.season, cityId: e.cityId, cityName, fromName, toName });
        }
    }
    return { battles, transfers };
}

/** 該城最近一次城主轉移（沒有就 null）；城資訊卡用來顯示舊主→新主。 */
export function latestTransferOf(view: WorldReportView, cityId: string): WorldReportTransfer | null {
    let found: WorldReportTransfer | null = null;
    for (const t of view.transfers) if (t.cityId === cityId) found = t;
    return found;
}

/**
 * 城資訊卡「舊主 → 新主」一行：開關關、沒有 view、沒有轉移紀錄、或任一名字查不到時回 null（不顯示）。
 * template 用 {0}（舊主）、{1}（新主）。
 */
export function transferCardLine(enabled: boolean, view: WorldReportView | null, cityId: string, template: string): string | null {
    if (!enabled || !view) return null;
    const t = latestTransferOf(view, cityId);
    if (!t || !t.fromName || !t.toName) return null;
    return template.replace('{0}', t.fromName).replace('{1}', t.toName);
}

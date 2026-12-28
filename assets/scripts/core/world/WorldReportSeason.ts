/**
 * 本季戰報挑選（純邏輯，不依賴 cc、不接畫面、不接存檔；戰報不存檔）。
 *
 * - 只算 season 指定的那一季；上季與其他季的事件一律排除。
 * - 同一 warId 算一場。沒有 warId 的事件不成場（例如 lordFell、succession）。
 * - 0 場：show = false，不跳戰報。
 * - 有戰事：挑最重要的一場當 headline，其餘每場各一筆進 rest（rest 也照重要度排）。
 * - 重要度：有城易主 > 主君倒 > 兩方折損合計較大者 > 事件原順序。
 * - 名字或城名查不到的那場整場不顯示（不補、不猜）。
 *
 * kind 名稱以雲端 shared/lords/WorldRules.ts 為準：warDeclared、battle、warEnded、cityCaptured、lordFell。
 * 分支 WorldEventContract.ts 的 WorldEventKind 與雲端不同（分支有 allianceBroken、雲端有 deserted）；
 * 本檔只用上面五種，兩邊相同，不受影響。
 */
import type { LordWorldEvent as RulesWorldEvent } from '../../shared/lords/WorldRules';
import type { LordWorldEvent, WorldWar, WorldWarOutcome } from './WorldEventContract';
import type { WorldReportNames } from './WorldReportModel';

/** 會成場的事件種類（沒有 warId 的 lordFell 等不在這裡成場） */
const WAR_KINDS: ReadonlySet<string> = new Set(['warDeclared', 'battle', 'warEnded', 'cityCaptured', 'lordFell']);

export interface WorldReportSeasonItem {
    readonly warId: string;
    readonly season: number;
    readonly attackerName: string;
    readonly defenderName: string;
    readonly cityName: string;
    readonly outcome?: WorldWarOutcome;
    /** 本季有城易主 */
    readonly captured: boolean;
    /** 本季主君倒（lordFell 事件，或戰事結果為 lordFell） */
    readonly lordFell: boolean;
    /** 本季回合折損；沒有本季回合紀錄就是 null，畫面不寫折損 */
    readonly losses: { readonly attacker: number; readonly defender: number } | null;
}

export interface WorldReportSeasonPick {
    readonly show: boolean;
    readonly headline: WorldReportSeasonItem | null;
    readonly rest: readonly WorldReportSeasonItem[];
}

const NONE: WorldReportSeasonPick = { show: false, headline: null, rest: [] };

const nameOf = (get: (id: string) => string | undefined, id: string | undefined): string | undefined => {
    if (id === undefined) return undefined;
    const n = get(id);
    return n !== undefined && n.trim() !== '' ? n : undefined;
};

/** 畫面層給的是雲端型別（多一個 deserted），兩邊都收 */
type SeasonEvent = LordWorldEvent | RulesWorldEvent;

interface Group { readonly index: number; readonly evs: SeasonEvent[] }

/**
 * 挑本季戰報。不改輸入。
 * wars 可省略；有給時折損只取 season 那一季的回合。
 */
export function pickSeasonReport(
    events: readonly SeasonEvent[],
    season: number,
    names: WorldReportNames,
    wars: readonly Pick<WorldWar, 'warId' | 'rounds'>[] = [],
): WorldReportSeasonPick {
    const groups = new Map<string, Group>();
    events.forEach((e, index) => {
        if (e.season !== season || e.warId === undefined || !WAR_KINDS.has(e.kind)) return;
        const g = groups.get(e.warId);
        if (g) g.evs.push(e);
        else groups.set(e.warId, { index, evs: [e] });
    });

    const warById = new Map(wars.map((w) => [w.warId, w] as const));
    const items: { item: WorldReportSeasonItem; total: number; index: number }[] = [];

    for (const [warId, g] of groups) {
        const end = g.evs.find((e) => e.kind === 'warEnded');
        const first = g.evs[0];
        const attackerId = end?.lordId ?? first.lordId;
        const defenderId = end?.targetLordId ?? first.targetLordId;
        const cityId = end?.cityId ?? g.evs.find((e) => e.cityId !== undefined)?.cityId;
        const attackerName = nameOf((x) => names.lordName(x), attackerId);
        const defenderName = nameOf((x) => names.lordName(x), defenderId);
        const cityName = nameOf((x) => names.cityName(x), cityId);
        if (attackerName === undefined || defenderName === undefined || cityName === undefined) continue;

        const rounds = (warById.get(warId)?.rounds ?? []).filter((r) => r.season === season);
        const losses = rounds.length > 0
            ? { attacker: rounds.reduce((n, r) => n + r.attackerLoss, 0), defender: rounds.reduce((n, r) => n + r.defenderLoss, 0) }
            : null;
        const item: WorldReportSeasonItem = {
            warId,
            season,
            attackerName,
            defenderName,
            cityName,
            outcome: end?.outcome,
            captured: g.evs.some((e) => e.kind === 'cityCaptured'),
            lordFell: g.evs.some((e) => e.kind === 'lordFell') || end?.outcome === 'lordFell',
            losses,
        };
        items.push({ item, total: losses ? losses.attacker + losses.defender : 0, index: g.index });
    }

    if (items.length === 0) return NONE;

    items.sort((a, b) =>
        (Number(b.item.captured) - Number(a.item.captured))
        || (Number(b.item.lordFell) - Number(a.item.lordFell))
        || (b.total - a.total)
        || (a.index - b.index));

    const sorted = items.map((x) => x.item);
    return { show: true, headline: sorted[0], rest: sorted.slice(1) };
}

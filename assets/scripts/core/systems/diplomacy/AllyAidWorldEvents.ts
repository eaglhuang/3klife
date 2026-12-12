/**
 * AllyAidWorldEvents — 盟軍援兵進季事件總線（純邏輯，不依賴 cc）
 *
 * PROG-2-12158：邀請、答應、拒絕、冷卻、到場、撤退、休養、被拖累，都記成世界事件，
 * 供日報與勢力圖消費。文字 key 在 world-event-strings.json（四語），message 為繁中後備。
 */
import type { WorldEventInput } from '../RivalWorldEvents';

export type AllyAidEventStage =
    | 'invite' | 'accept' | 'decline' | 'cooldown'
    | 'arrived' | 'retreated' | 'defeated_rest' | 'dragged';

export const ALLY_AID_EVENT_STAGES: readonly AllyAidEventStage[] = ['invite', 'accept', 'decline', 'cooldown', 'arrived', 'retreated', 'defeated_rest', 'dragged'];

export interface AllyAidEventParams {
    readonly stage: AllyAidEventStage;
    readonly season: number;
    readonly nationId: string;
    readonly nationName: string;
    /** 盟軍武將名（invite／decline 之前尚未選定時可省略） */
    readonly generalName?: string;
    /** cooldown 專用：冷卻到第幾季才結束 */
    readonly cooldownUntilSeason?: number;
}

const FALLBACK: Readonly<Record<AllyAidEventStage, (nation: string, general: string) => string>> = {
    invite: (n) => `向${n}發出援兵邀請`,
    accept: (n, g) => `${n}答應出兵，派${g}來援`,
    decline: (n) => `${n}婉拒了援兵邀請`,
    cooldown: (n, g) => `${n}的${g}進入冷卻，一年內不能再請`,
    arrived: (n, g) => `${n}的${g}趕到戰場`,
    retreated: (n, g) => `${n}的${g}撤出戰場`,
    defeated_rest: (n, g) => `${n}的${g}受傷，回去休養`,
    dragged: (n) => `${n}因出兵相助，被敵人記恨`,
};

/** newsKey（AllyAidFlow.settleAid 產出）→ 事件階段；查不到回 null */
export function allyAidStageFromNewsKey(key: string): AllyAidEventStage | null {
    switch (key) {
        case 'ally.news.aid_arrived': return 'arrived';
        case 'ally.news.ally_retreated': return 'retreated';
        case 'ally.news.ally_defeated_rest': return 'defeated_rest';
        case 'ally_dragged': return 'dragged';
        default: return null;
    }
}

export function allyAidHeadlineKey(stage: AllyAidEventStage): string {
    return `world.event.ally_aid_${stage}.headline`;
}

/** 組一筆盟軍援兵世界事件。主體為盟友勢力，involvesPlayer 一律為 false（只記錄，不彈互動）。 */
export function buildAllyAidWorldEvent(params: AllyAidEventParams): WorldEventInput {
    const general = params.generalName ?? '';
    const vars: Record<string, string> = { actor: params.nationName, name: general };
    if (params.cooldownUntilSeason !== undefined) vars.until = String(params.cooldownUntilSeason);
    return {
        season: params.season,
        kind: 'diplomacy',
        source: 'player',
        nationId: params.nationId,
        targetNationId: 'player',
        message: FALLBACK[params.stage](params.nationName, general),
        headlineKey: allyAidHeadlineKey(params.stage),
        headlineVars: vars,
        entryId: 'ally_aid',
    };
}

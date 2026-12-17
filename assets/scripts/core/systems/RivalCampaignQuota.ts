// @spec-source → 治理模式他國AI系統 §E-12「征伐每季次數」（2026-12-17 使用者裁定，PROG-2-12437）
/**
 * RivalCampaignQuota — 征伐每季次數上限（純邏輯，不依賴 cc）
 *
 * - 只管玩家主動「征伐」（RivalNations.autoResolveBattle 由玩家觸發）；第一場仗、主線關卡、他國來犯都不經過這裡。
 * - 上限放 data/world-stage/campaign-quota-tuning.json（sortiesPerSeason）。
 * - 計數存在各勢力既有的 NationState（campaignSeason / campaignCount），不新增存檔頂層欄位，
 *   伺服器同步白名單（只看 rivals 這個頂層欄位）不受影響。舊存檔沒有這兩欄＝本季 0 次。
 * - 全部勢力同季次數加總才是玩家本季用掉的次數；換季（季序不同）自動視為 0。
 * - 開戰才算一次：呼叫端在 autoResolveBattle 之後才呼叫 recordCampaignSortie，取消不會走到這裡。
 */
import tuningJson from '../../../resources/data/world-stage/campaign-quota-tuning.json';
import type { NationState, RivalWorld } from './RivalNations';

/** 次數用完時的翻譯 ID 與備援文字（正式文字以四語系檔為準，申請檔 i18n-requests/PROG-2-12437.json） */
export const CAMPAIGN_LIMIT_KEY = 'ui.rival.campaign.limit';
export const CAMPAIGN_LIMIT_FALLBACK = '這一季已經打了 {0} 場，下一季再來。';

export function campaignSortiesPerSeason(): number {
    const n = (tuningJson as { sortiesPerSeason?: unknown }).sortiesPerSeason;
    return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 2;
}

/** 這一季已征伐幾次 */
export function campaignSortiesUsed(world: RivalWorld, season: number): number {
    let used = 0;
    for (const n of world.nations) {
        if (n.campaignSeason === season) used += Math.max(0, Math.floor(n.campaignCount ?? 0));
    }
    return used;
}

/** 這一季還能征伐幾次（對應新畫面 CampaignDeps.sortiesLeft） */
export function campaignSortiesLeft(world: RivalWorld, season: number, limit: number = campaignSortiesPerSeason()): number {
    return Math.max(0, limit - campaignSortiesUsed(world, season));
}

/** 征伐開戰後記一次；記在被打的勢力上 */
export function recordCampaignSortie(world: RivalWorld, nationId: string, season: number): RivalWorld {
    return {
        ...world,
        nations: world.nations.map((n): NationState => {
            if (n.id !== nationId) return n;
            const same = n.campaignSeason === season;
            return { ...n, campaignSeason: season, campaignCount: (same ? Math.max(0, Math.floor(n.campaignCount ?? 0)) : 0) + 1 };
        }),
    };
}

export function campaignLimitText(limit: number = campaignSortiesPerSeason(), t?: (key: string, fallback: string, ...args: (string | number)[]) => string): string {
    return t ? t(CAMPAIGN_LIMIT_KEY, CAMPAIGN_LIMIT_FALLBACK, limit) : CAMPAIGN_LIMIT_FALLBACK.replace('{0}', String(limit));
}

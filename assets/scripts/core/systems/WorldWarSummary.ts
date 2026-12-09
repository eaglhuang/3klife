/**
 * WorldWarSummary — 天下大勢季度征戰的戰果摘要（純邏輯，不依賴 cc）。
 *
 * 只讀 SeasonWorldReport（WorldStageDirector 產出的季度事件），不改事件、不改天下層資料。
 * 取本季 kind 為 war 的事件，合算雙方折損兵力，挑折損最多的一場，產出戰報的一行白話摘要。
 * 文字全部經呼叫端傳入的 t（i18n）產生；鍵值在 assets/resources/i18n/*.json 的 ui.worldWar.* 下。
 *
 * 效果 stat 名稱沿用 WorldStageDirector 套用後的實際名稱：兵力為 troops，糧草為 food
 *（目錄的 grain 經 tuning.statMap 轉成 food）。
 */
import type { SeasonWorldReport, WorldStageEvent } from './WorldStageTypes';

/** i18n 翻譯函式（同 services().i18n.t 的形式）；args 依序替換 {0} {1}… */
export type WorldWarTranslate = (key: string, ...args: (string | number)[]) => string;

export interface WorldWarSummaryOptions {
    /** 勢力 id → 顯示名；缺則直接用 id。玩家（'player'）一律用 ui.worldWar.playerName */
    readonly nameOf?: (factionId: string) => string;
}

const PLAYER_ID = 'player';
const TROOPS_STAT = 'troops';
const GRAIN_STAT = 'food';

/** 本季所有征戰事件（kind 為 war），保留季報中的原順序 */
export function warEventsOf(report: SeasonWorldReport): readonly WorldStageEvent[] {
    return report.events.filter((e) => e.kind === 'war');
}

/** 單一事件的兵力折損（只計負值，對玩家的事件也計入） */
export function troopLossOf(event: WorldStageEvent): number {
    let loss = 0;
    for (const eff of event.effects) if (eff.stat === TROOPS_STAT && eff.delta < 0) loss += -eff.delta;
    return loss;
}

/** 發起方（actor）在該事件中搶得的糧草（只計正值） */
export function grainGainOf(event: WorldStageEvent): number {
    let gain = 0;
    for (const eff of event.effects) {
        if (eff.stat === GRAIN_STAT && eff.factionId === event.nationId && eff.delta > 0) gain += eff.delta;
    }
    return gain;
}

/**
 * 本季戰果摘要（一行）。沒有征戰事件時回 null。
 * 挑選規則：折損兵力最多的那場為主角；全部零折損時取第一場，改用「互相試探、沒有傷亡」的句型。
 */
export function summarizeWarSeason(
    report: SeasonWorldReport,
    t: WorldWarTranslate,
    options: WorldWarSummaryOptions = {},
): string | null {
    const wars = warEventsOf(report);
    if (wars.length === 0) return null;

    const nameOf = (id: string): string => (id === PLAYER_ID ? t('ui.worldWar.playerName') : options.nameOf?.(id) ?? id);
    const totalLoss = wars.reduce((sum, e) => sum + troopLossOf(e), 0);
    let lead = wars[0];
    for (const e of wars) if (troopLossOf(e) > troopLossOf(lead)) lead = e;

    const count = wars.length;
    const actor = nameOf(lead.nationId);
    const target = nameOf(lead.targetNationId ?? lead.nationId);

    if (totalLoss === 0) return t('ui.worldWar.summary.noLoss', count, actor, target);
    const grain = grainGainOf(lead);
    if (grain > 0) return t('ui.worldWar.summary.withGrain', count, actor, target, totalLoss, grain);
    return t('ui.worldWar.summary.base', count, actor, target, totalLoss);
}

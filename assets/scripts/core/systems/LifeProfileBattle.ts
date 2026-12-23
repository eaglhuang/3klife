/**
 * LifeProfileBattle — 從戰鬥結算資料找「直接下手的人」（純函式）。
 * 單挑被斬＝勝方主將；被擒後斬首＝擒獲國的君主。查不到的不列。
 */
import { Faction } from '../config/Constants';
import { NATION_DEFS } from './RivalNations';
import type { CaptureOutcome } from './GeneralCaptivity';
import type { DuelOutcomeRecord } from './DuelAftermath';

/** 被我方單挑斬殺的敵將：敵將 id → 下手者 */
export function lifeEnemyDeathsOfBattle(duels: readonly DuelOutcomeRecord[]): Map<string, string> {
    const out = new Map<string, string>();
    for (const d of duels) {
        if (d.killed && !d.tutorial && d.loser === Faction.Enemy && d.loserGeneralId && d.winnerGeneralId) out.set(d.loserGeneralId, d.winnerGeneralId);
    }
    return out;
}

export function lifeKillersOfBattle(duels: readonly DuelOutcomeRecord[], captures: readonly CaptureOutcome[]): Map<string, string> {
    const out = new Map<string, string>();
    for (const d of duels) {
        if (d.killed && !d.tutorial && d.loser === Faction.Player && d.loserGeneralId && d.winnerGeneralId) out.set(d.loserGeneralId, d.winnerGeneralId);
    }
    for (const c of captures) {
        if (c.verdict !== 'beheaded') continue;
        const lord = NATION_DEFS.find((def) => def.id === c.nationId)?.leaderId;
        if (lord) out.set(c.generalId, lord);
    }
    return out;
}

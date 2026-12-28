/**
 * Unification —「統一天下」結局要列的東西（純函式，全部取自現有紀錄，沒有的就不列）。
 */
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import type { WorldCity, WorldWar } from '../../shared/lords/WorldTruth';
import { cityZhFallback } from '../world/CityZhNames';
import { nationDef } from './RivalNations';

export type UnifyTr = (key: string, zhTW: string, ...args: string[]) => string;

export interface UnificationSummary {
    /** 開局到現在第幾年（含當年） */
    readonly years: number;
    readonly heroes: readonly { readonly name: string; readonly merit: number; readonly wins: number; readonly kills: number }[];
    readonly wars: readonly { readonly year: number; readonly cityId: string; readonly rivalId: string; readonly defended: boolean; readonly held: boolean; readonly loss: number }[];
    /** 戰事紀錄裡沒有出征細節，改列日誌裡最近的戰鬥 */
    readonly journal: readonly string[];
}

/** 沒有任何諸侯握著城，而你至少有一座（無主城不算別人的） */
export function isUnified(cities: Readonly<Record<string, WorldCity>> | undefined): boolean {
    const owners = Object.values(cities ?? {}).map((c) => c.ownerId).filter((id) => id !== '');
    return owners.length > 0 && owners.every((id) => id === PLAYER_LORD_ID);
}

export interface UnificationInput {
    readonly seasonsElapsed: number;
    readonly roster: readonly { readonly name: string; readonly battleRecord?: { readonly merit?: number; readonly wins?: number; readonly kills?: number } }[];
    readonly wars: readonly WorldWar[];
    readonly journal: readonly { readonly category: string; readonly timestamp: string; readonly summary: string }[];
}

const TOP = 3;

export function unificationSummary(input: UnificationInput): UnificationSummary {
    const heroes = input.roster
        .map((g) => ({ name: g.name, merit: g.battleRecord?.merit ?? 0, wins: g.battleRecord?.wins ?? 0, kills: g.battleRecord?.kills ?? 0 }))
        .filter((h) => h.merit > 0)
        .sort((a, b) => b.merit - a.merit || b.kills - a.kills)
        .slice(0, TOP);
    const wars = input.wars
        .filter((w) => w.outcome !== undefined && w.rounds.length > 0 && (w.attackerId === PLAYER_LORD_ID || w.defenderId === PLAYER_LORD_ID))
        .map((w) => {
            const defended = w.defenderId === PLAYER_LORD_ID;
            return {
                year: Math.floor((w.endSeason ?? w.startSeason) / 4) + 1, cityId: w.cityId, rivalId: defended ? w.attackerId : w.defenderId,
                defended, held: w.outcome !== 'captured', loss: w.rounds.reduce((n, r) => n + r.attackerLoss + r.defenderLoss, 0),
            };
        })
        .sort((a, b) => b.loss - a.loss)
        .slice(0, TOP);
    const journal = input.journal
        .filter((e) => e.category === 'BATTLE')
        .sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0))
        .slice(0, TOP)
        .map((e) => e.summary);
    return { years: Math.floor(input.seasonsElapsed / 4) + 1, heroes, wars, journal };
}

export function unificationLines(s: UnificationSummary, tr: UnifyTr): string[] {
    const lines = [tr('ui.unify.years', '歷經 {0} 年，天下歸一。', String(s.years))];
    if (s.heroes.length > 0) {
        lines.push('', tr('ui.unify.heroes', '【功臣】'));
        for (const h of s.heroes) lines.push(tr('ui.unify.hero', '{0}：功勳 {1}・勝 {2} 場・斬獲 {3}', h.name, String(h.merit), String(h.wins), String(h.kills)));
    }
    if (s.wars.length > 0 || s.journal.length > 0) lines.push('', tr('ui.unify.battles', '【大戰回顧】'));
    for (const w of s.wars) {
        const city = tr(`world.city.${w.cityId}`, cityZhFallback(w.cityId));
        const rival = nationDef(w.rivalId)?.name ?? w.rivalId;
        const args = [String(w.year), city, rival, String(w.loss)];
        lines.push(w.defended
            ? (w.held ? tr('ui.unify.held', '第 {0} 年 {1}：擋下{2}，雙方折損 {3}', ...args) : tr('ui.unify.lost', '第 {0} 年 {1}：被{2}攻下，雙方折損 {3}', ...args))
            : tr('ui.unify.attacked', '第 {0} 年 {1}：征討{2}，雙方折損 {3}', ...args));
    }
    lines.push(...s.journal);
    return lines;
}

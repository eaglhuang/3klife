/**
 * LordWarDefense — 天下戰事的守城戰（使用者 12/27）：誰來攻、輸了扣多少軍糧。
 * 戰場沿用年終守城的關卡與守軍編法，敵將換成宣戰的諸侯；輸了不丟城。純函式，不依賴 cc。
 */
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import type { WorldCity, WorldWar } from '../../shared/lords/WorldTruth';
import { type LineTranslate, ZH_LINE_TRANSLATE } from './LineTranslate';

/** 戰場結算時帶給 GameSession 的資料 */
export interface LordWarBattle {
    warId: string;
    /** 敵軍在戰場上的折損比例（0～1），換算成諸侯出兵的折損 */
    enemyLossRatio: number;
    /** 輸了扣現有軍糧的比例與上限（data/defense-battle.json） */
    foodLossRatio: number;
    foodLossMax: number;
}

/** 守城戰結算結果（畫面顯示用，不存檔） */
export interface LordDefenseResult {
    won: boolean;
    foodLost: number;
}

/** 正在打玩家城、而且城還在玩家手上、沒被略過的第一筆戰事（依宣戰季、戰事代號） */
export function pendingPlayerDefense(wars: readonly WorldWar[], cities: Readonly<Record<string, WorldCity>>, skipped?: ReadonlySet<string>): WorldWar | null {
    const mine = wars.filter((w) => w.outcome === undefined && w.defenderId === PLAYER_LORD_ID && cities[w.cityId]?.ownerId === PLAYER_LORD_ID && !skipped?.has(w.warId));
    return mine.sort((a, b) => a.startSeason - b.startSeason || (a.warId < b.warId ? -1 : 1))[0] ?? null;
}

export const QA_LORD_WAR_ID = 'qa-lord-war';

/** 真機驗收用：塞一筆曹魏打玩家主城的戰事（已塞過、打完也算，不重塞） */
export function withQaLordWar<S extends { worldCities?: Readonly<Record<string, WorldCity>>; worldWars?: readonly WorldWar[] }>(
    save: S, cities: Readonly<Record<string, WorldCity>>, cityId: string, season: number,
): S {
    const wars = save.worldWars ?? [];
    if (wars.some((w) => w.warId === QA_LORD_WAR_ID)) return save;
    const war: WorldWar = { warId: QA_LORD_WAR_ID, attackerId: 'wei', defenderId: PLAYER_LORD_ID, cityId, startSeason: season, attackerTroops: 500, officerIds: [], allies: [], rounds: [] };
    return { ...save, worldCities: { ...cities, [cityId]: { ownerId: PLAYER_LORD_ID, garrison: cities[cityId]?.garrison ?? 100 } }, worldWars: [...wars, war] };
}

export function lordDefenseFoodLoss(food: number, ratio: number, max: number): number {
    return Math.max(0, Math.min(Math.floor(max), Math.floor(Math.max(0, food) * Math.max(0, Math.min(1, ratio)))));
}

/** 結算畫面多出來的一行 */
export function lordDefenseLines(result: LordDefenseResult | null | undefined, tr: LineTranslate = ZH_LINE_TRANSLATE): string[] {
    if (!result) return [];
    return [result.won
        ? tr('settle.lordwar.repelled', '敵軍退兵，城守住了')
        : tr('settle.lordwar.raided', '敵軍掠糧收兵，城沒丟｜軍糧 -{0}', result.foodLost)];
}

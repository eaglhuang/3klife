/**
 * PersonalSortie — 大地圖出征「親自指揮」（?personalSortie=1，預設關；純邏輯，不依賴 cc）。
 * 開戰時產生敵方設定並定下要打的城；打完由 GameSession.recordBattle 套一次勝敗。
 * 次數在結算那一刻才記，和結果同一次存檔：中途斷線不會扣了次數沒結果，也不會重複領。
 * 敵方隊數、兵種、難度是暫定值；諸侯兵力暫不影響難度。
 * Unity 對照：不存成資產的關卡產生器＋一個結算 UseCase。
 */
import type { EncounterConfig, PersonalSortieRef } from '../../shared/BattleEntryParams';
import { TroopType } from '../../shared/CommonEnums';
import { lordHash } from '../../shared/lords/LordStamp';
import { cityZhFallback } from '../world/CityZhNames';
import { previewSearch } from './PreviewUrl';
import { recordCampaignSortie } from './RivalCampaignQuota';
import { applySortieOutcome, type RivalWorld } from './RivalNations';

export function personalSortieFlagged(search: string = previewSearch()): boolean {
    return /[?&]personalSortie=1(&|$)/.test(search);
}

export interface PersonalSortieInput extends PersonalSortieRef {
    /** 現在能上陣的人（不含戰死、出征中、已被玩家擁有或關押的） */
    readonly officerIds: readonly string[];
    /** 現任與開局君主：不能被抓，平常也不親自守城 */
    readonly rulerIds: readonly string[];
    /** 只剩這一座城：君主親自守 */
    readonly lastCity: boolean;
    /** 城的級別（world-geo 的 tier）；famous＝大城 */
    readonly tier?: string;
    /** 通往這座城的路（world-geo 的 road.kind），決定地形 */
    readonly road?: string;
    readonly seed: string;
}

/** 暫定 */
const TUNING = {
    squads: { famous: 5, other: 3 },
    troops: [TroopType.Infantry, TroopType.Shield, TroopType.Archer, TroopType.Cavalry, TroopType.Pikeman],
    difficulty: { lastCity: 'hard', other: 'normal' },
};
const ROWS = 5;
const COLS = 8;
const LANES = [2, 1, 3, 0, 4];

/** 中段放阻礙，兩端（雙方出兵列）保持平地 */
function terrainOf(road: string | undefined): string[][] {
    const grid = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => 'plain'));
    const paint = (kind: string, cells: readonly (readonly [number, number])[]): void => { for (const [r, c] of cells) grid[r][c] = kind; };
    if (road === 'pass' || road === 'plank') paint('mountain', [[0, 2], [0, 3], [0, 4], [0, 5], [4, 2], [4, 3], [4, 4], [4, 5]]);
    if (road === 'plank') paint('mountain', [[1, 3], [3, 4]]);
    if (road === 'ferry' || road === 'sea') paint('river', [[0, 3], [0, 4], [1, 3], [1, 4], [3, 3], [3, 4], [4, 3], [4, 4]]);
    return grid;
}

/** 固定種子：同一季打同一座城，敵將與兵種都一樣 */
export function buildPersonalSortieEncounter(input: PersonalSortieInput): EncounterConfig {
    const { nationId, cityId, season } = input;
    const hash = lordHash(`${input.seed}|${season}|${cityId}`);
    const others = input.officerIds.filter((id) => !input.rulerIds.includes(id));
    const enemyGeneralId = input.lastCity || others.length === 0 ? input.rulerIds[0] : others[hash % others.length];
    const squads = input.tier === 'famous' ? TUNING.squads.famous : TUNING.squads.other;
    return {
        // 不帶季：戰場關係事件帳本照關卡 id 存檔，帶季會一直變多
        id: `personalsortie-${cityId}`,
        name: `${cityZhFallback(cityId)}之戰`,
        playerGeneralId: '',
        enemyGeneralId,
        captiveGeneralIds: [enemyGeneralId, ...others.filter((id) => id !== enemyGeneralId)].filter((id) => !input.rulerIds.includes(id)),
        battleKind: 'field',
        allowQuickResolve: 'never',
        difficulty: input.lastCity ? TUNING.difficulty.lastCity : TUNING.difficulty.other,
        backgroundId: 'bg_normal_day',
        terrain: terrainOf(input.road) as EncounterConfig['terrain'],
        enemyInitialDeployment: LANES.slice(0, squads).map((lane, i) => ({ type: TUNING.troops[(hash + i) % TUNING.troops.length], lane })),
        worldCampaign: true,
        personalSortie: { nationId, cityId, season },
    };
}

/** withdraw＝撤退、平手、打滿回合：次數與交情照算，敵兵不損 */
export type PersonalSortieOutcome = 'win' | 'lose' | 'withdraw';

export interface PersonalSortieBattle extends PersonalSortieRef {
    /** 主動撤退或回合用盡 */
    readonly withdrawn?: boolean;
}

export interface PersonalSortieResult {
    readonly outcome: PersonalSortieOutcome;
    /** 拿下的城 */
    readonly cityId?: string;
    /** 拿下的城原本是玩家丟的 */
    readonly retaken?: boolean;
    /** 開戰後那座城已不歸那一家（或那一家沒了）：天下不變、次數不扣 */
    readonly stale?: true;
    /** 打贏另給的出征黃金，和自動結算同一筆數字 */
    readonly gold?: number;
}

export function personalSortieOutcomeOf(result: string, withdrawn = false): PersonalSortieOutcome {
    if (result === 'player-win') return 'win';
    return result === 'enemy-win' && !withdrawn ? 'lose' : 'withdraw';
}

/** 和自動結算共用 applySortieOutcome；次數只記在開戰那一季，換季後不佔新一季的次數 */
export function applyPersonalSortie(world: RivalWorld, ref: PersonalSortieRef, outcome: PersonalSortieOutcome, nowSeason: number): { world: RivalWorld; enemyLosses: number; goldReward: number; territoryGained: boolean } {
    const before = world.nations.find((n) => n.id === ref.nationId);
    const done = applySortieOutcome(world, ref.nationId, outcome === 'win');
    const kept = outcome !== 'withdraw' ? done.world
        : { ...done.world, nations: done.world.nations.map((n) => (n.id === ref.nationId && before ? { ...n, troops: before.troops } : n)) };
    return {
        world: ref.season === nowSeason ? recordCampaignSortie(kept, ref.nationId, ref.season) : kept,
        enemyLosses: outcome === 'withdraw' ? 0 : done.enemyLosses,
        goldReward: done.goldReward,
        territoryGained: done.territoryGained,
    };
}

/** 結算畫面的一行 */
export function personalSortieLines(r: PersonalSortieResult | undefined, t: (key: string, zh: string, ...args: (string | number)[]) => string): string[] {
    if (!r) return [];
    if (r.stale) return [t('settle.personal_sortie.stale', '天下已經變了，這一仗不影響城池，也不算出征次數')];
    const gold = r.gold ? [t('settle.personal_sortie.gold', '出征黃金 +{0}', r.gold)] : [];
    if (r.cityId) {
        const name = t(`world.city.${r.cityId}`, cityZhFallback(r.cityId));
        // 奪回失城和自動出征的結果頁用同一個鍵
        return [r.retaken ? t('ui.rival.ux.won_retake', '奪回了{0}', name) : t('settle.personal_sortie.captured', '攻下{0}', name), ...gold];
    }
    return [t('settle.personal_sortie.failed', '這次沒有攻下城池'), ...gold];
}

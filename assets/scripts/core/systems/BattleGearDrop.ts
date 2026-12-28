// @spec-source → 武將背包（倉庫）系統.md §「裝備品質與來源」
/**
 * BattleGearDrop — 打仗掉落裝備的接線規則（純邏輯，不依賴 cc）。預覽版加 ?gearDrop=1 才開。
 *
 * 二選一的作法：結算入帳時先把第一件收進倉庫（和場次編號同一次存檔），玩家改選第二件才換掉。
 * 所以沒選就離開、重整、關頁都是「留下第一件」，永遠不會兩件都拿，也不用新的存檔欄位。
 * 倉庫滿照樣收（超收）。
 *
 * 重打舊關每季最多掉 replayDropsPerSeason 件：掉的那一列編號尾巴加 :replay，數本季倉庫裡有幾列。
 * 這些列在取得的那一季不能分解，否則分解掉就能再掉。
 */
import { battleSeedOf } from './BattleResume';
import {
    claimGearChoice, GEAR_REPLAY_DROPS_PER_SEASON, GEAR_SOURCE_RULES, proposeGearChoices, type GearGrantInput, type GearModes,
} from './GearAcquisition';
import type { InventoryRecord } from './InventoryProjection';

const BATTLE_GEAR_MODES: Readonly<GearModes> = { pickOneOfTwo: true, overflowWhenFull: true };

export function gearDropEnabled(preview: boolean, search: string | null | undefined): boolean {
    return preview === true && new URLSearchParams(search ?? '').get('gearDrop') === '1';
}

export interface BattleGearOffer {
    /** 第一件已經在倉庫；第二件要改選才會換進來 */
    candidates: [InventoryRecord, InventoryRecord];
    /** 倉庫本來就滿了，這件是超收的 */
    overflow: boolean;
}

export interface PendingBattleGear extends BattleGearOffer {
    input: Omit<GearGrantInput, 'records'>;
}

const REPLAY_ID_SUFFIX = ':replay';

/** 這一季重打舊關掉的裝備列 */
export function isSeasonReplayGear(record: InventoryRecord, season: number): boolean {
    return record.Inventory_ID.startsWith('gear:battle:') && record.Inventory_ID.endsWith(REPLAY_ID_SUFFIX)
        && record.Attributes?.Acquired_Season === season;
}

/** 一場勝仗擲一次；沒掉、本季重打額度用完、或這個場次已發過回 null。呼叫端要先過「這一場只結算一次」的判斷。 */
export function grantBattleGear(
    records: readonly InventoryRecord[], battle: { claimId: string; saveId: string; expansions: number; season: number; replay?: boolean },
    rules = GEAR_SOURCE_RULES,
): { records: InventoryRecord[]; pending: PendingBattleGear } | null {
    if (battle.replay && records.filter((r) => isSeasonReplayGear(r, battle.season)).length >= GEAR_REPLAY_DROPS_PER_SEASON) return null;
    const input = {
        ...(battle.replay ? { idSuffix: REPLAY_ID_SUFFIX } : {}),
        source: 'battle' as const, grantKey: battle.claimId, seed: battleSeedOf(0, battle.saveId, battle.claimId),
        expansions: battle.expansions, season: battle.season,
    };
    const choices = proposeGearChoices({ ...input, records }, rules, BATTLE_GEAR_MODES);
    if (!choices.ok) return null;
    const first = claimGearChoice({ ...input, records }, choices.candidates[0].Gear_ID!, rules, BATTLE_GEAR_MODES);
    if (!first.ok) return null;
    return { records: first.records, pending: { input, candidates: choices.candidates, overflow: first.overflow } };
}

/**
 * 改拿第二件。第一件必須原封不動還在倉庫（沒穿上、沒分解、沒鎖），否則回 null 不換。
 * 回傳換好的新陣列。
 */
export function swapBattleGear(
    records: readonly InventoryRecord[], pending: PendingBattleGear, rules = GEAR_SOURCE_RULES,
): InventoryRecord[] | null {
    const [first, second] = pending.candidates;
    const held = records.find((r) => r.Inventory_ID === first.Inventory_ID);
    if (!held || JSON.stringify(held) !== JSON.stringify(first)) return null;
    const rest = records.filter((r) => r !== held);
    const claimed = claimGearChoice({ ...pending.input, records: rest }, second.Gear_ID!, rules, BATTLE_GEAR_MODES);
    return claimed.ok ? claimed.records : null;
}

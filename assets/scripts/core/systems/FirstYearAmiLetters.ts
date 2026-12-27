/**
 * FirstYearAmiLetters — 第一年打贏黃巾後阿米送的十封名帖（取代開場的宿命十連；純邏輯，不依賴 cc）
 *
 * 抽法沿用宿命池設定與 rollDestinyPool。結果與「看完沒」記在既有的 rewardMeta.grants 一筆固定鍵紀錄
 * （不加存檔欄位、不改 SAVE_VERSION）；這筆鍵在 RewardRules.trimGrants 裡釘住，不會被 200 筆上限擠掉。
 */
import gachaConfig from '../../../resources/data/gacha-config.json';
import { AMI_TEN_GRANT_KEY, type StoredGrant } from '../../shared/reward/RewardRules';
import { COMMERCIAL_BAND_TO_DISPLAY_TIER, pullResultRarityLabel } from '../../ui/core/GachaResultRanking';
import type { GachaConfig } from '../models/GachaConfig';
import type { GeneralConfig } from '../models/GeneralUnit';
import { resolveCommercialBand } from '../utils/CommercialRarityBand';
import { createDestinyGachaState } from './DestinyGacha';
import { DESTINY_POOL_ID, destinyOptionsFromConfig, rollDestinyPool } from './DestinyPool';
import { FIRST_YEAR_STORY_STAGE_ID } from './FirstYearGoals';
import { percentView } from './StatLayers';

export interface AmiTenLetter { id: string; name: string; rarity: string /* N/R/SR/SSR/UR */; stars: number; isNew: boolean }

/** 秋季黃巾打贏了沒。只認黃巾關：冬夜襲也是劇情關，不能用 firstYearStory 旗標判斷 */
export function isAmiLettersEarned(cleared: readonly string[]): boolean {
    return cleared.includes(FIRST_YEAR_STORY_STAGE_ID);
}

/** 抽一輪十位；武將資料還沒載入時回空陣列（下次再抽） */
export function rollAmiLetterGenerals(generals: readonly GeneralConfig[], random: () => number): GeneralConfig[] {
    const config = (gachaConfig as unknown as GachaConfig[]).find((pool) => pool.poolId === DESTINY_POOL_ID);
    if (!config) return [];
    const result = rollDestinyPool(createDestinyGachaState(), destinyOptionsFromConfig(config), generals, random);
    if (!result.ok) return [];
    return result.state.rolled.flatMap((id) => {
        const general = generals.find((g) => g.id === id);
        return general ? [JSON.parse(JSON.stringify(general)) as GeneralConfig] : [];
    });
}

/** 名帖上的稀有度：與招募結果卡同一套顯示對映 */
export function amiLetterRarity(general: GeneralConfig): string {
    const g = percentView(general);
    const tier = general.rarityTier ?? 'rare';
    const { band } = resolveCommercialBand({
        id: g.id, gender: g.gender, characterCategory: g.characterCategory,
        str: g.str, int: g.int, lea: g.lea, pol: g.pol, cha: g.cha,
        troopAptitude: g.troopAptitude, terrainAptitude: g.terrainAptitude, weatherAptitude: g.weatherAptitude,
        tier,
    });
    return pullResultRarityLabel(COMMERCIAL_BAND_TO_DISPLAY_TIER[band]);
}

export interface AmiTenRecord { letters: readonly AmiTenLetter[]; seen: boolean }

export function readAmiTenRecord(grants: readonly StoredGrant[]): AmiTenRecord | null {
    const hit = grants.find((g) => g.key === AMI_TEN_GRANT_KEY);
    if (!hit) return null;
    const letters = Array.isArray(hit.result.letters) ? hit.result.letters as AmiTenLetter[] : [];
    return { letters, seen: hit.result.seen === true };
}

export function amiTenGrant(record: AmiTenRecord): StoredGrant {
    return { key: AMI_TEN_GRANT_KEY, kind: 'pool', refId: DESTINY_POOL_ID, result: { letters: record.letters.map((l) => ({ ...l })), seen: record.seen } };
}

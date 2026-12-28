// @spec-source → 武將背包（倉庫）系統.md §「裝備品質與來源」（來源③俘虜繳獲）
/**
 * PrisonerGear — 抓到人時繳獲裝備（純邏輯，不依賴 cc）。預覽版加 ?prisonerGear=1 才開。
 *
 * 同一人只給一次（不加存檔欄位）：
 * - 倉庫列編號 gear:prisoner:<人的 id>，倉庫裡已有同號就不再給。
 * - 亂數只看「存檔＋人」，同一個人怎麼重抓結果都一樣：沒中的人永遠沒中。
 * - 放走名單（prison.released）上的人是以前抓過的，不再擲。
 * 限制：抽中的裝備分解後，若這人又被抓到且不在放走名單上，會再給一次同一件；
 * 要擋住得在存檔加「已繳獲名單」（例如 prison.gearClaimedIds: string[]）。
 * 倉庫滿照樣收（超收）。
 */
import { battleSeedOf } from './BattleResume';
import { GEAR_SOURCE_RULES, rollGearGrant, type GearModes } from './GearAcquisition';
import type { InventoryRecord } from './InventoryProjection';

const PRISONER_GEAR_MODES: Readonly<GearModes> = { pickOneOfTwo: false, overflowWhenFull: true };

export function prisonerGearEnabled(preview: boolean, search: string | null | undefined): boolean {
    return preview === true && new URLSearchParams(search ?? '').get('prisonerGear') === '1';
}

export interface PrisonerGearNotice {
    gearId: string;
    /** 倉庫本來就滿了，這件是超收的 */
    overflow: boolean;
    /** 斬首或戰場擊殺掉的（?gearBind=1），提示換一句 */
    slain?: boolean;
}

/** 抓到一個人擲一次；沒中、抓過、已發過回 null。 */
export function grantPrisonerGear(
    records: readonly InventoryRecord[],
    capture: { personId: string; saveId: string; expansions: number; season: number; releasedIds: readonly string[] },
    rules = GEAR_SOURCE_RULES,
): { records: InventoryRecord[]; notice: PrisonerGearNotice } | null {
    if (capture.releasedIds.includes(capture.personId)) return null;
    const granted = rollGearGrant({
        source: 'prisoner', grantKey: capture.personId, seed: battleSeedOf(0, capture.saveId, capture.personId),
        records, expansions: capture.expansions, season: capture.season,
    }, rules, PRISONER_GEAR_MODES);
    if (!granted.ok) return null;
    return { records: granted.records, notice: { gearId: granted.record.Gear_ID!, overflow: granted.overflow } };
}

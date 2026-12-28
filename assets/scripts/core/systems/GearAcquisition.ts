// @spec-source → 武將背包（倉庫）系統.md §「裝備品質與來源」；物件分類與來源追蹤欄位規格書.md §3 Source_Type
/**
 * GearAcquisition — 一般裝備的取得（純邏輯，不依賴 cc）。打仗掉落由 BattleGearDrop 接線（?gearDrop=1），其他來源尚未接。
 *
 * - 給定來源、場次鍵與種子，結果固定；機率與品質權重在 gear-acquisition.json（暫定）。
 * - 唯一編號由來源與場次鍵組成（gear:<來源>:<場次鍵>），倉庫裡已有同號就不再發。
 *   該列被分解後就認不得了，接線端要在「這一場只結算一次」的判斷之內呼叫（例如 recordBattle 的 battleClaimId 檢查之後）。
 * - 倉庫滿（規格未定，待裁）：預設不發、不動任何東西，回傳 WAREHOUSE_FULL。
 * - 兩個暫定模式寫在 gear-acquisition.json 的 modes，預設都關：
 *   pickOneOfTwo：先用 proposeGearChoices 產生兩件不同候選，再用 claimGearChoice 領其中一件；
 *     兩件候選共用同一個編號，所以同一場最多進倉庫一件。候選不存檔，靠同樣的來源、場次鍵、種子重算。
 *   overflowWhenFull：倉庫滿仍收下，回傳 overflow: true。
 *
 * Unity 對照：像 Loot Table（ScriptableObject）加一個 Roll(seed)，回傳要加進 Inventory 的那一列。
 */
import tuningJson from '../../../resources/data/gear-acquisition.json';
import { countGeneralBagSlots } from './BagDomain';
import { battleSeedOf } from './BattleResume';
import type { EquipQuality } from './EquipmentBonus';
import { GEAR_DEFINITIONS } from './GearDefinitions';
import { gearLookAllowsDrop, gearLookOn } from './GearLook';
import type { InventoryRecord } from './InventoryProjection';
import { SeededRandom } from './SeededRandom';
import { storeIntoWarehouse } from './WarehouseCapacity';

export type GearSource = 'battle' | 'advancedTask' | 'prisoner';

export interface GearSourceRule {
    sourceType: string;
    chancePercent: number;
    rarityWeights: Partial<Record<EquipQuality, number>>;
}

export const GEAR_SOURCE_RULES: Readonly<Record<GearSource, GearSourceRule>> = tuningJson.sources;

export interface GearGrantInput {
    source: GearSource;
    /** 這一次事件的唯一鍵（戰鬥用 battleClaimId）；同一鍵只發一次 */
    grantKey: string;
    seed: number;
    records: readonly InventoryRecord[];
    /** 掉落排除的格位（WEAPON／ARMOR／ACCESSORY／MOUNT／TOME／TREASURE）；不給就讀資料檔 */
    excludedSlots?: readonly string[];
    /** 兵器看得見模式（?gearLook=1）：沒圖的武器與穿不上的進階欄不進掉落池；不給就看網址 */
    gearLook?: boolean;
    /** 倉庫擴容次數 */
    expansions: number;
    /** 取得季（累計季數），供倉庫「取得時間」排序 */
    season: number;
    /** 加在編號尾巴的記號（重打舊關用），不影響擲骰結果 */
    idSuffix?: string;
}

export interface GearModes {
    pickOneOfTwo: boolean;
    overflowWhenFull: boolean;
}

export const GEAR_MODES: Readonly<GearModes> = tuningJson.modes;
export const GEAR_REPLAY_DROPS_PER_SEASON: number = tuningJson.replayDropsPerSeason;

type GearRules = Readonly<Record<GearSource, GearSourceRule>>;
type GearRollReason = 'INVALID_KEY' | 'ALREADY_GRANTED' | 'NO_DROP';

export type GearGrantResult =
    /** overflow：這件是在倉庫已滿時超收的 */
    | { ok: true; record: InventoryRecord; records: InventoryRecord[]; overflow: boolean }
    | { ok: false; reason: GearRollReason | 'WAREHOUSE_FULL' | 'CHOICE_REQUIRED' };

export type GearChoicesResult =
    | { ok: true; candidates: [InventoryRecord, InventoryRecord] }
    | { ok: false; reason: GearRollReason | 'MODE_OFF' };

export type GearClaimResult =
    | GearGrantResult
    | { ok: false; reason: 'MODE_OFF' | 'NOT_A_CANDIDATE' };

export function gearInventoryId(source: GearSource, grantKey: string): string {
    return `gear:${source}:${grantKey}`;
}

/** 依權重抽一個品質；權重 0 或缺的品質不會抽到。 */
function pickRarity(weights: Partial<Record<EquipQuality, number>>, roll: number): EquipQuality | null {
    const entries = (Object.entries(weights) as [EquipQuality, number][]).filter(([, w]) => w > 0);
    let left = roll * entries.reduce((sum, [, w]) => sum + w, 0);
    for (const [rarity, weight] of entries) {
        left -= weight;
        if (left < 0) return rarity;
    }
    return null;
}

/** 依來源規則擲出前 count 件互不相同的裝備列；不看倉庫容量。第一件與一般掉落相同。 */
function rollRecords(input: Readonly<GearGrantInput>, rules: GearRules, count: number):
    { ok: true; rolled: InventoryRecord[] } | { ok: false; reason: GearRollReason } {
    const { source, grantKey, seed, records, season } = input;
    if (!grantKey) return { ok: false, reason: 'INVALID_KEY' };
    const id = gearInventoryId(source, grantKey) + (input.idSuffix ?? '');
    if (records.some((record) => record.Inventory_ID === id)) return { ok: false, reason: 'ALREADY_GRANTED' };

    const rule = rules[source];
    const excluded: readonly string[] = input.excludedSlots ?? tuningJson.excludedSlots;
    const look = input.gearLook ?? gearLookOn();
    const random = new SeededRandom(battleSeedOf(seed, source, grantKey));
    if (random.next() * 100 >= rule.chancePercent) return { ok: false, reason: 'NO_DROP' };
    const rolled: InventoryRecord[] = [];
    while (rolled.length < count) {
        const rarity = pickRarity(rule.rarityWeights, random.next());
        const pool = GEAR_DEFINITIONS.filter((def) => def.rarity === rarity && !excluded.includes(def.slot) && (!look || gearLookAllowsDrop(def)) && !rolled.some((r) => r.Gear_ID === def.id));
        if (pool.length === 0) return { ok: false, reason: 'NO_DROP' };
        const def = pool[Math.floor(random.next() * pool.length)];
        rolled.push({
            Inventory_ID: id,
            Item_Type: 'OTHER',
            Slot_Type: 'GEAR',
            Bound_General_UID: null,
            Quantity: 1,
            Quality: def.rarity,
            Source_Type: rule.sourceType,
            Display_Bucket: 'GENERAL_BAG',
            Is_Displayed: true,
            Attributes: { Acquired_Season: season },
            Gear_ID: def.id,
            equippedBy: null,
            slotId: null,
        });
    }
    return { ok: true, rolled };
}

/** 把一列放進倉庫：滿了依模式拒收或超收。 */
function storeGear(input: Readonly<GearGrantInput>, record: InventoryRecord, modes: Readonly<GearModes>): GearGrantResult {
    const used = countGeneralBagSlots(input.records.filter((r) => !r.equippedBy));
    const overflow = !storeIntoWarehouse(used, input.expansions, 1).ok;
    if (overflow && !modes.overflowWhenFull) return { ok: false, reason: 'WAREHOUSE_FULL' };
    return { ok: true, record, records: [...input.records, record], overflow };
}

/** 擲一次裝備取得。不改輸入；成功時回傳新列與加了它的新陣列。二選一模式開著時改走候選兩步。 */
export function rollGearGrant(input: Readonly<GearGrantInput>, rules: GearRules = GEAR_SOURCE_RULES,
    modes: Readonly<GearModes> = GEAR_MODES): GearGrantResult {
    if (modes.pickOneOfTwo) return { ok: false, reason: 'CHOICE_REQUIRED' };
    const roll = rollRecords(input, rules, 1);
    return roll.ok ? storeGear(input, roll.rolled[0], modes) : roll;
}

/** 二選一第一步：產生兩件不同候選。不寫入任何東西，倉庫滿也照給（玩家可先清空位再領）。 */
export function proposeGearChoices(input: Readonly<GearGrantInput>, rules: GearRules = GEAR_SOURCE_RULES,
    modes: Readonly<GearModes> = GEAR_MODES): GearChoicesResult {
    if (!modes.pickOneOfTwo) return { ok: false, reason: 'MODE_OFF' };
    const roll = rollRecords(input, rules, 2);
    return roll.ok ? { ok: true, candidates: [roll.rolled[0], roll.rolled[1]] } : roll;
}

/** 二選一第二步：用同樣的輸入重算候選，只收其中一件。 */
export function claimGearChoice(input: Readonly<GearGrantInput>, gearId: string, rules: GearRules = GEAR_SOURCE_RULES,
    modes: Readonly<GearModes> = GEAR_MODES): GearClaimResult {
    const choices = proposeGearChoices(input, rules, modes);
    if (!choices.ok) return choices;
    const record = choices.candidates.find((c) => c.Gear_ID === gearId);
    return record ? storeGear(input, record, modes) : { ok: false, reason: 'NOT_A_CANDIDATE' };
}

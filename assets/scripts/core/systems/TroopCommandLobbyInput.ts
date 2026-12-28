// @spec-source → 總PM 12/28 統軍加成裁定；1231c 大廳端組 troopInput（學府評級、裝備增量、戰功稱號數）
/**
 * TroopCommandLobbyInput — 大廳端在開戰時整理的統軍輸入（純邏輯，不依賴 cc，不讀存檔以外的狀態）。
 *
 * 只收三個戰場讀不到、大廳才有資料的來源；其餘（六圍、名聲、官階、奧義、精力）戰場本身就讀得到。
 * 每個欄位都是「取得到才有值」：缺資料時欄位不設，戰場端強度為 0，不用別的值冒充。
 *
 * 由 GameSession.getBattleConfig 掛到戰場武將設定的 troopInput 上；戰鬥中斷撿回時會重新由名冊組出，
 * 不另存任何欄位（名冊與物件庫本來就在存檔裡）。
 */
import { gearDefinitionOf } from './GearDefinitions';
import { gearIdOfUid, deriveGeneralBackpack } from './GeneralBackpackView';
import type { InventoryRecord } from './InventoryProjection';
import { BATTLE_MILESTONES } from './BattleRecordStats';
import { readGraduateHistory } from './nurture/AcademyHouseLearning';

export interface TroopCommandLobbyInput {
    /** 學府評級（最近一次結業）：S／A／B／C；沒有結業紀錄時不設 */
    academyGrade?: string;
    /** 裝備增量總和（已穿戴的一般裝備，定義表上各屬性數值加總）；沒有穿戴時為 0 */
    equipGain?: number;
    /** 戰功稱號數（已達成且認得的里程碑數） */
    meritCount?: number;
}

/** 大廳端能讀到的武將欄位（名冊武將結構上相容）。 */
export interface TroopCommandLobbyGeneralView {
    id: string;
    academyGraduateHistory?: unknown;
    battleRecord?: { milestones?: readonly string[] };
}

/** 最近一次結業的評級；紀錄缺欄位或舊存檔沒有紀錄時回傳 undefined（不猜）。 */
export function academyGradeOfHistory(raw: unknown): string | undefined {
    const history = readGraduateHistory(raw);
    return history.length > 0 ? history[history.length - 1].grade : undefined;
}

/**
 * 一般裝備的增量總和：依 deriveGeneralBackpack 篩出該武將穿戴的格位，逐件查定義表的屬性數值加總。
 * 查不到定義的裝備不計（不猜數值）。進階欄（名馬、古書、秘寶）定義表上有數值，但戰場尚未合入面板，這裡也不計。
 */
export function equipGainOfGeneral(records: readonly InventoryRecord[], generalId: string): number {
    const backpack = deriveGeneralBackpack(records, generalId);
    let total = 0;
    for (const uid of Object.values(backpack.equipped)) {
        if (!uid) continue;
        const def = gearDefinitionOf(gearIdOfUid(records, uid));
        if (!def || ADVANCED_SLOTS.has(def.slot)) continue;
        for (const value of Object.values(def.stats)) total += typeof value === 'number' && Number.isFinite(value) ? value : 0;
    }
    return total;
}

/** 進階欄（名馬、古書、秘寶）：定義表有數值，但戰場面板尚未合入，這裡不計。 */
const ADVANCED_SLOTS: ReadonlySet<string> = new Set(['MOUNT', 'TOME', 'TREASURE']);

/** 戰功稱號數：與 MeritBadge 的 earned() 同一規則（里程碑表中已達成的項目），不受顯示開關影響。 */
export function meritCountOf(general: TroopCommandLobbyGeneralView): number {
    const ids = general.battleRecord?.milestones ?? [];
    return BATTLE_MILESTONES.filter((m) => ids.indexOf(m.id) >= 0).length;
}

/** 大廳端組統軍輸入：只帶取得到資料的欄位。 */
export function troopCommandLobbyInputOf(general: TroopCommandLobbyGeneralView, records: readonly InventoryRecord[]): TroopCommandLobbyInput {
    const grade = academyGradeOfHistory(general.academyGraduateHistory);
    return {
        ...(grade !== undefined ? { academyGrade: grade } : {}),
        equipGain: equipGainOfGeneral(records, general.id),
        meritCount: meritCountOf(general),
    };
}

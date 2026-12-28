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
import { TROOP_COMMAND_CONFIG } from './TroopCommandBonus';

export interface TroopCommandLobbyInput {
    /** 學府評級（最近一次結業）：S／A／B／C；沒有結業紀錄時不設 */
    academyGrade?: string;
    /** 歷史武將（isHistorical 為真、沒有學府評級）的學府強度；預設值在 troop-command.provisional.json 的 historical（1231d） */
    academyStrength?: number;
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
    /** 史實武將標記（generals.json 的 isHistorical === true）；子嗣與未標記者不算歷史武將 */
    isHistorical?: boolean;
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

/**
 * 歷史武將的學府強度（1231d）：歷史武將不能入學，沒有評級時視同舊底版量測的學府強度（平均＋一點，暫定）。
 * 判斷欄位：武將的 isHistorical === true（generals.json 史實武將標 true；子嗣沒有此欄位，故為 0）。
 */
export function historicalAcademyStrengthOf(general: TroopCommandLobbyGeneralView): number | undefined {
    if (general.isHistorical !== true) return undefined;
    const value = TROOP_COMMAND_CONFIG.historical?.academy?.defaultStrength;
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** 大廳端組統軍輸入：只帶取得到資料的欄位。學府評級優先；沒有評級且為歷史武將時用歷史強度。 */
export function troopCommandLobbyInputOf(general: TroopCommandLobbyGeneralView, records: readonly InventoryRecord[]): TroopCommandLobbyInput {
    const grade = academyGradeOfHistory(general.academyGraduateHistory);
    const historical = grade === undefined ? historicalAcademyStrengthOf(general) : undefined;
    return {
        ...(grade !== undefined ? { academyGrade: grade } : {}),
        ...(historical !== undefined ? { academyStrength: historical } : {}),
        equipGain: equipGainOfGeneral(records, general.id),
        meritCount: meritCountOf(general),
    };
}

/** 不經名冊的武將（敵將、內建武將）掛上同一套大廳輸入；沒有名冊資料的來源為 0。 */
export function withTroopCommandLobby<T extends TroopCommandLobbyGeneralView>(config: T): T & { troopInput: TroopCommandLobbyInput } {
    return { ...config, troopInput: troopCommandLobbyInputOf(config, []) };
}

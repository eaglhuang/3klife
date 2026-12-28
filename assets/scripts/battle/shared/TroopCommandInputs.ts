// @spec-source → 總PM 12/28 統軍加成裁定（乘在小兵攻防）；1231b 戰場接線：來源處理方式見 docs/reports/troop-command-1231b.md
/**
 * TroopCommandInputs — 統軍加成在戰場端的輸入組裝（純函式，不依賴 cc）。
 *
 * 每個來源在戰場的處理（TROOP_COMMAND_BATTLE_POLICY）：
 *   - readable：戰場拿得到資料，組輸入時會帶入。
 *   - partial：只帶入尚未生效的部分（六圍只帶 cha／pol／luk；lea／str／int 已在出生時乘進小兵）。
 *   - live-excluded：這個來源已在小兵攻防生效，組輸入時一律排除，避免重複計算。
 *   - unreadable：戰場沒有這筆資料（列清單）。係數>0 時守門測試會紅，不會默默當 0 上線。
 */
import type { TroopCommandInput, TroopCommandSourceId } from '../../core/systems/TroopCommandBonus';
import type { TroopCommandLobbyInput } from '../../core/systems/TroopCommandLobbyInput';

export type TroopCommandBattlePolicy = 'readable' | 'partial' | 'live-excluded' | 'unreadable';

/** 戰場端對每個來源的處理。改動任一項都要同步更新報告與守門測試。 */
export const TROOP_COMMAND_BATTLE_POLICY: Readonly<Record<TroopCommandSourceId, TroopCommandBattlePolicy>> = {
    /** 學府評級：大廳開戰時從名冊的結業紀錄（academyGraduateHistory）取最近一屆，經 troopInput 帶入 */
    academy: 'readable',
    /** 六圍：lea 在 BattleUnitSpawner.ts 經 scaleByLead 乘進小兵，str/int 經 leadMoraleFloor 進士氣，皆已生效 */
    stats: 'partial',
    /** 裝備：大廳依統一物件庫的穿戴列（deriveGeneralBackpack）加總定義表數值，經 troopInput 帶入；裝備數值本身未合入戰場面板 */
    equipment: 'readable',
    /** 戰法：地格戰法以 applyAttackMultiply 直接改攻擊（BattleTileBuffLifecycleManager.ts） */
    tactic: 'live-excluded',
    /** 傳承奧義：奧義傷害已生效於技能結算；這裡只計子嗣奧義槽數，不重算已生效的傷害 */
    ultimate: 'readable',
    /** 世家：兄弟齊心光環 kinAura 已在 TroopUnit.getEffectiveAttack 乘上 */
    family: 'live-excluded',
    /** 虎符：getTallyAffinityMod 已在 TroopUnit.getEffectiveAttack／Defense 乘上 */
    tally: 'live-excluded',
    /** 道具：戰場只有天氣道具（WeatherItemUseFlow.ts），沒有攻防道具數 */
    item: 'unreadable',
    /** 人脈：武將沒有人脈關係數（BeautyContest 的人脈池不屬於武將） */
    network: 'unreadable',
    /** 心情：武將沒有心情欄位（GameSession.adjustMood 只存配偶心情） */
    mood: 'unreadable',
    /** 名聲：generalFame 在武將模型上，升階效果已生效於帶兵上限與暴擊，攻防未生效 */
    fame: 'readable',
    /** 官階：generalRank 在武將模型上，升階效果已生效於帶兵上限、移動、暴擊，攻防未生效 */
    rank: 'readable',
    /** 戰功稱號：大廳依名冊 battleRecord.milestones 計已達成的稱號數，經 troopInput 帶入 */
    merit: 'readable',
    /** 血脈因子：目前戰場讀的是狂怒基因 genes，其攻防已在 BattleCombatResolver 的 getTallyAttackMod／getTallyDefenseMod 乘上 */
    bloodline: 'live-excluded',
    /** 兵種適性：resolveAptitude 已在 BattleCombatResolver.getUnitAptitude 生效 */
    aptitude: 'live-excluded',
    /** 精力：武將 vitality 占 maxVitality 的百分比，攻防未生效 */
    stamina: 'readable',
};

/** 戰場端的武將檢視（GeneralUnit 結構上相容，測試也可用假資料） */
export interface TroopCommandGeneralView {
    str: number;
    int: number;
    lea: number;
    luk: number;
    cha: number;
    pol: number;
    generalFame?: number;
    generalRank?: number;
    vitality?: number;
    maxVitality?: number;
    ultimateSlots?: readonly { inheritedFromGeneId?: string | null }[];
    /** 大廳端組好的輸入（學府評級、裝備增量、戰功稱號數）；沒有就三項都為 0 */
    troopInput?: TroopCommandLobbyInput | null;
}

/**
 * 官階換算（與 F 線對照）：武將模型存的官階為舊值 0～5，設定與顯示用 1～10，顯示值 ＝ 舊值 ＋ 1。
 * 全部換算集中在這一處；舊值 0 與 1 因此得到不同強度。沒有官階資料時回 undefined（強度 0）。
 */
export const TROOP_COMMAND_RANK_DISPLAY_OFFSET = 1;
export function troopCommandRankOf(generalRank: number | null | undefined): number | undefined {
    if (typeof generalRank !== 'number' || !Number.isFinite(generalRank)) return undefined;
    return generalRank + TROOP_COMMAND_RANK_DISPLAY_OFFSET;
}

/**
 * 由主將組出統軍輸入。只帶 readable／partial 的部分；live-excluded 與 unreadable 的欄位不設值（強度 0）。
 * 呼叫端只在 troopCommandEnabled 為真時使用它；不會改動傳入的武將。
 */
export function troopCommandInputOfGeneral(general: TroopCommandGeneralView | null | undefined): TroopCommandInput {
    if (!general) return {};
    const maxVitality = Number(general.maxVitality);
    const vitality = Number(general.vitality);
    const lobby = general.troopInput ?? {};
    const rank = troopCommandRankOf(general.generalRank);
    return {
        stats: { luk: general.luk, cha: general.cha, pol: general.pol },
        // c9 能力比：武將 str＋int＋lea（與戰場開戰時的主將數值相同）
        ability: Number(general.str) + Number(general.int) + Number(general.lea),
        ultimateCount: (general.ultimateSlots ?? []).filter((slot) => !!slot?.inheritedFromGeneId).length,
        fame: general.generalFame,
        ...(rank !== undefined ? { rank } : {}),
        stamina: Number.isFinite(maxVitality) && maxVitality > 0 && Number.isFinite(vitality) ? (100 * vitality) / maxVitality : 0,
        // 大廳端來源：有值才帶入，缺值不設（強度 0）
        ...(lobby.academyGrade !== undefined ? { academyGrade: lobby.academyGrade } : {}),
        ...(lobby.academyStrength !== undefined ? { academyStrength: lobby.academyStrength } : {}),
        ...(lobby.equipGain !== undefined ? { equipGain: lobby.equipGain } : {}),
        ...(lobby.meritCount !== undefined ? { meritCount: lobby.meritCount } : {}),
    };
}

/**
 * 守門：列出「係數>0 但戰場讀不到資料」的來源。正式設定應為空陣列。
 * 只看 unreadable；live-excluded 是刻意排除，不算問題。
 */
export function troopCommandGateProblems(coefOf: (id: TroopCommandSourceId) => number): TroopCommandSourceId[] {
    return (Object.keys(TROOP_COMMAND_BATTLE_POLICY) as TroopCommandSourceId[])
        .filter((id) => TROOP_COMMAND_BATTLE_POLICY[id] === 'unreadable' && coefOf(id) > 0);
}

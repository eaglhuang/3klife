// @spec-source → 戰法系統.md (doc_spec_0038)、奧義系統.md (doc_spec_0030)；PROG-2-1429 依建檔紀錄補標出處
/**
 * Shared skill runtime draft contracts.
 *
 * 目的：作為戰法 / 奧義共用 runtime contract 的雛型，供 client / tooling / server 未來收斂。
 * 現階段為 draft，不代表所有欄位都已接線到正式 runtime。
 */

export enum SkillSourceType {
    TigerTally = 'tiger-tally',
    Mentor = 'mentor',
    Bloodline = 'bloodline',
    SceneGambit = 'scene-gambit',
    SeedTactic = 'seed-tactic',
    Ultimate = 'ultimate',
}

export enum BattleSkillTargetMode {
    Self = 'self',
    AllySingle = 'ally-single',
    EnemySingle = 'enemy-single',
    AllyAll = 'ally-all',
    EnemyAll = 'enemy-all',
    Line = 'line',
    Fan = 'fan',
    AroundSelf = 'around-self',
    Area = 'area',
    Tile = 'tile',
    AdjacentTiles = 'adjacent-tiles',
    GlobalStage = 'global-stage',
    ReactiveSourceTarget = 'reactive-source-target',
}

export enum BattleSkillTiming {
    ActiveCast = 'active-cast',
    StartOfBattle = 'start-of-battle',
    StartOfTurn = 'start-of-turn',
    OnAttack = 'on-attack',
    OnHit = 'on-hit',
    OnCounter = 'on-counter',
    OnKill = 'on-kill',
    OnDeath = 'on-death',
    OnEnterTile = 'on-enter-tile',
    EndOfTurn = 'end-of-turn',
}

export enum TacticModuleType {
    DirectDamage = 'direct-damage',
    LineDamage = 'line-damage',
    AreaDamage = 'area-damage',
    MovementModifier = 'movement-modifier',
    ForcedMove = 'forced-move',
    TileState = 'tile-state',
    BuffApply = 'buff-apply',
    DebuffApply = 'debuff-apply',
    HealRecover = 'heal-recover',
    LinkShare = 'link-share',
    CounterReaction = 'counter-reaction',
    ActionReset = 'action-reset',
    StealthReveal = 'stealth-reveal',
    ObstacleSpawn = 'obstacle-spawn',
    ConditionalTrigger = 'conditional-trigger',
}

export enum UltimateEffectFamily {
    SelfBurst = 'self-burst',
    TeamBuff = 'team-buff',
    TeamHeal = 'team-heal',
    EnemyMassDebuff = 'enemy-mass-debuff',
    SingleExecute = 'single-execute',
    AreaBurst = 'area-burst',
    ControlOverride = 'control-override',
    SpecialRule = 'special-rule',
}

export type SkillScalingStat = 'str' | 'int' | 'lea' | 'pol' | 'cha' | 'luk';
export type BattleSkillAutoAimMode =
    | 'frontmost-enemy'
    | 'densest-line'
    | 'densest-fan'
    | 'occupied-tile'
    | 'densest-area'
    | 'adjacent-ring'
    | 'all-enemies'
    | 'all-allies';

export interface JsonListEnvelope<T> {
    version?: string;
    updatedAt?: string;
    description?: string;
    data?: T[];
}

/** 與 core/systems/TacticCondition 的 TacticCondition 同形；shared 層不引用 core，故在此宣告 */
export type TacticConditionLike =
    | { kind: 'troopType'; allowed: readonly string[] }
    | { kind: 'weather'; allowed: readonly string[] }
    | { kind: 'adjacentCount'; side: 'ally' | 'enemy'; min: number };

export interface CanonicalTacticDefinition {
    id: string;
    displayName: string;
    /** 招式文字描述的 i18n key（例如 tactic.desc.xxx）；缺就不顯示描述 */
    descKey?: string;
    category?: string;
    battleSkillId?: string | null;
    sourceType?: SkillSourceType;
    targetMode?: BattleSkillTargetMode;
    timing?: BattleSkillTiming;
    /** 條件觸發（TCOND）：全部成立才可發動；缺省代表無條件（TAC-07） */
    tcond?: readonly TacticConditionLike[];
    manualTargeting?: boolean;
    autoAimMode?: BattleSkillAutoAimMode | null;
    tacticModules?: TacticModuleType[];
    /** 是否為底排主動技（武將主動技 A，PROG-2-10495）；預設 false，只有標記者才有冷卻環與發動鈕 */
    activeSlot?: boolean;
    /** 主動技冷卻回合；暫定，PM 後續設計；沒填用 battle-support-row.json 的 defaultActiveCooldownTurns */
    activeCooldown?: number;
    cooldownNote?: string;
}

/** USPECIAL 特殊規則（ULT-10，PROG-2-1978）：kind 為白名單五項之一，參數由資料給 */
export interface UltimateSpecialRuleDef {
    kind: string;
    params?: Readonly<Record<string, number | string>>;
}

export interface CanonicalUltimateDefinition {
    id: string;
    templateId?: string;
    slot?: number;
    name: string;
    description?: string;
    unlockReincarnation?: number;
    vitalityCostPct?: number;
    scalingStat?: SkillScalingStat | null;
    exclusive?: boolean;
    inheritanceGeneId?: string;
    battleSkillId?: string | null;
    ultimateFamily?: UltimateEffectFamily | null;
    /** 資料檔實際使用的鍵（與 ultimateFamily 同值）；演出設定解析用（PROG-2-1320） */
    family?: UltimateEffectFamily | null;
    /** 團隊回復的已損 HP 比例（PM 11/22 統一：固定量 + 已損 HP × 比例，截到最大 HP）；未填視為 0 */
    teamHealMissingRatio?: number;
    /** 明寫的演出設定檔 id；資料目前沒有，缺省退回家族預設（PROG-2-1320） */
    cinematicProfile?: string | null;
    /** USPECIAL 特殊規則；缺省代表此奧義不走特殊規則（PROG-2-1978） */
    specialRule?: UltimateSpecialRuleDef | null;
    targetMode?: BattleSkillTargetMode;
    timing?: BattleSkillTiming;
    manualTargeting?: boolean;
    autoAimMode?: BattleSkillAutoAimMode | null;
}

export interface BattleSkillRequest {
    sourceType: SkillSourceType;
    ownerUid: string;
    generalTemplateId?: string | null;
    tacticId?: string | null;
    ultimateId?: string | null;
    /** 奧義的攻擊基準（UltimateDamage.ultimateAttackOf）；有值時取代一般的 scaledAttack（PROG-2-0927） */
    ultimateAttack?: number | null;
    battleSkillId: string;
    targetMode: BattleSkillTargetMode;
    timing: BattleSkillTiming;
    targetUnitUid?: string | null;
    targetTileId?: string | null;
    triggeredByUnitUid?: string | null;
    notes?: string;
}

export interface BattleSkillDefinitionDraft {
    id: string;
    sourceType: SkillSourceType;
    targetMode: BattleSkillTargetMode;
    timing: BattleSkillTiming;
    manualTargeting?: boolean;
    autoAimMode?: BattleSkillAutoAimMode | null;
    tacticModules?: TacticModuleType[];
    ultimateFamily?: UltimateEffectFamily | null;
    scalingStat?: SkillScalingStat | null;
    coefficient?: number;
    durationTurns?: number;
    maxTargets?: number;
    battleLogKey?: string | null;
    cinematicProfile?: string | null;
}

export interface SkillExecutionDelta {
    unitUid?: string;
    tileId?: string;
    deltaHp?: number;
    deltaSp?: number;
    addBuffs?: string[];
    removeBuffs?: string[];
    tileState?: string | null;
    forcedMoveSteps?: number;
    notes?: string;
}

export interface SkillExecutionResult {
    requestId: string;
    battleSkillId: string;
    applied: boolean;
    blockedReason?: string | null;
    deltas: SkillExecutionDelta[];
    battleLogLines: string[];
    /** 戰法規格代號（TDIR／TLINE／TFAN／THEAL／TBUFF／TDEBUFF），由 BattleSkillExecutor 依 profile 填入（PROG-2-0588） */
    moduleTags?: string[];
}

export function buildIdMap<T extends { id: string }>(items?: T[] | null): Map<string, T> {
    return new Map((items ?? []).map((item) => [item.id, item]));
}

/** 召喚物兵種限盾／步／弓（裁決 11/28 問 5＝A）；值對應 TroopType 字串 */
export const SUMMON_TROOPS = ['shield', 'infantry', 'archer'] as const;
export type SummonTroop = (typeof SUMMON_TROOPS)[number];

/** 召喚招式資料（掛在 BattleSkillProfile.summon） */
export interface SummonSpec {
  troop: SummonTroop;
  /** 單次召喚隊數（裁決：1） */
  count: number;
  /** 存活回合，含召喚當回合（裁決：4） */
  durationTurns: number;
  /** 同陣營同時存活的召喚物上限（裁決：3） */
  maxAlive: number;
  /** 攻防占基礎比例（裁決：0.4；現行 militia 即 40%） */
  statScale: number;
}

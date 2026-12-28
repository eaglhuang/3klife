export type GeneralTacticSlotSource =
  | 'inborn'
  | 'bloodline'
  | 'awakened'
  | 'locked'
  /** 轉蛋隨機產生的第 2、第 3 戰法（PROG-2-1168） */
  | 'gacha';

export interface GeneralTacticSlotConfig {
  slotId: string;
  tacticId: string;
  category?: string;
  source?: GeneralTacticSlotSource;
  unlockCondition?: string;
  notes?: string;
}

export interface GeneralUltimateSlotConfig {
  slot: number;
  ultimateId: string;
  unlockReincarnation: number;
  vitalityCostPct?: number;
  isExclusive?: boolean;
  inheritedFromGeneId?: string | null;
  notes?: string;
  /** 解鎖狀態（PROG-2-1059 寫入存檔）：轉數夠，或學府結業提前送；為 true 就算解鎖 */
  isUnlocked?: boolean;
  /** 奧義等級（PROG-2-1251）：重複抽到時已解鎖欄位升級；缺欄位視為 Lv 1 */
  ultLevel?: number;
}

export interface GeneralGeneratorProfileConfig {
  coreTags?: string[];
  tacticAffinity?: string[];
  ultimateArchetype?: string;
  factionBias?: string[];
  aptitudeBias?: string[];
  generationFlags?: string[];
}

export interface GeneralBloodlineProfileConfig {
  hometownRegion?: string;
  paternalSurnamePolicy?: 'fixed' | 'historical-if-known' | 'generated';
  maternalSurnamePoolId?: string;
  heritageTags?: string[];
  ancestorTemplateId?: string;
}
// @spec-source → 見 docs/cross-reference-index.md
import { Faction, TerrainType } from "../config/Constants";
import type { InheritedUltimate } from '../systems/ChildUltimateAwaken';
import { withInheritedUltimates } from '../systems/UltimateSlotUnlock';
import type { HeroElement, HeroInitialRole } from './HeroBase';
import type { AiLaneStrategy } from '../systems/AiProfiles';
import type { AiDeployPreference } from '../systems/AiDeployTroopPick';

/**
 * 武將資料模型 — 純資料，不依賴 Cocos 節點。
 * 武將的攻擊加成會透過 FormulaSystem 的 attackBonus 參數生效。
 * 六色屬性（str/int/lea）用於單挑攻擊力公式，對應 E-12/E-14。
 */
export class GeneralUnit {
  public readonly id: string;
  /** 名冊實例的原始武將模板，用於查找對應美術設定。 */
  public readonly templateId: string | null;
  public readonly name: string;
  public readonly faction: Faction;
  /** 性別文字（設定檔原值，例如 男／女），虎符適性（TRP-13）用 */
  public readonly gender?: string;
  /** 稀有度：只給頭像框決定框色 */
  public readonly rarityTier?: GeneralDetailRarityTier;
  public readonly maxHp: number;
  public currentHp: number;
  
  // 新增屬性：能量 (SP) 系統
  public readonly maxSp: number;
  public currentSp: number;

  /** 精力上限與目前值（戰場軟懲罰判定用，見 VitalityBattleGate） */
  public readonly maxVitality: number;
  public vitality: number;

  /** 六色屬性：武力（物理型單挑攻擊力首選）*/
  public readonly str: number;
  /** 六色屬性：智力（謀略型單挗首選）*/
  public readonly int: number;
  /** 六色屬性：統率（任意型皮使用）*/
  public readonly lea: number;
  /** 六色屬性：政治（內政產出公式使用）*/
  public readonly pol: number;
  /** 六色屬性：魅力（外交/商業產出公式使用）*/
  public readonly cha: number;
  /** 六色屬性：運氣（影響暴擊與閃躲機率，對應 E-11）*/
  public readonly luk: number;
  /** 進場時的名聲與將階（戰中升階的起點，PROG-2-9394）；缺欄位視為 0 */
  public readonly generalFame: number;
  public readonly generalRank: number;
  /** 大廳端開戰時組好的統軍輸入（學府評級、裝備增量、戰功稱號數）；只存在戰場記憶體，不進存檔；缺值為 undefined */
  public readonly troopInput?: import('../systems/TroopCommandLobbyInput').TroopCommandLobbyInput;

  /** 技能識別字，用於 BattleController 分派對應技能邏輯 */
  public readonly skillId: string | null;
  /** 戰場主技能識別字，供新舊 schema 過渡使用 */
  public readonly battlePrimarySkillId: string | null;
  /** 正式天賦戰法槽位，供 Battle HUD / 詳情頁共用 */
  public readonly tacticSlots: GeneralTacticSlotConfig[];
  /** 正式奧義槽位，供 Battle HUD / 詳情頁共用 */
  public readonly ultimateSlots: GeneralUltimateSlotConfig[];
  /** 轉生次數（缺值視為 1 轉）；奧義欄位依此解鎖（ULT-03） */
  public readonly rebirthCount: number | undefined;

  /** 該武將提供給同陣營兵種的攻擊加成比例（例如 0.1 = +10%） */
  public readonly attackBonus: number;
  /** AI 敵將部署的路線策略（AI武將強度 E-4／E-6，PROG-2-1463）；建立敵將時由 BattleSceneLoader 填入，null 為隨機 */
  public aiLaneStrategy: AiLaneStrategy | null = null;
  /** AI 敵將部署的兵種偏好（AI武將強度 E-3／E-4，PROG-2-1468）；建立敵將時由 BattleSceneLoader 填入，null 為全兵種隨機 */
  public aiDeployPreference: AiDeployPreference | null = null;
  /** 該武將擅長的地形，在此地形上額外提供防禦加成 */
  public readonly preferredTerrain: TerrainType;
  /** 擅長地形上的額外防禦加成比例 */
  public readonly terrainDefenseBonus: number;
  /** 戰場適性（兵種 / 地形 / 天氣，S~D）；沒有資料的維度視為 B（PROG-2-0071） */
  public readonly troopAptitude: Readonly<Record<string, string>>;
  /** 角色定位（generals.json role：Combat／Support…）；只給武器推算（攻擊特效、攻擊音效）用，不影響戰鬥數值 */
  public readonly role: string | null;
  /** 騎術等級（PROG-2-9738）：0 = 步行，1 = 騎術，2 = 精騎，3 = 神駒；有騎術的武將帶任何兵種都騎馬。資料由 generals.json 的 ridingTier 提供。 */
  public readonly ridingTier: number;
  public readonly terrainAptitude: Readonly<Record<string, string>>;
  public readonly weatherAptitude: Readonly<Record<string, string>>;
  /** 遺傳因子（粉色地形因子影響戰場地形適性，APT-09）；複本 */
  public readonly genes: GeneralGeneConfig[];
  /** 14 人血統中攜帶各粉色地形因子的祖先數（受孕時算好，APT-09） */
  public readonly pinkAncestorCounts: Readonly<Record<string, number>>;
  /** 培育繼承的祖先模板 id（bloodlineProfile.ancestorTemplateId）；英靈附體施放祖先成名奧義用（PROG-2-1603） */
  public readonly ancestorTemplateId: string | null;

  constructor(config: GeneralConfig) {
    this.id = config.id;
    this.templateId = config.templateId ?? null;
    this.name = config.name;
    this.faction = config.faction;
    this.gender = config.gender;
    this.rarityTier = config.rarityTier;
    this.maxHp = config.hp;
    this.currentHp = config.hp;
    this.maxSp = config.maxSp ?? 100;
    this.currentSp = config.initialSp ?? 0;
    // 精力（LIFE-10 戰場軟懲罰用）；缺值時視為滿值，與 BondingSetupController 的預設一致
    this.maxVitality = config.maxVitality ?? config.vitality ?? 100;
    this.vitality = config.vitality ?? this.maxVitality;
    this.battlePrimarySkillId = config.battlePrimarySkillId ?? config.skillId ?? null;
    this.skillId = this.battlePrimarySkillId;
    this.tacticSlots = [...(config.tacticSlots ?? [])];
    this.ultimateSlots = withInheritedUltimates(config.ultimateSlots, config.inheritedUltimates);
    this.rebirthCount = config.rebirthCount;
    this.str = config.str ?? config.stats?.str ?? 0;
    this.int = config.int ?? config.stats?.int ?? 0;
    this.lea = config.lea ?? config.stats?.lea ?? 0;
    this.pol = config.pol ?? config.stats?.pol ?? 0;
    this.cha = config.cha ?? config.stats?.cha ?? 0;
    this.luk = config.luk ?? config.stats?.luk ?? 0;
    this.generalFame = config.generalFame ?? 0;
    this.generalRank = config.generalRank ?? 0;
    this.troopInput = config.troopInput;
    this.attackBonus = config.attackBonus ?? 0;
    this.preferredTerrain = config.preferredTerrain ?? TerrainType.Plain;
    this.terrainDefenseBonus = config.terrainDefenseBonus ?? 0;
    this.troopAptitude = { ...(config.troopAptitude ?? {}) };
    this.role = config.role ?? null;
    this.ridingTier = Math.max(0, Math.floor(config.ridingTier ?? 0));
    this.terrainAptitude = { ...(config.terrainAptitude ?? {}) };
    this.weatherAptitude = { ...(config.weatherAptitude ?? {}) };
    this.genes = (config.genes ?? []).map((gene) => ({ ...gene }));
    this.pinkAncestorCounts = { ...(config.pinkAncestorCounts ?? {}) };
    this.ancestorTemplateId = config.bloodlineProfile?.ancestorTemplateId ?? null;
  }

  public takeDamage(value: number): void {
    this.currentHp = Math.max(0, this.currentHp - value);
  }

  public heal(value: number): void {
    this.currentHp = Math.min(this.maxHp, this.currentHp + value);
  }

  public addSp(value: number): void {
    this.currentSp = Math.min(this.maxSp, this.currentSp + value);
  }

  public isDead(): boolean {
    return this.currentHp <= 0;
  }

  public canUseSkill(): boolean {
    return this.currentSp >= this.maxSp;
  }
}

export interface GeneralGeneConfig {
  type?: string;
  id?: string;
  level?: number;
  isLocked?: boolean;
  discoveryLevel?: number;
  displayName?: string;
  description?: string;
}

export interface GeneralStatsConfig {
  str?: number;
  int?: number;
  lea?: number;
  pol?: number;
  cha?: number;
  luk?: number;
}

export type GeneralTalentRevealLevel =
  | 'HIDDEN'
  | 'TENDENCY'
  | 'RANGE'
  | 'EXACT';

export interface GeneralDualLayerStatConfig {
  base?: number;
  current?: number;
  maxPotential?: number;
  revelationLevel?: GeneralTalentRevealLevel;
  prowess?: number;
}

export type GeneralDetailStorySlot =
  | 'origin'
  | 'faction'
  | 'role'
  | 'awakening'
  | 'bloodline'
  | 'future';

export interface GeneralDetailStoryCellConfig {
  slot: GeneralDetailStorySlot;
  text: string;
}

export type GeneralDetailCrestState =
  | 'placeholder'
  | 'rumored'
  | 'revealed'
  | 'awakened';

export type GeneralDetailRarityTier =
  | 'common'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic';

export type GeneralDetailDefaultTab =
  | 'Overview'
  | 'Basics'
  | 'Stats'
  | 'Bloodline'
  | 'Skills'
  | 'Aptitude'
  | 'Extended';

export interface GeneralProfilePresentationConfig {
  defaultTab?: GeneralDetailDefaultTab;
  crestState?: GeneralDetailCrestState;
  storyStripCells?: GeneralDetailStoryCellConfig[];
  portraitCarrierShiftX?: number;
}

export interface GeneralTrainingProfileConfig {
  sourceSessionId?: string;
  phaseBlock?: string;
  mentorModeLabel?: string;
  recommendedFocus?: string[];
  graduationTags?: string[];
}

export interface SpiritFamilyStateConfig {
  hasFamilyBranch?: boolean;
  activeBranchUid?: string;
  entryLabel?: string;
}

/** 角色分類（世界觀標籤，與 rarityTier 獨立）*/
export type CharacterCategory =
  | 'civilian'
  | 'general'
  | 'famed'
  | 'mythical'
  | 'titled';

/** 祖輩曾達到的高星因子（G3 §F-3 途徑④，PROG-2-1815） */
export interface AncestralPeak {
  gene: GeneralGeneConfig;
  ancestorName: string;
}

/** 出生時記下的母系資料（G3 §F-3 途徑③，PROG-2-1817） */
export interface MaternalLine {
  motherId: string;
  /** 母親的父母，用來認舅氏 */
  motherParentIds: string[];
  factors: AncestralPeak[];
}

/** 四型性格（武將人物介面規格補遺 §1、§5；HUM-01，PROG-2-1931）：義氣 Loyal／豪爽 Brave／睿智 Wise／貪玩 Playful */
export type GeneralPersonalityType = 'Loyal' | 'Brave' | 'Wise' | 'Playful';
export type GeneralSourceType = 'Gacha' | 'Capture' | 'Mercenary';
export interface GeneralPersonality { type: GeneralPersonalityType; description?: string; }
/** 忠誠度 0~100；轉蛋來源鎖定 100（規則見 core/systems/GeneralLoyalty.ts） */
export interface GeneralLoyalty { value: number; isLocked: boolean; sourceType: GeneralSourceType; }
export interface GeneralRecentLog { timestamp: string; narrative: string; impact?: string; }
export interface GeneralSuitability { taskId: string; taskName: string; reason: string; }

export interface GeneralConfig {
  /** 性格（HUM-01）；缺值代表尚未設定 */
  personality?: GeneralPersonality;
  /** 忠誠度狀態（HUM-01；規格欄位名為 loyalty，但既有俘虜流程 loyalty 是數字，暫改名避開）；缺值時依來源補預設 */
  loyaltyState?: GeneralLoyalty;
  /** 最近一則人性化日誌（HUM-01，晨報實例化） */
  recentLog?: GeneralRecentLog;
  /** 目前最適合的任務（HUM-01，自薦推薦） */
  currentSuitability?: GeneralSuitability;
  /** 已用過家學研習或隔代復興（G2 Study_Used_Flag，兩者共用，每胎限 1 次，PROG-2-1793） */
  familyStudyUsed?: boolean;
  /** 已用過母門擇承（每胎限 1 次，與家學研習名額分開） */
  maternalStudyUsed?: boolean;
  /** 已檢定過培育中段血脈共鳴事件的回合（R12 / R24，PROG-2-9170） */
  bloodlineResonanceRoundsDone?: number[];
  /** 鎖定的首次共鳴檢定結果（依回合記錄，放棄重修時重播不重新擲骰，PROG-2-9170） */
  bloodlineResonanceOutcomes?: Record<number, import('../systems/BloodlineResonance').BloodlineResonanceLockedOutcome>;
  /** 學府結業凝練之生平白因子印記（無限累積，配種取最高星 2 枚，PROG-2-9182） */
  careerMarks?: Array<{ id: string; stars: 1 | 2 | 3 }>;
  /** 學府結業產出的藍／紅／綠因子（G09）；缺值為無 */
  academyGraduationFactors?: import('../systems/nurture/AcademyGraduationFactors').AcademyFactorRecord[];
  /** 傳承因子世代表（`顏色:鍵` → 世代數）；結業結算寫入，下一代傳承時當來源世代；缺值＝第 1 代 */
  academyFactorGenerations?: Record<string, number>;
  /** 承姓傳承者 id／其出身／主傳承者出身；子嗣誕生時寫入，見 resolveHeirOrigin；缺值為舊檔 */
  surnameFromId?: string;
  surnameOriginId?: string;
  primaryOriginId?: string;
  /** 家學點數與已結業次數（學府再入學家學層級，PROG-2-11901；舊檔缺欄位讀成零級） */
  houseLearning?: import('../systems/nurture/AcademyHouseLearning').HouseLearningState;
  /** 歷屆學府結業摘要，只留最近 maxHistory 屆（家學層級、課程偏向、榮譽稱號用） */
  academyGraduateHistory?: import('../systems/nurture/AcademyHouseLearning').AcademyGraduateRecord[];
  /** 學府結業稱號 id（依學府與評級查 academy-graduation-titles.json）；缺值為無 */
  academyGraduationTitleId?: string;
  /** 結業師恩：結業時羈絆最高的教官 id 與羈絆值（和結業因子同放道場傳承資料；結業清學府紀錄後仍在）；缺值為無 */
  academyTeacherGratitude?: import('../systems/nurture/AcademyTeacherGratitude').AcademyTeacherGratitude;
  /** 學府修業中天賦覺醒的紀錄（PROG-2-11312）；缺值為未覺醒（舊存檔相容） */
  academyTalentAwaken?: { academyId: string; level: number; stat?: 'str' | 'lea' | 'int' | 'pol' | 'cha' };
  maternalLine?: MaternalLine;
  /** 出生時記下的雙親 3★ 以上因子，供下一代判斷隔代復興；祖先冷存檔後查不到星數 */
  peakFactors?: AncestralPeak[];
  /** 隔代復興種子：祖輩 3★ 以上而雙親斷代或不足 1★ 的因子 */
  atavismSeeds?: AncestralPeak[];
  /** 運氣可見欄位（Is_Visible，運氣系統 §I）；缺值視為隱藏，見 isLukVisible */
  lukVisible?: boolean;
  id: string;
  name: string;
  alias?: string[];
  faction: Faction;
  hp: number;
  maxSp?: number;
  initialSp?: number;
  skillId?: string;
  battlePrimarySkillId?: string;
  /** 武力（物理型單挑攻擊力首選）*/
  str?: number;
  /** 智力（謀略型單挑攻擊力首選）*/
  int?: number;
  /** 統率（任意型皆使用）*/
  lea?: number;
  /** 運氣（影響暴擊與閃躲機率）*/
  luk?: number;
  attackBonus?: number;
  preferredTerrain?: TerrainType;
  terrainDefenseBonus?: number;

  templateId?: string;
  title?: string;
  /** 出身地域（史實郡縣），對應 HeroBase.originRegion */
  originRegion?: string;
  /** 核心特質標籤，對應 HeroBase.coreFactorTag */
  coreFactorTag?: string;
  /** 五行屬性，對應 HeroBase.element */
  element?: HeroElement;
  /** 初始上場定位，對應 HeroBase.initialRole */
  initialRole?: HeroInitialRole;
  /** 角色自我介紹短句，對應 HeroBase.introLine */
  introLine?: string;
  /** 立繪資源路徑，對應 HeroBase.portraitKey */
  portraitKey?: string;
  /** 戰鬥語音資源路徑，對應 HeroBase.battleVoiceKey */
  battleVoiceKey?: string;
  gender?: string;
  age?: number;
  vitality?: number;
  maxVitality?: number;
  role?: string;
  /** 哺乳方式（PROG-2-9485）；缺值＝母乳。母親產後與玩家改方式時使用 */
  /** 哺乳登記被占用擋下，下一季季結重試（PROG-2-9581） */
  nursingPending?: boolean;
  nursingMethod?: import('../../shared/family/FamilyTypes').NursingMethod;
  status?: string;
  /** 被敵國關押的紀錄（PROG-2-9140）：被哪一國關、從第幾季（totalSeasonsElapsed）開始；沒有欄位 = 沒被囚（舊檔相容） */
  captivity?: { nationId: string; sinceSeason: number };
  currentHp?: number;
  currentSp?: number;
  source?: string;
  notes?: string;
  devNote?: string;
  hiddenFlags?: string[];

  ep?: number;
  epRating?: string;
  bloodlineId?: string;
  /** 血脈歸宗：已被移植給其他版本的因子 id（V2 側的「已歸宗」）；缺欄位視為空（舊檔相容） */
  mergedOutFactors?: string[];
  /** 因子媒介（BLT-10）已對這位退役武將使用過；缺欄位視為未用（舊檔相容） */
  catalystUsed?: boolean;
  /** 將階 General_Rank 0~5（TERM-03）；缺欄位視為 0，Command_Capacity 用 */
  generalRank?: number;
  /** 名聲 General_Fame（TERM-03）；暫定直接作為 Command_Capacity 的名聲加成，缺欄位視為 0 */
  generalFame?: number;
  /** 轉數 Rebirth_Count 1~5（GCH-05）；重複抽到同名武將 +1，缺欄位視為 1 轉 */
  rebirthCount?: number;
  parentsSummary?: string;
  ancestorsSummary?: string;
  awakeningTitle?: string;
  historicalAnecdote?: string;
  /** 古文後的白話吐槽（zh-TW 原文；i18n 鍵 ui.general.quip.<id> 優先，PROG-2-10146） */
  historicalQuip?: string;
  bloodlineRumor?: string;
  crestHint?: string;
  crestState?: GeneralDetailCrestState;
  /** 稀有度，與 HeroBase.rarity / HeroRarity 對齊 */
  rarityTier?: GeneralDetailRarityTier;
  rarityLabel?: string;
  /** 角色分類：civilian 民間 / general 一般武將 / famed 名將 / mythical 神話 / titled 稱號特殊 */
  characterCategory?: CharacterCategory;
  storyStripCells?: GeneralDetailStoryCellConfig[];
  dualLayerStats?: Partial<Record<keyof GeneralStatsConfig, GeneralDualLayerStatConfig>>;
  profilePresentation?: GeneralProfilePresentationConfig;
  trainingProfile?: GeneralTrainingProfileConfig;
  spiritFamilyState?: SpiritFamilyStateConfig;
  coreTags?: string[];
  generatorProfile?: GeneralGeneratorProfileConfig;
  bloodlineProfile?: GeneralBloodlineProfileConfig;
  genes?: GeneralGeneConfig[];
  /** 14 人血統中攜帶各粉色地形因子的祖先數，key 為因子 id；舊資料沒有視為 0（APT-09） */
  pinkAncestorCounts?: Record<string, number>;

  learnedTactics?: string[];
  /** 結業後剩餘的學識點帳本（PROG-2-11575）：結業清掉修業紀錄後唯一的落點；舊資料沒有視為沒存過 */
  academyKnowledgeLedger?: import('../systems/nurture/AcademyKnowledgeLedger').AcademyKnowledgeLedger;
  /**
   * 技能持有紀錄（PROG-2-9204 SKL-M）：技能 id → 等級、熟練度與來源；戰法清單仍以 learnedTactics 為準。
   * 舊存檔沒有此欄位，讀取端補成「等級 1、來源 legacy」。
   * TODO(第二版)：天賦、職業、家族奧義的持有結構，不用暫時欄位佔位。
   */
  skillMeta?: Record<string, { level: number; xp: number; from: string; at: number }>;
  /** 技能調整值（期中方針 policy:* 等，持續到結業）；缺值視為空（PROG-2-9204） */
  skillModifiers?: { id: string; source: string; until: 'graduation' | 'manual'; appliedAt: number }[];
  /** 學府結業等途徑習得的特質 id（PROG-2-1909） */
  learnedTraits?: string[];
  inspiredTactics?: string[];
  lockedTactics?: string[];
  tacticSlots?: GeneralTacticSlotConfig[];
  /** 戰法經驗值（戰法 id → 經驗）：轉蛋重複抽到已持有的戰法時累積（PROG-2-1168） */
  tacticExp?: Record<string, number>;
  ultimateSlots?: GeneralUltimateSlotConfig[];
  /** 大廳端組的統軍輸入（只供戰場建立武將時帶入，不寫回名冊） */
  troopInput?: import('../systems/TroopCommandLobbyInput').TroopCommandLobbyInput;
  /** 孩子傳承來的奧義（既有存檔欄位，ChildUltimateAwaken 寫入）；讀取時併進奧義欄位 */
  inheritedUltimates?: InheritedUltimate[];
  /** 五階血脈傳承奧義的點亮狀態（PROG-2-0737）；缺欄位時讀取端以 normalizeUltimateState 補成初始值 */
  bloodlineUltimate?: { stageCap?: number; stageCurrent?: number };
  /** 升星累積的同名卡張數（裁決 11/09 第 8 題）；星級就是 bloodlineUltimate.stageCap */
  starUpCards?: number;

  troopAptitude?: Record<string, string>;
  /** 騎術等級 0~3，缺省 0（步行） */
  ridingTier?: number;
  terrainAptitude?: Record<string, string>;
  weatherAptitude?: Record<string, string>;
  ancestor_chain?: string[];

  /** 寒門新血前 6 回合訓練加成（小數 0.04~0.12，PROG-2-9181/9184） */
  earlyTrainingBonus?: number;
  /** 佳話聯姻「文武並濟」入學額外 TP（PROG-2-9181/9184） */
  initialBonusTp?: number;
  /** 佳話聯姻「雙星輝映」前 12 回合覺醒率加成（PROG-2-9181/9184） */
  earlyAwakenBonusPct?: number;
  /** 佳話聯姻觸發稱號 ID 列表（PROG-2-9181） */
  marriageEpithets?: string[];
  /** 天下高門求親對象標記：結緣時相性 +2（PROG-2-9193） */
  fromHighClanProposal?: boolean;

  stats?: GeneralStatsConfig;
  pol?: number;
  cha?: number;
}

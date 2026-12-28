// @spec-source → 見 docs/cross-reference-index.md
// [統一戰場入口] 定義從任何路徑進入 BattleScene 時的參數介面。
// Unity 對照：BattleEntryData / BattleSessionConfig

import { Weather, BattleTactic, TerrainGrid, TerrainType, TroopType } from './CommonEnums';

/** 天氣排程單一條目（結構與 core/systems/WeatherSchedule 的 WeatherScheduleEntry 相同，shared 不引用 core） */
export interface WeatherScheduleEntry {
  turnStart: number;
  turnEnd: number;
  weather: Weather;
}

/** encounters.json 中單一遭遇戰的設定結構 */
/**
 * 關卡保護（只調數值，不帶任何教學文字、箭頭、鎖操作或結算副作用）。
 * 敵方數值寫在關卡資料；我方開場 SP／計謀、出兵數等其餘數值沿用 GAME_CONFIG.tutorial*。
 */
export interface StageProtection {
  enemyGeneralHpRatio: number;
  /** 回合用盡算我方獲勝 */
  turnLimit: number;
  /** 敵方各回合出兵隊數，表外回合不出兵 */
  enemyDeployByTurn: readonly number[];
  /** 我方城寨血量（上限一起改）；有給就在野戰顯示城寨血條 */
  playerFortressHp?: number;
  /** 本季這一關每輸一次，下次城寨多幾點（要和 playerFortressHpCap 一起給） */
  playerFortressHpPerLoss?: number;
  /** 加到這裡為止 */
  playerFortressHpCap?: number;
  /** 開場就在場上的敵軍；只在本保護生效時取代關卡的 enemyInitialDeployment */
  initialDeployment?: readonly { type: string; lane: number }[];
  /** 上面那批敵軍站的深度（0＝我方底線）；沒給＝敵方後排 */
  initialDeployDepth?: number;
}

/** 親自指揮出征的對象：開戰時定下，結算不重挑 */
export interface PersonalSortieRef {
  readonly nationId: string;
  readonly cityId: string;
  /** 開戰那一季（totalSeasonsElapsed） */
  readonly season: number;
}

export interface EncounterConfig {
  id: string;
  /** 第一年新流程劇情關：六少年特許出戰、武力型帶隊（core/systems/FirstYearFlow） */
  firstYearStory?: boolean;
  /** 劇情關開打時出征帳本的軍糧下限（街坊送糧；只進本場帳本、不入庫） */
  sortieFoodFloor?: number;
  /** 劇情關指定帶隊（能出戰就用他） */
  storyLeadId?: string;
  /** 劇情關：六少年不看精力、任務、占用都能上 */
  storyMustFight?: boolean;
  /** 劇情關保護：新流程存檔打這關（含重打）套用 */
  protection?: StageProtection;
  /** 關卡名翻譯鍵（可選）；沒填用 battle.encounter.name.<id>（id 含連字號的鍵過不了 i18n-requests 檢查） */
  nameKey?: string;
  /** AI 難度（可選，PROG-2-0921）：easy / normal / hard / nightmare / hell；缺省為 normal */
  difficulty?: string;
  name: string;
  playerGeneralId: string;
  enemyGeneralId: string;
  /**
   * 本關俘虜名單（可選，依序遞補）：打贏後依序挑第一位「玩家未擁有、不在待處置、不在監獄」的武將當俘虜。
   * 有填時敵方主將不會被俘（落敗撤走）；整份都不可用就這關不出俘虜。沒填維持原規則（俘虜敵方主將）。
   */
  captiveGeneralIds?: string[];
  /** 世界大地圖戰役：打贏抓得到俘虜（data/capture-rules 的 worldCampaign） */
  worldCampaign?: boolean;
  /** 大地圖出征「親自指揮」要打的城；有值時結算套用出征勝敗，不記通關 */
  personalSortie?: PersonalSortieRef;
  /** 敵方軍師武將 id（可選，PROG-2-10391）：有值時戰場頂部右側顯示敵方軍師小 chip；沒填就不顯示 */
  enemyStrategistId?: string;
  /** 守方被圍了幾回合（天下征戰傳入）；不給或 0 完全沒影響，旗標 SIEGE_MORALE_FLAGS 關著時也沒影響 */
  defenderSiegeTurns?: number;
  terrain?: TerrainGrid;
  /** 對應 scene-backgrounds.json 中的 id，決定要顯示的背景圖 */
  backgroundId?: string;
  /** 戰場類型（可選，預設野戰）；攻城戰開戰時主將扣攻城壽命（PROG-2-0237）；defense＝守城戰，玩家守城、不扣壽命（PROG-2-9425） */
  battleKind?: 'field' | 'siege' | 'defense' | 'duel';
  /**
   * 極速決戰可用條件（PROG-2-9709）：'after-clear'（預設，沒標就是它：沒打贏過不可用）／'always'／'never'；
   * 守城戰（defense）與單挑（duel）不看此欄位，一律不可用。判定在 core/systems/QuickResolveGate。
   */
  allowQuickResolve?: 'always' | 'after-clear' | 'never';
  /** 極速決戰的敵方預備兵數（兵，PROG-2-9709）；沒填用 quick-resolve-config.json 的 defaultEnemyReserve，實際值再扣敵方已上場兵數 */
  enemyReserve?: number;
  /** 本關不發動任務戰法：不判定、不用掉，留到下一關 */
  holdSceneGambit?: boolean;
  /** 天氣條件（可選，預設 Clear） */
  weather?: Weather | string;
  /** 天氣排程（可選）；有值時每回合依排程切換天氣（PROG-2-0401） */
  weatherSchedule?: WeatherScheduleEntry[];
  /** 場景戰法（可選，預設 Normal） */
  battleTactic?: BattleTactic;
  /** 我軍裝備 ID 列表（預留） */
  playerEquipment?: string[];
  /** 敵軍裝備 ID 列表（預留） */
  enemyEquipment?: string[];
  /** 天下征鋒的 BOSS 關（PROG-2-2101）：不進大廳開戰關卡清單，只能從極限任務入口出戰 */
  extreme?: boolean;
  /** 所屬連環破主鏈 id（PROG-2-0215）；沒有就是獨立關卡 */
  chainId?: string;
  /** 主鏈內順序，越小越前面（PROG-2-0215） */
  order?: number;
  /** 所屬全球征途階段 id（MVP-13）；沒有就是第一階段 */
  campaignStage?: string;
  /** 四主題關卡代號（doc_spec_0353，PROG-2-2131）：Canyon／Floodgate／Night_Raid／Ambush */
  stageThemeId?: string;
  /** 必備對策標籤（關卡設計 §D-2，PROG-2-1763）；缺任一即「高風險，仍可挑戰」 */
  requiredLoadout?: string[];
  /** 高建議對策標籤（關卡設計 §D-2，PROG-2-1763）；只缺這些為「缺少」 */
  highlyRecommendedLoadout?: string[];
  /** 推薦對策槽位數（關卡設計 §E-3，PROG-2-11212）；沒寫以必備對策數為準 */
  recommendedSlotCount?: number;
  /** 關卡主題（例如攻城、夜襲）；戰前偵查面板的核心機制（PROG-2-2076） */
  theme?: string;
  /** 致命威脅標籤（例如騎兵衝擊）；戰前偵查面板的風險標籤（PROG-2-2076） */
  riskTags?: string[];
  /** 敵軍開場布陣（PROG-2-9420）：開戰時在敵方後排生成；type 是 TroopType 字串，lane 從 0 起算 */
  enemyInitialDeployment?: { type: string; lane: number }[];
  /** 關卡回合上限（PROG-2-9423）；不設定就用全域上限 */
  turnLimit?: number;
  /** 回合用盡時的判定（PROG-2-9423）：'by-damage' 依戰果、'enemy-win'／'player-win' 固定勝方；預設 'enemy-win' */
  timeUpRule?: 'by-damage' | 'enemy-win' | 'player-win';
}

/**
 * 統一的戰場入口參數。
 * 無論從大廳正式進入、QA 工具 preview、或「再來一場」replay，
 * BattleScene.start() 都透過此介面取得完整的戰鬥設定。
 */
export interface IBattleEntryParams {
  /** 入口來源：lobby = 大廳正式入口, preview = QA 工具 / preview target 5, replay = 再來一場, qa = 網頁 ?qaBattle=1 直進戰場（PROG-2-9127） */
  entrySource: 'lobby' | 'preview' | 'replay' | 'qa';

  /** 守方被圍了幾回合（天下征戰傳入）；不給或 0 沒影響 */
  defenderSiegeTurns?: number;

  /** 天下戰事守城戰的戰事代號；有值時結算走 LordWarDefense，不算年終守城 */
  lordWarId?: string;

  /** 現場產生、不在 encounters.json 的關卡（親自指揮出征）；整份帶著走，撿回接續時還是同一場 */
  runtimeEncounter?: EncounterConfig;

  /** 遭遇戰 ID（對應 encounters.json） */
  encounterId: string;

  /** 我軍主將 ID */
  playerGeneralId: string;
  /** 敵軍主將 ID */
  enemyGeneralId: string;

  /** 我軍裝備 ID 列表（預留） */
  playerEquipment?: string[];
  /** 敵軍裝備 ID 列表（預留） */
  enemyEquipment?: string[];

  /** 玩家選定的虎符卡組（卡片 ID = tacticId，依序上手，最多 4 張）。為空或全部無效時使用 demo 預設卡組 */
  selectedCardIds?: string[];

  /** 天氣 */
  weather: Weather;
  /** 天氣排程（可選）；覆蓋 encounter 設定（PROG-2-0401） */
  weatherSchedule?: WeatherScheduleEntry[];
  /** AI 難度（可選，PROG-2-0921）；有值時優先於遭遇資料 */
  aiDifficulty?: string;
  /** 戰場戰法 */
  battleTactic: BattleTactic;
  /** 背景 ID（覆蓋 encounter 設定；為空時由 encounter 決定） */
  backgroundId?: string;
  /** 首戰教學戰：開啟教學提示浮窗（PROG-2-0241）；預設關閉 */
  tutorial?: boolean;
  /** 全球征途階段 id（MVP-13）；由 GameSession.resolveCampaignStage 驗證後帶入，戰場流程尚未讀取 */
  campaignStageId?: string;
  /** 敵軍只出這些兵種（可選，PROG-2-9127，QA 直進入口用）；沒有就照敵將 Profile／虎符配發，正式入口不帶 */
  enemyDeployTroops?: TroopType[];
  /** 我方主將開場生命（可選，PROG-2-9391，QA 直進入口用）；超過生命上限就當成滿血，正式入口不帶 */
  qaPlayerGeneralHp?: number;
  /** 敵方主將開場生命（可選，PROG-2-9391，QA 直進入口用）；規則同上 */
  qaEnemyGeneralHp?: number;
  /** 我方主將進場名聲（可選，PROG-2-9394，QA 直進入口用）：驗證戰中升階用，只影響這一場，不寫存檔；正式入口不帶 */
  qaPlayerGeneralFame?: number;
  /** 僅 qa 直進入口：我方主將只帶這一招奧義且開戰 SP 全滿（拍片／實點用） */
  qaPlayerUltimateId?: string;
  /** 盟軍援軍（PROG-2-12169）：第 2 回合自動到場、全自動作戰；沒有就不帶。troop 是 TroopType 字串 */
  allyAid?: { generalName: string; nationName: string; troop: string; ref?: { battleId: string; nationId: string; generalId: string; enemyNationId?: string } };
  /** 英靈夢回教學戰的傳說英靈（OPEN-13）：只有教學戰帶入，勝利時產出初始虎符；預設沒有 */
  teachingSpirit?: { spiritId: string; spiritName: string; geneIds: readonly string[] } | null;
}

/** 戰場頂部關卡標題：沿用版面字距，字與字之間留空格 */
export function formatBattleStageTitle(name: string | undefined, localizedName?: string): string {
  if (localizedName) return localizedName;
  return Array.from((name ?? '').replace(/\s+/g, '')).join(' ');
}

/** QA 工具 / preview target 5 使用的預設參數 */
export const DEFAULT_BATTLE_ENTRY_PARAMS: IBattleEntryParams = {
  entrySource: 'preview',
  encounterId: 'encounter-001',
  playerGeneralId: 'zhang-fei',
  enemyGeneralId: 'lu-bu',
  playerEquipment: [],
  enemyEquipment: [],
  selectedCardIds: [],
  weather: Weather.Clear,
  battleTactic: BattleTactic.Normal,
};

// ─── 中文映射表（用於 log 輸出）─────────────────────────────────────────────

export const TERRAIN_LABEL: Readonly<Record<TerrainType, string>> = {
  [TerrainType.Plain]: '平原',
  [TerrainType.River]: '水域',
  [TerrainType.Mountain]: '山地',
  [TerrainType.Fortress]: '關隘',
  [TerrainType.Desert]: '沙漠',
  [TerrainType.Forest]: '林地',
};

export const WEATHER_LABEL: Record<Weather, string> = {
  [Weather.Clear]: '晴天',
  [Weather.Rain]: '雨天',
  [Weather.Fog]: '大霧',
  [Weather.Windy]: '大風',
  [Weather.Night]: '夜戰',
  [Weather.Thunder]: '雷暴',
  [Weather.Snow]: '雪天',
  [Weather.Sandstorm]: '沙塵',
};

const TACTIC_LABEL: Record<BattleTactic, string> = {
  [BattleTactic.Normal]: '普通',
  [BattleTactic.FireAttack]: '火攻',
  [BattleTactic.FloodAttack]: '水淹',
  [BattleTactic.RockSlide]: '落石',
  [BattleTactic.AmbushAttack]: '伏擊',
  [BattleTactic.NightRaid]: '夜襲',
  [BattleTactic.Siege]: '攻城戰',
};

/** 戰法的簡短中文名（夜襲、火攻…）；未知值原樣回傳。 */
export function battleTacticLabel(tactic: BattleTactic): string {
  return TACTIC_LABEL[tactic] ?? tactic;
}

const SOURCE_TAG: Record<IBattleEntryParams['entrySource'], string> = {
  lobby: '大廳進入戰場',
  preview: 'QA工具進入戰場',
  replay: '再來一場',
  qa: 'QA直進戰場',
};

const PARAM_TAG: Record<IBattleEntryParams['entrySource'], string> = {
  lobby: '正式參數',
  preview: '預設參數',
  replay: '重播參數',
  qa: 'QA網址參數',
};

/**
 * 將 IBattleEntryParams 格式化為 console log 用的完整字串。
 *
 * 範例輸出：
 * ```
 * [大廳進入戰場] 正式參數為：我軍主將(張飛) 帶虎符軍隊: 虎豹騎/陷陣營/大戟士/連弩手,
 *   敵軍 呂布, 天氣: 晴天, 遭遇戰: encounter-001, 戰法: 普通
 * ```
 */
export function formatBattleEntryLog(
  params: IBattleEntryParams,
  extra?: {
    playerName?: string;
    enemyName?: string;
    encounterName?: string;
    cardNames?: string[];
  },
): string {
  const tag = SOURCE_TAG[params.entrySource] ?? params.entrySource;
  const paramTag = PARAM_TAG[params.entrySource] ?? '參數';
  const pName = extra?.playerName ?? params.playerGeneralId;
  const eName = extra?.enemyName ?? params.enemyGeneralId;
  const encName = extra?.encounterName ?? params.encounterId;
  const cards = extra?.cardNames?.join('/') || '(預設卡組)';
  const weather = WEATHER_LABEL[params.weather] ?? params.weather;
  const tactic = TACTIC_LABEL[params.battleTactic] ?? params.battleTactic;
  const pEquip = params.playerEquipment?.length ? params.playerEquipment.join('/') : '(無裝備)';
  const eEquip = params.enemyEquipment?.length ? params.enemyEquipment.join('/') : '(無裝備)';

  return `[${tag}] ${paramTag}為：我軍主將(${pName}) 裝備: ${pEquip}, 帶虎符軍隊: ${cards}, 敵軍 ${eName} 裝備: ${eEquip}, 天氣: ${weather}, 遭遇戰: ${encName}, 戰法: ${tactic}`;
}

/**
 * 首戰教學戰（PROG-2-0241）：玩家還沒通關任何關卡時，大廳開的第一場戰鬥開啟教學提示。
 * 通關過任何一關後就不再是教學戰。
 */
export function isTutorialBattle(clearedStageIds: readonly string[]): boolean {
    return clearedStageIds.length === 0;
}

/**
 * 首戰出戰前先開戰前編成視窗（PROG-2-9912）：教學戰且有關卡資料時才要先編成；
 * 沒有關卡資料時沒有推薦可預填，照舊直接進戰場。
 */
export function firstBattleOpensLoadout(clearedStageIds: readonly string[], hasEncounter: boolean): boolean {
    return hasEncounter && isTutorialBattle(clearedStageIds);
}

/**
 * 出征編制視窗「本次已確認」旗標（出征編制視窗規格 §7.2，PROG-2-11953）：只在記憶體、不存檔。
 * - 有關卡（encounter）且本次尚未確認 → 出戰前先開編制視窗；沒有關卡（純預覽）維持直接進戰場。
 * - 按「出征」確認 → 記下目前關卡；模式彈窗按「返回」不動旗標（不重開編制，避免確認→模式選擇→又開編制的無限循環）。
 * - 取消編制視窗、戰鬥結束回大廳、換了關卡 → 旗標歸零。
 */
export class SortieLoadoutGate {
    private _confirmedEncounterId: string | null = null;

    /** 旗標：本次出征是否已確認編制 */
    get confirmed(): boolean {
        return this._confirmedEncounterId !== null;
    }

    /** 這一關出戰前是否要先開編制視窗 */
    needsLoadout(encounterId: string | null | undefined): boolean {
        if (!encounterId) return false;
        return this._confirmedEncounterId !== encounterId;
    }

    /** 按「出征」確認編制 */
    confirm(encounterId: string | null | undefined): void {
        this._confirmedEncounterId = encounterId ?? null;
    }

    /** 取消編制視窗、戰鬥結束或換關卡時重置 */
    reset(): void {
        this._confirmedEncounterId = null;
    }
}

/**
 * 出陣前是否詢問戰前偵查（LVL-03）：教學戰直接開打、不跳偵查；一般關卡照舊詢問。
 */
export function shouldAskScoutBeforeSortie(clearedStageIds: readonly string[]): boolean {
    return !isTutorialBattle(clearedStageIds);
}

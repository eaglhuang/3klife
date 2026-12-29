import { peakCurveName, type PeakCurveSubject } from '../../core/systems/PeakCurve';
import type {
    GeneralConfig,
    GeneralDetailCrestState,
    GeneralDetailDefaultTab,
    GeneralDetailRarityTier,
    GeneralDetailStoryCellConfig,
    GeneralDetailStorySlot,
    GeneralTalentRevealLevel,
    GeneralStatsConfig,
} from '../../core/models/GeneralUnit';
import { getUIRarityMarkLabel, normalizeUIRarityMarkLabel } from '../core/UIRarityMark';
import { personalityBadgeOf, type PersonalityBadgeView } from '../core/UIPersonalityBadge';
import { resolveGeneralPortraitResources } from '../../core/systems/GeneralArtPaths';
import { isLukVisible } from '../../core/systems/LuckVisibility';
import { careerTagLabelOf } from '../../core/systems/CareerTag';
import type { FemaleSource } from '../../core/systems/FemaleSource';
import { femaleSourcePresentationOf } from '../../core/systems/FemaleSourcePresenter';
import { NATION_DEFS } from '../../core/systems/RivalNations';
import { PERSON_PAGE_TABS, mapGeneralReadModel, type GeneralReadModel, type PersonPageTab } from '../../core/systems/GeneralReadModel';
import { buildGeneralCommandRows, type GeneralCommandRow } from '../../core/systems/GeneralCommandPanel';
import { deriveGeneralBackpack, gearIdOfUid, gearNameOfUid } from '../../core/systems/GeneralBackpackView';
import { buildGearPageSlots, type GearSlotView } from '../../core/systems/GearPageSlots';
import type { InventoryRecord, InventoryViews } from '../../core/systems/InventoryProjection';
import { equippedTalismanSlot, type TalismanSlotView } from '../../core/systems/TalismanSlotView';
import { buildGeneralTallySummary, type GeneralTallySummary } from '../../core/systems/GeneralTallySummary';
import type { BattleRecordLike } from '../../core/systems/BattleRecordStats';
import { buildEquipPageSegments, type EquipPageSegments } from '../../core/systems/EquipPageSegments';
import { buildHeirloomCardView, type HeirloomCardView } from '../../core/systems/HeirloomCardView';
import type { PlayerInventory } from '../../core/systems/PlayerInventory';
import { resolveRarityTier } from '../../core/utils/RarityResolver';
import { resolveCommercialBand } from '../../core/utils/CommercialRarityBand';
import { UNNAMED_BLOODLINE, bloodlineDisplayName, playerFacingNote } from '../../core/utils/PlayerFacingText';
import { anyStatCapped, battleCapStarNote, innateStatOf, percentStatOf, powerStatDisplay, powerStatOf, type LayeredStatKey } from '../../core/systems/StatLayers';
import { FATE_LORE_FLAGS } from '../../core/config/FateLoreVisibility';
import { isLineBlockedFor } from '../../core/systems/AdultGate';

/** 年齡加上器局巔峰曲線（培育武將才有，PROG-2-1822）；格子窄，只放曲線名 */
function ageWithPeakCurve(config: { age?: number }): string {
    const curve = peakCurveName(config as unknown as PeakCurveSubject);
    const age = Math.floor(config.age as number);
    return curve ? ovText('ui.general.overview.ageCurve', age, curve) : ovText('ui.general.overview.age', age);
}

export interface GeneralDetailOverviewData {
    header: {
        title: string;
        name: string;
        meta: string;
    };
    summary: {
        epValue: string;
        vitalityValue: string;
    };
    cards: {
        coreStatsSummary: string;
        roleSummary: string;
        traitSummary: string;
        bloodlineTitle: string;
        bloodlineName: string;
        awakeningLabel: string;
        awakeningProgress: number;
        personalityValue: string;
        bloodlineBody: string;
        biographyBody: string;
        /** 古文後白話吐槽（PROG-2-10146）；沒有則空字串 */
        biographyQuip: string;
        biographyQuipKey: string;
        crestTitle: string;
        crestHint: string;
        crestState: GeneralDetailCrestState;
        storyCells: GeneralDetailStoryCellConfig[];
    };
}

export interface GeneralDetailOverviewContentState {
    headerTitle: string;
    headerName: string;
    headerMeta: string;
    /** 性格圓徽（HUM-02）；沒有性格時不顯示 */
    personalityBadge?: PersonalityBadgeView | null;
    rarityLabel: string;
    rarityTier: GeneralDetailRarityTier;
    /** 商業化 7 色展示層（不回寫戰力）；標籤與色值取自 CommercialRarityBand */
    commercialRarityLabel: string;
    commercialRarityColor: string;
    backgroundResource: string;
    overviewModeBadgeLabel: string;
    coreStatsTitle: string;
    coreStatsValue: string;
    roleTitle: string;
    roleValue: string;
    traitTitle: string;
    traitValue: string;
    bloodlineTitle: string;
    bloodlineName: string;
    awakeningLabel: string;
    awakeningProgress: number;
    personalityLabel: string;
    personalityValue: string;
    bloodlineCardTitle: string;
    bloodlineBody: string;
    biographyBody: string;
    biographyQuip?: string;
    biographyQuipKey?: string;
    footerTitle: string;
    crestTitle: string;
    crestHint: string;
    crestState: GeneralDetailCrestState;
    /** 人物頁 §10 讀取模型（GDUI-13，PROG-2-1024）：缺漏欄位為 NO_DATA，不影響既有欄位 */
    readModel: GeneralReadModel;
    /** 將頁「名聲／官職／統領軍勢」五列（PROG-2-1213、TSK-06）；官職暫為 null（顯示 —） */
    commandPanelRows: GeneralCommandRow[];
    /** character_v3 將分頁身份欄（陣營、職能、狀態、性別、年齡、壽命、精力、名聲） */
    identity: GeneralDetailIdentityView;
    /** 兵分頁虎符槽（PROG-2-1026）：由統一物件庫視圖推導，沒有視圖時為 EMPTY */
    tallySlot: TalismanSlotView;
    /** 虎符戰記摘要（general-tally-summary，PROG-2-1344）：虎符、兵種傾向、近期戰績三行；畫面渲染另卡 */
    tallySummary: GeneralTallySummary;
    /** 生活技能卡的資料來源（QLIFE-03，PROG-2-10343）：武將 id 與五維，供帳本查經驗或以屬性推導起始等級 */
    lifeSkillSource?: { generalId: string; stats: Record<string, number> };
    /** 寶頁一般裝備 2x3 格位（PROG-2-1037）：由統一物件庫列依武將 uid 推導，沒有列時六格皆為未解鎖或空 */
    gearSlots: GearSlotView[];
    /** 寶頁傳家寶卡（TSK-04，PROG-2-1389）；倉庫數量，尚未綁定到單一武將 */
    heirloomCard: HeirloomCardView;
    equipSegments: EquipPageSegments;
    crestFaceResource?: string;
    crestGlyphPrimary: string;
    crestGlyphSecondary: string;
    storyCells: Record<GeneralDetailStorySlot, string>;
    dualLayerStats: Record<keyof GeneralStatsConfig, {
        talent: {
            base: number | null;
            current: number | null;
            maxPotential: number | null;
            revelationLevel: GeneralTalentRevealLevel;
        };
        prowess: number | null;
    }>;
    profilePresentation: {
        defaultTab: GeneralDetailDefaultTab;
        crestState: GeneralDetailCrestState;
        storyStripCells: Record<GeneralDetailStorySlot, string>;
    };
    trainingProfile?: {
        sourceSessionId?: string;
        phaseBlock?: string;
        mentorModeLabel?: string;
        recommendedFocus: string[];
        graduationTags: string[];
    };
    portraitResource: string;
    portraitFallbackResources?: readonly string[];
}

const OVERVIEW_STAT_KEYS: Array<keyof GeneralStatsConfig> = ['str', 'int', 'lea', 'pol', 'cha', 'luk'];

const STORY_SLOT_ORDER: GeneralDetailStorySlot[] = [
    'origin',
    'faction',
    'role',
    'awakening',
    'bloodline',
    'future',
];

/**
 * 武將人物總覽畫面文案（T13）。值是 i18n 鍵，畫面字串經 ovText 取用。
 * zh-TW 為基底；英日譯文在 assets/resources/i18n/parts/T13.*.json，分檔載入器接上後生效。
 * 不在這裡判斷的內部代號（陣營／定位／狀態的原始值）與「未定」判斷字樣，仍保留原樣。
 */
export const GENERAL_OVERVIEW_TEXT_ZH_TW: Readonly<Record<string, string>> = {
    'ui.general.overview.origin': '出身',
    'ui.general.overview.awakening': '覺醒',
    'ui.general.overview.bloodline': '血脈',
    'ui.general.overview.faction.player': '蜀漢',
    'ui.general.overview.faction.ours': '我軍',
    'ui.general.overview.faction.neutral': '在野',
    'ui.general.overview.role.Combat': '先鋒',
    'ui.general.overview.role.Support': '支援',
    'ui.general.overview.role.Hybrid': '全能',
    'ui.general.overview.role.Mentor': '教官',
    'ui.general.overview.status.Active': '活躍',
    'ui.general.overview.status.Young': '少壯',
    'ui.general.overview.status.Retired': '退隱',
    'ui.general.overview.status.Injured': '負傷',
    'ui.general.overview.status.Mystery': '幼年未開蒙',
    'ui.general.overview.status.Unveiled': '已開蒙',
    'ui.general.overview.terrain.plain': '平原',
    'ui.general.overview.terrain.river': '河岸',
    'ui.general.overview.terrain.mountain': '山地',
    'ui.general.overview.terrain.fortress': '城塞',
    'ui.general.overview.terrain.desert': '荒漠',
    'ui.general.overview.terrain.forest': '林地',
    'ui.general.overview.terrain.water': '水域',
    'ui.general.overview.terrain.aptitude': '{0}適性',
    'ui.general.overview.crest.placeholder': '命紋待啟',
    'ui.general.overview.crest.rumored': '命紋傳聞',
    'ui.general.overview.crest.revealed': '命紋顯現',
    'ui.general.overview.crest.awakened': '命紋覺醒',
    'ui.general.overview.crestHint.placeholder': '命紋尚未顯形。',
    'ui.general.overview.crestHint.revealed': '命紋輪廓已清晰浮現，仍保留一層內斂霧光。',
    'ui.general.overview.crestHint.rumored': '僅能辨識輪廓與玉印氣息，細節仍待驗證。',
    'ui.general.overview.crestHint.awakened': '命紋已與祖脈共鳴，外圈與中紋同步亮起。',
    'ui.general.overview.crestGlyph.secondaryEmpty': '血脈命紋',
    'ui.general.overview.bloodlineTitle': '祖紋',
    'ui.general.overview.bloodlineCardTitle': '血脈',
    'ui.general.overview.bloodline.pending': '血脈未定',
    'ui.general.overview.awakeningLabel': '覺醒傾向',
    'ui.general.overview.personalityLabel': '印象',
    'ui.general.overview.personality.default': '豪烈直進 / 正面破敵',
    'ui.general.overview.ep.epRating': 'EP 評級 {0}',
    'ui.general.overview.ep.unknown': 'EP 未定',
    'ui.general.overview.vitality.unknown': '命力未定',
    'ui.general.overview.modeBadge': '血脈總覽',
    'ui.general.overview.coreStatsTitle': '核心屬性',
    'ui.general.overview.roleTitle': '戰場定位',
    'ui.general.overview.traitTitle': '性格氣質',
    'ui.general.overview.trait.highMorale': '戰意高張',
    'ui.general.overview.trait.riseMorale': '戰意漸起',
    'ui.general.overview.trait.waitMorale': '戰意待聚',
    'ui.general.overview.trait.charge': '衝鋒增傷',
    'ui.general.overview.trait.pending': '氣質描述待補',
    'ui.general.overview.roleSummary.front': '前排突破',
    'ui.general.overview.roleSummary.breakFormation': '破陣主攻',
    'ui.general.overview.roleSummary.support': '策應補位',
    'ui.general.overview.roleSummary.pending': '定位未定',
    'ui.general.overview.focus.str': '校場操練',
    'ui.general.overview.focus.int': '講武堂研經',
    'ui.general.overview.focus.lea': '沙盤推演',
    'ui.general.overview.focus.pol': '市集巡視',
    'ui.general.overview.focus.cha': '名士清談',
    'ui.general.overview.gender.male': '男',
    'ui.general.overview.gender.female': '女',
    'ui.general.overview.age': '{0} 歲',
    'ui.general.overview.ageCurve': '{0} 歲・{1}',
    'ui.general.overview.bio.pending': '{0}以{1}之姿活躍於{2}戰局，人物傳記待補。',
    'ui.general.overview.name.unnamed': '無名武將',
    'ui.general.overview.name.fallback': '名將',
    'ui.academy.ux.stat_short.str': '武',
    'ui.academy.ux.stat_short.lea': '統',
    'ui.academy.ux.stat_short.cha': '魅',
    'ui.academy.ux.stat_short.int': '智',
    'ui.academy.ux.stat_short.pol': '政',
    'ui.general.overview.stat.luk': '運',
    'ui.general.ux.id_unknown': '未知',
    'ui.general.overview.crestGlyph.suffix': '{0}命紋',
};

let overviewTextLookup: ((key: string) => string | undefined) | undefined;

/** 分檔載入器接上後呼叫，把語系查表注入；未呼叫時一律用 zh-TW 基底 */
export function setGeneralOverviewTextLookup(lookup?: (key: string) => string | undefined): void {
    overviewTextLookup = lookup;
}

function ovText(key: string, ...args: (string | number)[]): string {
    const localized = overviewTextLookup?.(key);
    const template = localized && localized !== key ? localized : (GENERAL_OVERVIEW_TEXT_ZH_TW[key] ?? key);
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

const STORY_SLOT_FALLBACK: Record<GeneralDetailStorySlot, (config: GeneralConfig) => string> = {
    origin: (config) => shortenText(config.historicalAnecdote, 10) || shortenText(config.title, 8) || ovText('ui.general.overview.origin'),
    faction: (config) => shortenText(config.source, 10) || formatFaction(config.faction),
    role: (config) => buildRoleSummary(resolveStat(config, 'str'), resolveStat(config, 'int'), resolveStat(config, 'lea')),
    awakening: (config) => shortenText(config.awakeningTitle, 10) || ovText('ui.general.overview.awakening'),
    bloodline: (config) => shortenText(config.bloodlineRumor, 10) || formatBloodlineDisplayName(config.bloodlineId, ovText('ui.general.overview.bloodline')),
    future: (config) => formatRole(config.role),
};

const FACTION_DISPLAY: Record<string, string> = {
    player: 'ui.general.overview.faction.ours',
    enemy: 'ui.general.overview.faction.neutral',
    neutral: 'ui.general.overview.faction.neutral',
};

const ROLE_DISPLAY: Record<string, string> = {
    Combat: 'ui.general.overview.role.Combat',
    Support: 'ui.general.overview.role.Support',
    Hybrid: 'ui.general.overview.role.Hybrid',
    // CanonicalRole 的 Mentor（教官型武將）；沒對到時會直接漏出英文
    Mentor: 'ui.general.overview.role.Mentor',
};

const STATUS_DISPLAY: Record<string, string> = {
    Active: 'ui.general.overview.status.Active',
    Young: 'ui.general.overview.status.Young',
    Retired: 'ui.general.overview.status.Retired',
    Injured: 'ui.general.overview.status.Injured',
    Mystery: 'ui.general.overview.status.Mystery',
    Unveiled: 'ui.general.overview.status.Unveiled',
};

const TERRAIN_DISPLAY: Record<string, string> = {
    plain: 'ui.general.overview.terrain.plain',
    river: 'ui.general.overview.terrain.river',
    mountain: 'ui.general.overview.terrain.mountain',
    fortress: 'ui.general.overview.terrain.fortress',
    desert: 'ui.general.overview.terrain.desert',
    forest: 'ui.general.overview.terrain.forest',
    water: 'ui.general.overview.terrain.water',
};

const CREST_TITLE_DISPLAY: Record<GeneralDetailCrestState, string> = {
    placeholder: 'ui.general.overview.crest.placeholder',
    rumored: 'ui.general.overview.crest.rumored',
    revealed: 'ui.general.overview.crest.revealed',
    awakened: 'ui.general.overview.crest.awakened',
};

export function buildGeneralDetailOverview(config: GeneralConfig, femaleSource: FemaleSource | null = null): GeneralDetailOverviewData {
    const str = resolveStat(config, 'str');
    const int = resolveStat(config, 'int');
    const lea = resolveStat(config, 'lea');
    const pol = resolveStat(config, 'pol');
    const cha = resolveStat(config, 'cha');
    const luk = resolveStat(config, 'luk');
    const maxSp = config.maxSp ?? 100;
    const currentSp = config.currentSp ?? config.initialSp ?? 0;
    const crestState = resolveCrestState(config);

    return {
        header: {
            // 沒有稱號就留空，不可借用特定武將的稱號當預設（彭羕之女曾因此顯示「燕人猛將」）
            title: mask(config.title, ''),
            name: mask(config.name, ovText('ui.general.overview.name.unnamed')),
            meta: buildHeaderMeta(config, femaleSource),
        },
        summary: {
            epValue: config.ep !== undefined
                ? `${config.ep}${config.epRating ? ` / ${config.epRating}` : ''}`
                : ovText('ui.general.overview.ep.unknown'),
            vitalityValue: config.vitality !== undefined && config.maxVitality !== undefined
                ? `${config.vitality} / ${config.maxVitality}`
                : ovText('ui.general.overview.vitality.unknown'),
        },
        cards: {
            coreStatsSummary: [
                `${ovText('ui.academy.ux.stat_short.str')} ${powerStatDisplay(config, 'str', undefined, 'star') ?? formatStatValue(str)}`,
                `${ovText('ui.academy.ux.stat_short.lea')} ${powerStatDisplay(config, 'lea', undefined, 'star') ?? formatStatValue(lea)}`,
                `${ovText('ui.academy.ux.stat_short.cha')} ${powerStatDisplay(config, 'cha', undefined, 'star') ?? formatStatValue(cha)}`,
                `${ovText('ui.academy.ux.stat_short.int')} ${powerStatDisplay(config, 'int', undefined, 'star') ?? formatStatValue(int)}`,
                `${ovText('ui.academy.ux.stat_short.pol')} ${powerStatDisplay(config, 'pol', undefined, 'star') ?? formatStatValue(pol)}`,
                `${ovText('ui.general.overview.stat.luk')} ${isLukVisible({ isVisible: config.lukVisible }) ? formatStatValue(luk) : ovText('ui.general.ux.id_unknown')}`,
            ].join(' / ') + (anyStatCapped([config]) ? `\n${battleCapStarNote((k) => ovText(k))}` : ''),
            roleSummary: buildRoleSummary(str, int, lea),
            traitSummary: buildTraitSummary(config, currentSp, maxSp),
            bloodlineTitle: ovText('ui.general.overview.bloodlineTitle'),
            bloodlineName: formatBloodlineDisplayName(config.bloodlineId, UNNAMED_BLOODLINE),
            awakeningLabel: ovText('ui.general.overview.awakeningLabel'),
            awakeningProgress: resolveAwakeningProgress(config.ep),
            personalityValue: buildPersonalitySummary(config),
            bloodlineBody: buildBloodlineBody(config),
            biographyBody: buildBiographyBody(config),
            biographyQuip: isLineBlockedFor(config.id, config.historicalQuip) ? '' : (config.historicalQuip ?? '').trim(),
            biographyQuipKey: isLineBlockedFor(config.id, config.historicalQuip) ? '' : `ui.general.quip.${config.id}`,
            crestTitle: FATE_LORE_FLAGS.visible ? ovText(CREST_TITLE_DISPLAY[crestState]) : '',
            crestHint: FATE_LORE_FLAGS.visible ? buildCrestHint(config, crestState) : '',
            crestState,
            storyCells: buildStoryCells(config),
        },
    };
}

const EMPTY_INVENTORY_VIEWS: InventoryViews = { talismans: {}, spiritCards: {}, skipped: [] };
const EMPTY_PLAYER_INVENTORY: PlayerInventory = {};

/** 武將設定上的戰績（名冊武將才有；PROG-2-1345）；勝敗不是數字時視為無戰績 */
export function battleRecordOf(config: GeneralConfig): BattleRecordLike | null {
    const raw = (config as unknown as { battleRecord?: unknown }).battleRecord;
    if (!raw || typeof raw !== 'object') return null;
    const record = raw as Partial<BattleRecordLike>;
    return typeof record.wins === 'number' && typeof record.losses === 'number' ? (record as BattleRecordLike) : null;
}

export interface GeneralDetailIdentityView {
    faction: string;
    role: string;
    status: string;
    gender: string;
    age: string;
    lifespan: string;
    vitality: string;
    fameValue: string;
}

const IDENTITY_EMPTY = '—';

const GENDER_DISPLAY: Record<string, string> = {
    male: 'ui.general.overview.gender.male',
    female: 'ui.general.overview.gender.female',
    m: 'ui.general.overview.gender.male',
    f: 'ui.general.overview.gender.female',
    男: 'ui.general.overview.gender.male',
    女: 'ui.general.overview.gender.female',
};

/** character_v3 將分頁身份欄；沒資料的欄位顯示「—」，不顯示「未定」字樣 */
export function buildGeneralDetailIdentity(config: GeneralConfig, fame: number | null): GeneralDetailIdentityView {
    const known = (text: string): string => (text.includes('未定') ? IDENTITY_EMPTY : text);
    const vitality = typeof config.vitality === 'number'
        ? `${config.vitality} / ${config.maxVitality ?? 100}`
        : IDENTITY_EMPTY;
    return {
        faction: known(formatFaction(config.faction)),
        role: known(formatRole(config.role)),
        status: known(formatStatus(config.status)),
        gender: config.gender ? (GENDER_DISPLAY[config.gender.toLowerCase()] ? ovText(GENDER_DISPLAY[config.gender.toLowerCase()]) : config.gender) : IDENTITY_EMPTY,
        age: typeof config.age === 'number' ? ageWithPeakCurve(config) : IDENTITY_EMPTY,
        lifespan: IDENTITY_EMPTY,
        vitality,
        fameValue: fame === null ? IDENTITY_EMPTY : fame.toLocaleString('en-US'),
    };
}

/** 生活技能起始推導用的五維（缺值略過） */
function lifeStatsOf(config: GeneralConfig): Record<string, number> {
    const out: Record<string, number> = {};
    for (const k of ['str', 'int', 'lea', 'pol', 'cha'] as const) {
        const v = resolveStat(config, k);
        if (typeof v === 'number') out[k] = v;
    }
    return out;
}

export function buildGeneralDetailOverviewContentState(
    config: GeneralConfig,
    views: InventoryViews = EMPTY_INVENTORY_VIEWS,
    records: readonly InventoryRecord[] = [],
    cityTroops: number | null = null,
    battleRecord: BattleRecordLike | null = null,
    inventory: PlayerInventory = EMPTY_PLAYER_INVENTORY,
    femaleSource: FemaleSource | null = null,
): GeneralDetailOverviewContentState {
    const overview = buildGeneralDetailOverview(config, femaleSource);
    const storyCells = storyCellsToRecord(overview.cards.storyCells);
    const crestState = config.profilePresentation?.crestState ?? overview.cards.crestState;
    const readModel = mapGeneralReadModel(config as unknown as Readonly<Record<string, unknown>>);
    const commandPanelRows = buildGeneralCommandRows({
        fame: readModel.generalFame.state === 'VALUE' ? readModel.generalFame.value : null,
        officialTitle: null,
        commandCapacity: readModel.commandCapacity.state === 'VALUE' ? readModel.commandCapacity.value : null,
        cityTroops,
    });
    const gearSlots = buildGearPageSlots(deriveGeneralBackpack(records, config.id), (uid) => gearNameOfUid(records, uid), (uid) => gearIdOfUid(records, uid));
    return {
        headerTitle: overview.header.title,
        headerName: overview.header.name,
        headerMeta: overview.header.meta,
        personalityBadge: personalityBadgeOf(config),
        backgroundResource: resolveGeneralDetailBackgroundResource(config),
        rarityLabel: resolveRarityLabel(config),
        rarityTier: resolveRarityTier(config),
        commercialRarityLabel: resolveCommercialRarity(config).label,
        commercialRarityColor: resolveCommercialRarity(config).color,
        overviewModeBadgeLabel: ovText('ui.general.overview.modeBadge'),
        coreStatsTitle: ovText('ui.general.overview.coreStatsTitle'),
        coreStatsValue: overview.cards.coreStatsSummary,
        roleTitle: ovText('ui.general.overview.roleTitle'),
        roleValue: overview.cards.roleSummary,
        traitTitle: ovText('ui.general.overview.traitTitle'),
        traitValue: overview.cards.traitSummary,
        bloodlineTitle: overview.cards.bloodlineTitle,
        bloodlineName: overview.cards.bloodlineName,
        awakeningLabel: overview.cards.awakeningLabel,
        awakeningProgress: overview.cards.awakeningProgress,
        personalityLabel: ovText('ui.general.overview.personalityLabel'),
        personalityValue: overview.cards.personalityValue,
        bloodlineCardTitle: ovText('ui.general.overview.bloodlineCardTitle'),
        bloodlineBody: overview.cards.bloodlineBody,
        biographyBody: overview.cards.biographyBody,
        biographyQuip: overview.cards.biographyQuip,
        biographyQuipKey: overview.cards.biographyQuipKey,
        footerTitle: overview.header.title,
        crestTitle: overview.cards.crestTitle,
        crestHint: overview.cards.crestHint,
        crestState,
        crestFaceResource: 'sprites/ui_families/general_detail/formal/crest_face_formal',
        crestGlyphPrimary: FATE_LORE_FLAGS.visible ? buildCrestGlyphPrimary(config) : '',
        crestGlyphSecondary: FATE_LORE_FLAGS.visible ? buildCrestGlyphSecondary(config) : '',
        storyCells,
        dualLayerStats: buildDualLayerStats(config),
        profilePresentation: {
            defaultTab: config.profilePresentation?.defaultTab ?? 'Overview',
            crestState,
            storyStripCells: config.profilePresentation?.storyStripCells
                ? storyCellsToRecord(config.profilePresentation.storyStripCells)
                : storyCells,
        },
        trainingProfile: buildTrainingProfile(config),
        readModel,
        commandPanelRows,
        identity: buildGeneralDetailIdentity(config, readModel.generalFame.state === 'VALUE' ? readModel.generalFame.value : null),
        portraitResource: resolveGeneralPortraitResources(config).primary,
        portraitFallbackResources: resolveGeneralPortraitResources(config).fallbacks,
        lifeSkillSource: { generalId: config.id, stats: lifeStatsOf(config) },
        tallySlot: equippedTalismanSlot(views, config.id),
        tallySummary: buildGeneralTallySummary(equippedTalismanSlot(views, config.id), battleRecord ?? battleRecordOf(config)),
        gearSlots,
        heirloomCard: buildHeirloomCardView(inventory),
        equipSegments: buildEquipPageSegments(gearSlots, inventory),
    };
}

function buildDualLayerStats(
    config: GeneralConfig,
): Record<keyof GeneralStatsConfig, {
    talent: {
        base: number | null;
        current: number | null;
        maxPotential: number | null;
        revelationLevel: GeneralTalentRevealLevel;
    };
    prowess: number | null;
}> {
    const entries = OVERVIEW_STAT_KEYS.map((key) => {
        const explicit = config.dualLayerStats?.[key];
        const base = explicit?.base ?? (key === 'luk' ? resolveStat(config, key) : innateStatOf(config, key as LayeredStatKey)) ?? null;
        const current = explicit?.current ?? base;
        const maxPotential = explicit?.maxPotential ?? inferMaxPotential(base);
        const revelationLevel = explicit?.revelationLevel ?? (base !== null ? 'EXACT' : 'HIDDEN');
        const prowess = key === 'luk' ? explicit?.prowess ?? base : powerStatOf(config, key as LayeredStatKey) ?? null;

        return [
            key,
            {
                talent: {
                    base,
                    current,
                    maxPotential,
                    revelationLevel,
                },
                prowess,
            },
        ] as const;
    });

    return Object.fromEntries(entries) as Record<keyof GeneralStatsConfig, {
        talent: {
            base: number | null;
            current: number | null;
            maxPotential: number | null;
            revelationLevel: GeneralTalentRevealLevel;
        };
        prowess: number | null;
    }>;
}

function inferMaxPotential(base: number | null): number | null {
    if (base === null) {
        return null;
    }
    return Math.min(120, base + 8);
}

function buildTrainingProfile(config: GeneralConfig): GeneralDetailOverviewContentState['trainingProfile'] {
    const profile = config.trainingProfile;
    if (!profile && !config.role && !config.status) {
        return undefined;
    }

    return {
        sourceSessionId: profile?.sourceSessionId,
        phaseBlock: profile?.phaseBlock,
        mentorModeLabel: profile?.mentorModeLabel,
        recommendedFocus: profile?.recommendedFocus ?? buildRecommendedFocus(config),
        graduationTags: profile?.graduationTags ?? [],
    };
}

function buildRecommendedFocus(config: GeneralConfig): string[] {
    const values = [
        { label: ovText('ui.general.overview.focus.str'), value: resolveStat(config, 'str') ?? -1 },
        { label: ovText('ui.general.overview.focus.int'), value: resolveStat(config, 'int') ?? -1 },
        { label: ovText('ui.general.overview.focus.lea'), value: resolveStat(config, 'lea') ?? -1 },
        { label: ovText('ui.general.overview.focus.pol'), value: resolveStat(config, 'pol') ?? -1 },
        { label: ovText('ui.general.overview.focus.cha'), value: resolveStat(config, 'cha') ?? -1 },
    ].sort((left, right) => right.value - left.value);

    return values
        .filter((item) => item.value >= 0)
        .slice(0, 2)
        .map((item) => item.label);
}

function resolveGeneralDetailBackgroundResource(config: GeneralConfig): string {
    if (isCivilDetailProfile(config)) {
        return 'sprites/ui_families/general_detail/generated/general_detail_bg_v5_civil';
    }
    return 'sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial';
}

function isCivilDetailProfile(config: GeneralConfig): boolean {
    const gender = (config.gender ?? '').trim().toLowerCase();
    if (gender === '女' || gender === 'female') {
        return true;
    }

    if (config.characterCategory === 'civilian') {
        return true;
    }

    const str = resolveStat(config, 'str') ?? 0;
    const lea = resolveStat(config, 'lea') ?? 0;
    const int = resolveStat(config, 'int') ?? 0;
    const pol = resolveStat(config, 'pol') ?? 0;
    return (int + pol) >= (str + lea);
}

function resolveStat(config: GeneralConfig, key: keyof GeneralStatsConfig): number | undefined {
    if (key !== 'luk') return percentStatOf(config, key as LayeredStatKey);
    const nested = config.stats?.[key];
    if (nested !== undefined) {
        return nested;
    }
    return config[key as keyof GeneralConfig] as number | undefined;
}

function formatStatValue(value: number | undefined): string {
    return value !== undefined ? `${value}` : '--';
}

function formatFaction(faction: string | undefined): string {
    if (!faction) return '陣營未定';
    // 勢力代碼（shu／wei／wu…）取勢力表的顯示名，不讓代碼直接出現在副標（PROG-2-1695）
    return FACTION_DISPLAY[faction] ? ovText(FACTION_DISPLAY[faction]) : (NATION_DEFS.find((nation) => nation.id === faction)?.name ?? faction);
}

function formatRole(role: string | undefined): string {
    if (!role) return '定位未定';
    return ROLE_DISPLAY[role] ? ovText(ROLE_DISPLAY[role]) : role;
}

function formatStatus(status: string | undefined): string {
    if (!status) return '狀態未定';
    return STATUS_DISPLAY[status] ? ovText(STATUS_DISPLAY[status]) : status;
}

function buildHeaderMeta(config: GeneralConfig, femaleSource: FemaleSource | null = null): string {
    const faction = formatFaction(config.faction);
    const role = formatRole(config.role);
    const status = config.status ? formatStatus(config.status) : '';
    // 轉職與宿命 §E-4 職能標籤（PROG-2-1724）：5 歲宿命分流後才有
    const career = careerTagLabelOf(config);
    // 可結緣女性來源 §H 來源標籤（PROG-2-1734）：只有女將有來源紀錄，沒有就不顯示
    const source = femaleSourcePresentationOf(femaleSource)?.sourceLabel ?? '';
    const compact = [faction, role, career, source].filter((part) => part !== '' && !part.includes('未定'));

    if (compact.length > 0) {
        return compact.join('．');
    }

    if (status && !status.includes('未定')) {
        return status;
    }

    return ovText('ui.general.overview.modeBadge');
}

function buildRoleSummary(str?: number, int?: number, lea?: number): string {
    const values = [
        { key: ovText('ui.general.overview.roleSummary.front'), value: str ?? -1 },
        { key: ovText('ui.general.overview.roleSummary.breakFormation'), value: lea ?? -1 },
        { key: ovText('ui.general.overview.roleSummary.support'), value: int ?? -1 },
    ].sort((left, right) => right.value - left.value);

    if (values[0].value < 0) {
        return ovText('ui.general.overview.roleSummary.pending');
    }

    return values.slice(0, 2).map((item) => item.key).join('\n');
}

function buildTraitSummary(config: GeneralConfig, currentSp: number, maxSp: number): string {
    const parts: string[] = [];

    if (maxSp > 0) {
        const ratio = currentSp / maxSp;
        parts.push(ratio >= 0.85
            ? ovText('ui.general.overview.trait.highMorale')
            : ratio >= 0.45 ? ovText('ui.general.overview.trait.riseMorale') : ovText('ui.general.overview.trait.waitMorale'));
    }

    if (config.preferredTerrain) {
        const terrainKey = TERRAIN_DISPLAY[config.preferredTerrain];
        const terrainName = terrainKey ? ovText(terrainKey) : config.preferredTerrain;
        parts.push(ovText('ui.general.overview.terrain.aptitude', terrainName));
    }

    if (parts.length < 2 && config.attackBonus !== undefined && config.attackBonus > 0) {
        parts.push(ovText('ui.general.overview.trait.charge'));
    }

    if (parts.length === 0) {
        return ovText('ui.general.overview.trait.pending');
    }

    return parts.slice(0, 2).join('\n');
}

function buildPersonalitySummary(config: GeneralConfig): string {
    const shortPersonality = shortenText(config.bloodlineRumor || config.historicalAnecdote, 14);
    if (shortPersonality) {
        return shortPersonality;
    }
    const lineageTone = shortenText(config.parentsSummary, 12);
    if (lineageTone && !lineageTone.includes('未公開')) {
        return lineageTone;
    }
    if (config.epRating) {
        return ovText('ui.general.overview.ep.epRating', config.epRating);
    }
    return ovText('ui.general.overview.personality.default');
}

function buildBloodlineBody(config: GeneralConfig): string {
    const ancestorLine = shortenText(config.ancestorsSummary, 16);
    if (ancestorLine) {
        return ancestorLine;
    }

    const rumorLine = shortenText(config.bloodlineRumor || config.historicalAnecdote, 18);
    if (rumorLine) {
        return rumorLine;
    }

    return formatBloodlineDisplayName(config.bloodlineId, ovText('ui.general.overview.bloodline.pending'));
}

function buildBiographyBody(config: GeneralConfig): string {
    const normalized = [config.historicalAnecdote, config.bloodlineRumor, config.parentsSummary]
        .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
        .map((value) => value
            .replace(/[\uD800-\uDFFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim())
        .join(' ')
        .trim();

    if (normalized !== '') {
        return normalized;
    }

    const role = formatRole(config.role);
    const faction = formatFaction(config.faction);
    return ovText('ui.general.overview.bio.pending', mask(config.name, ovText('ui.general.overview.name.fallback')), role, faction);
}

function resolveCrestState(config: GeneralConfig): GeneralDetailCrestState {
    if (config.crestState) {
        return config.crestState;
    }
    if (config.awakeningTitle && config.ep !== undefined && config.ep >= 90) {
        return 'awakened';
    }
    if (config.bloodlineRumor) {
        return 'rumored';
    }
    if (config.bloodlineId) {
        return 'revealed';
    }
    return 'placeholder';
}

function buildCrestHint(config: GeneralConfig, crestState: GeneralDetailCrestState): string {
    const hint = playerFacingNote(config.crestHint);
    if (hint) {
        return shortenText(hint, 26);
    }

    switch (crestState) {
        case 'awakened':
            return ovText('ui.general.overview.crestHint.awakened');
        case 'revealed':
            return ovText('ui.general.overview.crestHint.revealed');
        case 'rumored':
            return ovText('ui.general.overview.crestHint.rumored');
        default:
            return ovText('ui.general.overview.crestHint.placeholder');
    }
}

function buildStoryCells(config: GeneralConfig): GeneralDetailStoryCellConfig[] {
    const explicitCells = new Map<GeneralDetailStorySlot, string>();

    for (const cell of config.storyStripCells ?? []) {
        if (cell.slot && cell.text) {
            explicitCells.set(cell.slot, shortenText(cell.text, 15));
        }
    }

    return STORY_SLOT_ORDER.map((slot) => ({
        slot,
        text: explicitCells.get(slot) ?? STORY_SLOT_FALLBACK[slot](config),
    }));
}

function resolveAwakeningProgress(ep: number | undefined): number {
    if (ep === undefined) {
        return 0.35;
    }
    return Math.max(0.08, Math.min(1, ep / 100));
}

function resolveCommercialRarity(config: GeneralConfig) {
    return resolveCommercialBand({
        id: config.id,
        gender: config.gender,
        characterCategory: config.characterCategory,
        str: percentStatOf(config, 'str'),
        int: percentStatOf(config, 'int'),
        lea: percentStatOf(config, 'lea'),
        pol: percentStatOf(config, 'pol'),
        cha: percentStatOf(config, 'cha'),
        troopAptitude: config.troopAptitude,
        terrainAptitude: config.terrainAptitude,
        weatherAptitude: config.weatherAptitude,
        tier: resolveRarityTier(config),
    });
}

function resolveRarityLabel(config: GeneralConfig): string {
    const normalized = normalizeUIRarityMarkLabel(config.rarityLabel);
    if (normalized) {
        return normalized;
    }

    return getUIRarityMarkLabel(resolveRarityTier(config));
}

function storyCellsToRecord(storyCells: GeneralDetailStoryCellConfig[]): Record<GeneralDetailStorySlot, string> {
    return {
        origin: storyCells.find((cell) => cell.slot === 'origin')?.text ?? '',
        faction: storyCells.find((cell) => cell.slot === 'faction')?.text ?? '',
        role: storyCells.find((cell) => cell.slot === 'role')?.text ?? '',
        awakening: storyCells.find((cell) => cell.slot === 'awakening')?.text ?? '',
        bloodline: storyCells.find((cell) => cell.slot === 'bloodline')?.text ?? '',
        future: storyCells.find((cell) => cell.slot === 'future')?.text ?? '',
    };
}

function mask(value: string | number | undefined, fallback: string): string {
    return value !== undefined && value !== '' ? `${value}` : fallback;
}

function shortenText(value: string | undefined, maxLength: number): string {
    if (!value) {
        return '';
    }

    const normalized = value
        .replace(/[\uD800-\uDFFF]/g, '')
        .replace(/[^\p{L}\p{N}\p{Script=Han}\s/．、，。：；「」『』（）【】《》！？—-]/gu, ' ')
        .replace(/[|｜]/g, ' / ')
        .replace(/[，,、；;]/g, ' / ')
        .replace(/\s+/g, ' ')
        .trim();

    if (normalized === '') {
        return '';
    }

    const firstSegment = normalized
        .split('/')
        .map((segment) => segment.trim())
        .find((segment) => segment !== '');
    const compact = firstSegment ?? normalized;
    if (compact.length <= maxLength) {
        return compact;
    }

    return `${compact.slice(0, Math.max(0, maxLength - 1))}…`;
}

function buildCrestGlyphPrimary(config: GeneralConfig): string {
    const tokens = extractBloodlineTokens(config);
    const token = tokens.length > 0 ? tokens[tokens.length - 1] : undefined;
    return (token ? translateBloodlineToken(token) : '') || config.name.slice(0, 1);
}

function buildCrestGlyphSecondary(config: GeneralConfig): string {
    const tokens = extractBloodlineTokens(config).map((token) => translateBloodlineToken(token)).filter((glyph) => glyph !== '');
    if (tokens.length === 0) {
        return ovText('ui.general.overview.crestGlyph.secondaryEmpty');
    }
    return ovText('ui.general.overview.crestGlyph.suffix', tokens.join(''));
}

/** 血脈 id 的玩家可見名稱（內部 ID 不外露；查不到名稱用通用佔位） */
export function formatBloodlineDisplayName(value: string | undefined, fallback: string): string {
    const name = bloodlineDisplayName(value, fallback);
    return /[A-Za-z]/.test(value ?? '') ? name : (shortenText(value, 8) || fallback);
}

function extractBloodlineTokens(config: GeneralConfig): string[] {
    const source = config.bloodlineId ?? '';
    return source
        .split(/[_-]+/)
        .map((token) => token.trim().toUpperCase())
        .filter((token) => token !== '' && token !== 'BL');
}

function translateBloodlineToken(token: string): string {
    const table: Record<string, string> = {
        QUN: '群',
        SHU: '蜀',
        WEI: '魏',
        WU: '吳',
        HAN: '漢',
        YAN: '燕',
        LONG: '龍',
        HU: '虎',
        FENG: '鳳',
        FEIJIANG: '飛將',
        BAQUAN: '霸拳',
        QIN: '秦',
        CHU: '楚',
        ZHAO: '昭',
    };
    // 查不到就回空字串，不用拉丁字母頂替（命紋字樣不可露出內部代號）
    return table[token] ?? '';
}

// @spec-source → 武將人物介面規格書 §10 Data Read Model（顯示頁欄）、§12 NO_DATA；WBS GDUI-13（PROG-2-1025 併入）
/** 人物頁 §10 讀取模型欄位（不含 defaultTab，那是外層 chrome）。 */
export type PersonPageField = Exclude<keyof GeneralReadModel, 'defaultTab'>;

/** 每個 readModel 欄位對應的分頁；General_Fame 同時屬於將與命。 */
export const PERSON_PAGE_FIELD_TABS: Readonly<Record<PersonPageField, readonly PersonPageTab[]>> = {
    storyStripCells: ['Bloodline'],
    storyDockState: ['Bloodline'],
    ancestors: ['Bloodline'],
    bloodlineBeast: ['Bloodline'],
    bloodlineUltimate: ['Bloodline'],
    equippedSpiritUid: ['Bloodline'],
    generalFame: ['Overview', 'Bloodline'],
    generalRank: ['Overview'],
    commandCapacity: ['Overview'],
    talentStats: ['Stats'],
    prowessStats: ['Stats'],
    learnedTactics: ['Tactics'],
    equipmentLoadout: ['Equip'],
    equippedTallyUid: ['Aptitude'],
    aptitudes: ['Aptitude'],
};

export type EmptyFieldsByTab = Record<PersonPageTab, PersonPageField[]>;

/** 每個分頁中狀態為 NO_DATA 的欄位；全部有資料時每頁為空陣列。畫面用來決定哪裡顯示空狀態佔位。 */
export function listEmptyFieldsByTab(model: GeneralReadModel): EmptyFieldsByTab {
    const result = Object.fromEntries(PERSON_PAGE_TABS.map((tab) => [tab, [] as PersonPageField[]])) as EmptyFieldsByTab;
    for (const field of Object.keys(PERSON_PAGE_FIELD_TABS) as PersonPageField[]) {
        if (model[field].state !== 'NO_DATA') continue;
        for (const tab of PERSON_PAGE_FIELD_TABS[field]) result[tab].push(field);
    }
    return result;
}

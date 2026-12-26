// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將詳情「資料」頁（PROG-2-12783）
/**
 * GeneralDetailInfoModel — 「資料」頁的身分與生涯內容（純邏輯，不依賴 cc）。
 *
 * 身分：編號、官職、模板、陣營、性別、角色、狀態、年齡、成長曲線、來源。
 * 生涯：勝率、本季、戰績數字、里程碑、退役評價。
 * 空值一律給翻譯後的「未知」或「尚未出征」，不會露出 undefined。
 * 「特質」「家族里程碑」目前查不到資料來源，這裡不放。
 *
 * Unity 對照：Presenter，輸出 ViewModel 給子元件塞進 Label。
 */
import type { LoyaltyGaugeView, LoyaltyTier } from '../../core/systems/LoyaltyGauge';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { peakCurveLabel, type PeakCurveSubject } from '../../core/systems/PeakCurve';
import { buildBattleRecordPanel, type BattleRecordLike } from '../../core/systems/BattleRecordStats';
import { formatRole, formatStatus } from '../components/general-detail/GeneralDetailFormatters';
import { aptitudeGradeOf } from '../../core/systems/AptitudeView';
import { bloodlineDisplayName } from '../../core/utils/PlayerFacingText';
import { generalDetailText, type GeneralDetailLookup, type GeneralDetailTextId } from './GeneralDetailUxText';

export type InfoText = (id: GeneralDetailTextId, ...args: Array<string | number>) => string;
export interface InfoRow { label: string; value: string; /** 要提醒時的字色 */ tint?: string }

/** 忠誠度的提醒色：低於 60 橙、低於 30 紅（同舊能力頁）；正常不上色 */
const LOYALTY_TINT: Record<LoyaltyTier, string | undefined> = { normal: undefined, warn: '#ffb45a', danger: '#ff8a80' };

/** 小籤的門檻：沒有紀錄的武將一律算 50，所以要低於 50 才提醒，免得人人掛籤 */
const LOYALTY_TAG_BELOW = 50;

/** 名字旁的小籤：忠誠度偏低才有，高的不佔位置 */
export function loyaltyTagOf(loyalty: LoyaltyGaugeView | undefined, t: InfoText): { text: string; tint: string } | null {
    const tint = loyalty && LOYALTY_TINT[loyalty.tier];
    return loyalty && tint && loyalty.value < LOYALTY_TAG_BELOW ? { text: t('loyalty_low', loyalty.value), tint } : null;
}

/** 翻譯查得到用翻譯，查不到用繁中備援；不論哪種都是字串 */
export function infoTextOf(lookup?: GeneralDetailLookup): InfoText {
    return (id, ...args) => generalDetailText(lookup, id, ...args);
}

/** 陣營代碼（資料用的小寫）→ 翻譯鍵；未知代碼與空值都顯示「未知」，不露內部代碼 */
const FACTION_IDS: Readonly<Record<string, GeneralDetailTextId>> = {
    shu: 'faction_shu',
    wei: 'faction_wei',
    wu: 'faction_wu',
    neutral: 'faction_qun',
    other: 'faction_qun',
    enemy: 'faction_wild',
};

/** 官職；多數武將的稱號欄只填了自己的名字（【陸遜】），等於沒有官職 */
function officeText(general: GeneralConfig, t: InfoText): string {
    const title = typeof general.title === 'string' ? general.title.trim() : '';
    const bare = title.replace(/[【】]/g, '').trim();
    return bare && bare !== general.name ? title : t('id_no_office');
}

/** 身分頁：官職固定列出，其他只列查得到的項目；查不到的整列不顯示（不露內部代碼、不露「未知」）。順序同規格 ④ */
export function buildIdentityRows(general: GeneralConfig, t: InfoText, loyalty?: LoyaltyGaugeView): InfoRow[] {
    const age = general.age;
    const curve = peakCurveLabel(general as unknown as PeakCurveSubject);
    const factionId = general.faction ? FACTION_IDS[general.faction] : undefined;
    const known = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
    const candidates: InfoRow[] = [
        { label: t('id_name'), value: known(general.name) },
        { label: t('id_title'), value: officeText(general, t) },
        { label: t('id_faction'), value: factionId ? t(factionId) : '' },
        { label: t('id_gender'), value: known(general.gender) },
        { label: t('id_role'), value: general.role ? formatRole(general.role) : '' },
        { label: t('id_status'), value: general.status ? formatStatus(general.status) : '' },
        { label: t('id_age'), value: typeof age === 'number' && Number.isFinite(age) ? t('age_fmt', Math.floor(age)) : '' },
        { label: t('id_growth'), value: curve ?? '' },
        ...(loyalty ? [{ label: t('id_loyalty'), value: t(loyalty.locked ? 'id_loyalty_locked' : 'id_loyalty_fmt', loyalty.value), tint: LOYALTY_TINT[loyalty.tier] }] : []),
    ];
    return candidates.filter((row) => row.value !== '');
}

export interface CareerView {
    /** 有出征紀錄才是 true；沒有就整頁只顯示「尚未出征」 */
    hasRecord: boolean;
    careerLine: string;
    winRateText: string;
    /** 勝率數字 0～100，給大字條用 */
    winRate: number;
    stats: InfoRow[];
    seasonLine: string;
    milestonesLine: string;
    retireLine: string;
}

/**
 * 生涯頁。currentSeasonId 為目前 PvP 賽季 ID；未知時本季顯示「未知」。
 * 賽季 ID 對不上（上一季殘留）或本季沒出征，都顯示「尚未出征」。
 */
export function buildCareerView(record: BattleRecordLike | null | undefined, t: InfoText, currentSeasonId?: string): CareerView {
    const panel = buildBattleRecordPanel(record);
    const num = (value: number) => String(Math.floor(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const valueOf = (key: string): number => panel.rows.find((row) => row.key === key)?.value ?? 0;
    const season = record?.season;
    const seasonWins = Math.max(0, Math.floor(season?.wins ?? 0));
    const seasonLosses = Math.max(0, Math.floor(season?.losses ?? 0));
    const seasonActive = currentSeasonId !== undefined && season?.seasonId === currentSeasonId && seasonWins + seasonLosses > 0;
    let seasonLine: string;
    if (currentSeasonId === undefined) seasonLine = t('id_unknown');
    else if (!seasonActive) seasonLine = t('career_none');
    else seasonLine = t('career_season_line', seasonWins, seasonLosses, Math.max(0, Math.floor(season?.kills ?? 0)));
    return {
        hasRecord: panel.hasRecord,
        careerLine: panel.hasRecord ? t('career_line', valueOf('UI_STAT_WIN'), valueOf('UI_STAT_LOSE'), valueOf('UI_STAT_KILL')) : t('career_none'),
        winRateText: panel.hasRecord ? t('career_rate', panel.winRate) : t('career_rate_none'),
        winRate: panel.winRate,
        stats: [
            { label: t('career_wins'), value: num(valueOf('UI_STAT_WIN')) },
            { label: t('career_losses'), value: num(valueOf('UI_STAT_LOSE')) },
            { label: t('career_kills'), value: num(valueOf('UI_STAT_KILL')) },
            { label: t('career_damage'), value: num(valueOf('UI_STAT_DAMAGE')) },
            { label: t('career_guard'), value: num(valueOf('UI_STAT_GUARDIAN')) },
        ],
        seasonLine,
        milestonesLine: panel.milestones.length > 0 ? panel.milestones.join('、') : t('career_milestones_none'),
        // 沒打過仗時分數是 0，會落到最低的 N；還沒有戰績就不評
        retireLine: panel.hasRecord ? panel.retireGrade : t('id_unknown'),
    };
}

// ── 適性頁 ──────────────────────────────────────────────────────────────

/** 武將資料裡的兵種代碼（troopAptitude 的 key）→ 翻譯鍵 */
const TROOP_APTITUDE_IDS = {
    CAVALRY: 'apt_troop_cavalry',
    INFANTRY: 'apt_troop_infantry',
    SHIELD: 'apt_troop_shield',
    PIKE: 'apt_troop_pike',
    ARCHER: 'apt_troop_archer',
    SIEGE: 'apt_troop_siege',
    NAVY: 'apt_troop_navy',
} as const satisfies Record<string, GeneralDetailTextId>;

const TERRAIN_APTITUDE_IDS = {
    PLAIN: 'apt_terrain_plain',
    MOUNTAIN: 'apt_terrain_mountain',
    WATER: 'apt_terrain_water',
    FOREST: 'apt_terrain_forest',
    DESERT: 'apt_terrain_desert',
} as const satisfies Record<string, GeneralDetailTextId>;

const WEATHER_APTITUDE_IDS = {
    SUNNY: 'apt_weather_sunny',
    RAINY: 'apt_weather_rainy',
    FOG: 'apt_weather_fog',
    WINDY: 'apt_weather_windy',
    NIGHT: 'apt_weather_night',
    THUNDER: 'apt_weather_thunder',
} as const satisfies Record<string, GeneralDetailTextId>;

/** TerrainType（小寫）→ 地形代碼；資料只用到這幾種，河與城池不在適性表內 */
const PREFERRED_TERRAIN_KEYS: Readonly<Record<string, keyof typeof TERRAIN_APTITUDE_IDS>> = {
    plain: 'PLAIN',
    mountain: 'MOUNTAIN',
    river: 'WATER',
    water: 'WATER',
    forest: 'FOREST',
    desert: 'DESERT',
};

export interface AptitudeInfoView {
    /** 只列武將資料有的兵種；一個都沒有時放一列「未知」 */
    troops: InfoRow[];
    /** 地形、天氣固定列出，資料沒有的格子顯示「未知」 */
    terrain: InfoRow[];
    weather: InfoRow[];
    preferred: InfoRow;
    preferredBonus: InfoRow;
}

/** 適性等級只認 S～D，其他（含空值）一律「未知」 */
function gradeText(t: InfoText, raw: unknown): string {
    return aptitudeGradeOf(raw) ?? t('id_unknown');
}

/** 適性頁。troopAptitude／terrainAptitude／weatherAptitude 的值是 S～D；preferredTerrain 與 terrainDefenseBonus 是 0～1 的小數 */
export function buildAptitudeInfoView(general: GeneralConfig, t: InfoText): AptitudeInfoView {
    const troopAptitude = (general.troopAptitude ?? {}) as Readonly<Record<string, unknown>>;
    const terrainAptitude = (general.terrainAptitude ?? {}) as Readonly<Record<string, unknown>>;
    const weatherAptitude = (general.weatherAptitude ?? {}) as Readonly<Record<string, unknown>>;
    const troops: InfoRow[] = (Object.keys(TROOP_APTITUDE_IDS) as Array<keyof typeof TROOP_APTITUDE_IDS>)
        .filter((code) => Object.prototype.hasOwnProperty.call(troopAptitude, code))
        .map((code) => ({ label: t(TROOP_APTITUDE_IDS[code]), value: gradeText(t, troopAptitude[code]) }));
    const terrain: InfoRow[] = (Object.keys(TERRAIN_APTITUDE_IDS) as Array<keyof typeof TERRAIN_APTITUDE_IDS>)
        .map((code) => ({ label: t(TERRAIN_APTITUDE_IDS[code]), value: gradeText(t, terrainAptitude[code]) }));
    const weather: InfoRow[] = (Object.keys(WEATHER_APTITUDE_IDS) as Array<keyof typeof WEATHER_APTITUDE_IDS>)
        .map((code) => ({ label: t(WEATHER_APTITUDE_IDS[code]), value: gradeText(t, weatherAptitude[code]) }));
    const preferredCode = typeof general.preferredTerrain === 'string' ? PREFERRED_TERRAIN_KEYS[general.preferredTerrain.toLowerCase()] : undefined;
    const bonus = general.terrainDefenseBonus;
    const bonusText = typeof bonus === 'number' && Number.isFinite(bonus)
        ? `${Math.round(bonus * 100) > 0 ? '+' : ''}${Math.round(bonus * 100)}%`
        : t('id_unknown');
    return {
        troops: troops.length > 0 ? troops : [{ label: t('id_unknown'), value: t('id_unknown') }],
        terrain,
        weather,
        preferred: { label: t('apt_pref'), value: preferredCode ? t(TERRAIN_APTITUDE_IDS[preferredCode]) : t('id_unknown') },
        preferredBonus: { label: t('apt_pref_bonus'), value: bonusText },
    };
}

// ── 血統頁 ──────────────────────────────────────────────────────────────

export interface LineageInfoView {
    /** EP 評級（含數值）、血統、父母、覺醒 */
    facts: InfoRow[];
    /** 五基因：有幾個列幾個；沒有就放一列未知 */
    genes: InfoRow[];
}

/** 血統頁：不含英靈卡槽（互動另做）與隱藏因子（沒有說明鈕可收） */
export function buildLineageInfoView(general: GeneralConfig, t: InfoText): LineageInfoView {
    const rating = typeof general.epRating === 'string' ? general.epRating.trim() : '';
    const ep = typeof general.ep === 'number' && Number.isFinite(general.ep) ? String(Math.floor(general.ep)) : '';
    const epText = rating && ep ? `${rating}（${ep}）` : rating || ep;
    const parents = typeof general.parentsSummary === 'string' ? general.parentsSummary.trim() : '';
    const awakening = typeof general.awakeningTitle === 'string' ? general.awakeningTitle.trim() : '';
    const genes: InfoRow[] = (Array.isArray(general.genes) ? general.genes : []).map((gene) => {
        const name = gene?.displayName || gene?.id || t('id_unknown');
        if (gene?.isLocked) return { label: name, value: t('bl_gene_locked') };
        const detail = [gene?.type, typeof gene?.level === 'number' ? `★${Math.floor(gene.level)}` : ''].filter(Boolean).join(' ');
        return { label: name, value: detail || t('id_unknown') };
    });
    return {
        facts: [
            { label: t('bl_ep'), value: epText || t('bl_ep_none') },
            { label: t('bl_id'), value: bloodlineDisplayName(general.bloodlineId, t('bl_unnamed')) },
            { label: t('bl_parents'), value: parents || t('id_unknown') },
            { label: t('bl_awaken'), value: awakening || t('bl_awaken_none') },
        ],
        genes: genes.length > 0 ? genes : [{ label: t('id_unknown'), value: t('id_unknown') }],
    };
}

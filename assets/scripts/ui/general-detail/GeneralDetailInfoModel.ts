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
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { peakCurveLabel, type PeakCurveSubject } from '../../core/systems/PeakCurve';
import { buildBattleRecordPanel, type BattleRecordLike } from '../../core/systems/BattleRecordStats';
import { formatFaction, formatRole, formatStatus } from '../components/general-detail/GeneralDetailFormatters';
import { generalDetailText, type GeneralDetailLookup, type GeneralDetailTextId } from './GeneralDetailUxText';

export type InfoText = (id: GeneralDetailTextId, ...args: Array<string | number>) => string;
export interface InfoRow { label: string; value: string }

/** 翻譯查得到用翻譯，查不到用繁中備援；不論哪種都是字串 */
export function infoTextOf(lookup?: GeneralDetailLookup): InfoText {
    return (id, ...args) => generalDetailText(lookup, id, ...args);
}

const orUnknown = (t: InfoText, value: unknown): string => {
    if (value === undefined || value === null) return t('id_unknown');
    const text = `${value}`.trim();
    return text === '' ? t('id_unknown') : text;
};

/** 身分頁：十項，順序同規格 ④ */
export function buildIdentityRows(general: GeneralConfig, t: InfoText): InfoRow[] {
    const age = general.age;
    const curve = peakCurveLabel(general as unknown as PeakCurveSubject);
    return [
        { label: t('id_no'), value: orUnknown(t, general.id) },
        { label: t('id_title'), value: orUnknown(t, general.title) },
        { label: t('id_template'), value: orUnknown(t, general.templateId) },
        { label: t('id_faction'), value: formatFaction(general.faction || undefined) },
        { label: t('id_gender'), value: orUnknown(t, general.gender) },
        { label: t('id_role'), value: formatRole(general.role || undefined) },
        { label: t('id_status'), value: formatStatus(general.status || undefined) },
        { label: t('id_age'), value: typeof age === 'number' && Number.isFinite(age) ? t('age_fmt', Math.floor(age)) : t('id_unknown') },
        { label: t('id_growth'), value: curve ?? t('id_unknown') },
        { label: t('id_source'), value: orUnknown(t, general.source) },
    ];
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
        retireLine: panel.retireGrade ? panel.retireGrade : t('id_unknown'),
    };
}

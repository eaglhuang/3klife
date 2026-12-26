// @spec-source → 日報與派人出去新畫面（PROG-2-12399）；武將日誌與離線互動系統 §E-3、§F-2
/**
 * DailyDispatchModel — 日報與派遣的畫面資料（純 TS）。時長、分數、獎勵都照 DispatchCatalog／DispatchJobs 算，這裡只整理成字。
 * Unity 對照：ViewModel；DailyDispatchPage 是 Presenter。
 */
import { DISPATCH_JOB_CATALOG } from '../../core/systems/DispatchCatalog';
import { dispatchRewardAmount, type DispatchJobDef, type DispatchRewardResource, type DispatchState } from '../../core/systems/DispatchJobs';
import { dispatchQualityOf, getDispatchScore, type DispatchGeneral, type DispatchStatKey } from '../../core/systems/DispatchQuality';
import { DAILY_REPORT_MAX_LINES, type DailyNewsRowView, type DailyReportFlowView } from '../core/DailyReportController';
import type { DailyDispatchT, DailyDispatchTextKey } from './DailyDispatchText';

const HOUR_MS = 60 * 60 * 1000;

const RESOURCE: Readonly<Record<DispatchRewardResource, DailyDispatchTextKey>> = {
    food: 'ui.resource.grain', gold: 'ui.hallMission.report.res.gold', fame: 'mission.proj.res.fame',
};

export interface DailyReportSource {
    newsRows: readonly DailyNewsRowView[];
    getFlowView(): DailyReportFlowView;
}

export interface DailyNewsItem {
    /** 武將 id；市民為空字串 */
    generalId: string;
    name: string;
    text: string;
}

export interface DailyView {
    news: DailyNewsItem[];
    night: string[];
    revenge: boolean;
    /** 消息目前第幾頁（從 0 起）與總頁數；晨報最多 3 行，每頁都在 */
    page: number;
    pages: number;
    /** 這一頁畫出來的消息在日報裡的位置 */
    shown: number[];
}

/** 從既有日報內容取出要顯示的字；「名字：」拆開放第一行 */
export function dailyView(report: DailyReportSource | null, page = 0): DailyView {
    if (!report) return { news: [], night: [], revenge: false, page: 0, pages: 1, shown: [] };
    const { texts, actives } = report.getFlowView();
    const pages = Math.max(1, Math.ceil(report.newsRows.length / DAILY_REPORT_MAX_LINES));
    const at = Math.min(Math.max(0, page), pages - 1);
    const rows = report.newsRows.slice(at * DAILY_REPORT_MAX_LINES, (at + 1) * DAILY_REPORT_MAX_LINES);
    return {
        page: at, pages, shown: rows.map((row) => row.index),
        news: rows.map((row) => {
            const at = row.text.indexOf('：');
            // 名字不會超過 8 個字；更長代表那個冒號是句子裡的
            const named = at > 0 && at <= 8;
            return {
                generalId: row.speaker.kind === 'general' ? row.speaker.id : '',
                name: named ? row.text.slice(0, at) : '',
                text: named ? row.text.slice(at + 1) : row.text,
            };
        }),
        night: Array.from({ length: DAILY_REPORT_MAX_LINES }, (_, i) => (actives[`morningLine${i}`] ? texts[`morningLine${i}`] ?? '' : '')).filter((line) => line !== ''),
        revenge: actives.btnRevenge === true,
    };
}

export interface DispatchCandidate { id: string; name: string; score: number }

const STAT_KEYS: readonly DispatchStatKey[] = ['str', 'int', 'lea', 'pol', 'cha'];

/** 評分用的武將資料，取法與 GameSession 派出時相同：角色標籤取 careerClass／role，日誌標籤取該武將的日誌類別 */
export function dispatchGeneralFrom(general: object, journalCategories: readonly string[]): DispatchGeneral {
    const raw = general as Record<string, unknown>;
    const stats: Partial<Record<DispatchStatKey, number>> = {};
    for (const key of STAT_KEYS) if (typeof raw[key] === 'number') stats[key] = raw[key] as number;
    const roleTags = [raw.careerClass, raw.role].filter((tag): tag is string => typeof tag === 'string' && tag.length > 0);
    return { roleTags, stats, journalTags: Array.from(new Set(journalCategories)) };
}

/** 替一件任務排人選：分數高的在前，同分照名冊順序 */
export function rankDispatchCandidates(job: Readonly<DispatchJobDef>, idle: ReadonlyArray<{ id: string; name: string; general: DispatchGeneral }>): DispatchCandidate[] {
    return idle.map((g) => ({ id: g.id, name: g.name, score: getDispatchScore(job, g.general) })).sort((a, b) => b.score - a.score);
}

export interface DispatchJobView {
    id: string;
    name: string;
    /** 第二行：時長與大概帶回什麼；進行中則是誰在路上 */
    brief: string;
    /** 看哪些能力；進行中則是還要幾小時 */
    side: string;
    /** 進行中的武將；空字串＝還沒派 */
    runningId: string;
}

function rewardName(job: Readonly<DispatchJobDef>, t: DailyDispatchT): string {
    return job.reward ? t(RESOURCE[job.reward.resource]) : '';
}

const hoursOf = (ms: number): string => String(Math.max(0, Math.ceil(ms / HOUR_MS)));

/** 任務一件都不少；在路上的排前面 */
export function dispatchJobViews(
    state: Readonly<DispatchState>, nameOf: (id: string) => string, nowMs: number, t: DailyDispatchT,
    catalog: readonly DispatchJobDef[] = DISPATCH_JOB_CATALOG,
): DispatchJobView[] {
    const views = catalog.map((job): DispatchJobView => {
        const active = state.active.find((a) => a.jobId === job.jobId);
        if (active) {
            return {
                id: job.jobId, name: job.name, runningId: active.generalId,
                brief: t('ui.dispatch.onRoad', nameOf(active.generalId)),
                side: t('ui.dispatch.left', hoursOf(active.dueAtMs - nowMs)),
            };
        }
        const hours = t('ui.dispatch.hours', hoursOf(job.durationMs));
        const stats = (Object.keys(job.requiredStats) as DispatchStatKey[]).map((k) => t(`ui.stat.${k}`));
        const look = stats.length > 1 ? t('ui.dispatch.stat2', stats[0], stats[1]) : stats.length === 1 ? t('ui.dispatch.stat', stats[0]) : '';
        return {
            id: job.jobId, name: job.name, runningId: '',
            brief: job.reward ? t('ui.dispatch.brief', hours, t('ui.dispatch.reward', rewardName(job, t), String(job.reward.amount))) : hours,
            side: job.highRisk ? t('ui.dispatch.self', look) : look,
        };
    });
    return [...views.filter((v) => v.runningId), ...views.filter((v) => !v.runningId)];
}

export interface DispatchPersonView { id: string; name: string; score: string; quality: string }

export function dispatchPersonViews(candidates: readonly DispatchCandidate[], t: DailyDispatchT): DispatchPersonView[] {
    return candidates.map((c) => ({ id: c.id, name: c.name, score: t('ui.ceremony.podium.score', String(c.score)), quality: t(`ui.dispatch.q.${dispatchQualityOf(c.score)}`) }));
}

/** 確認鈕：寫這個人真的會帶回多少（依品質倍率），不是任務的基本數字 */
export function dispatchGoLabel(
    jobId: string, who: DispatchCandidate, t: DailyDispatchT, catalog: readonly DispatchJobDef[] = DISPATCH_JOB_CATALOG,
): { label: string; sub: string } {
    const job = catalog.find((j) => j.jobId === jobId);
    const label = t('ui.dispatch.go', who.name);
    if (!job) return { label, sub: '' };
    const hours = hoursOf(job.durationMs);
    if (!job.reward) return { label, sub: t('ui.dispatch.hours', hours) };
    return { label, sub: t('ui.dispatch.goGain', hours, rewardName(job, t), String(dispatchRewardAmount(job.reward, dispatchQualityOf(who.score)))) };
}

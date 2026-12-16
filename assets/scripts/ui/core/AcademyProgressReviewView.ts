// @spec-source → 學府進度回顧畫面（12/10 總 PM 指示；間隔與目標值待 PM 校準）
/**
 * AcademyProgressReviewView — 學府進度回顧畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 顯示四件事：
 * 1. 近期五維合計增量（或尚無紀錄的提示）與下一個里程碑。
 * 2. 五維現況（各維數值）。期中回合前，另外顯示距離期中目標（五維合計門檻）還差多少。
 * 3. 目前預估評級與教官一句評語（取自 buildProgressReview 的鼓勵語鍵）。
 * 4. 確定鍵：只回呼 onConfirm()，不改引擎、不改快照。
 *
 * 輸出 AcademyFlowViewState，節點 id 見 academy-progress-review-main.json，由 applyFlowView 套用。
 * 本檔不接 FlowController、不接 LobbyScene；接線另案。
 */
import { ACADEMY_GROWTH_RULES } from '../../core/systems/nurture/AcademyGrowthRules';
import {
    buildProgressReview,
    type AcademyProgressReview,
    type AcademyProgressReviewSnapshot,
} from '../../core/systems/nurture/AcademyProgressReview';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { statLabelText, type AcademyFlowTextLookup, type AcademyFlowViewState } from './AcademyFlowView';

const K = 'ui.academy.progress_review.';

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '學府進度回顧',
    [`${K}gain`]: '近 {0} 回合五維合計增加 {1}',
    [`${K}next_milestone`]: '距離{0}還有 {1} 回合',
    [`${K}estimated_grade`]: '目前預估評級 {0}',
    [`${K}no_history`]: '這段時間還沒有足夠的紀錄',
    [`${K}milestone.midterm`]: '期中考評',
    [`${K}milestone.summerCamp`]: '夏訓',
    [`${K}milestone.comingOfAge`]: '弱冠禮',
    [`${K}milestone.graduation`]: '結業考評',
    [`${K}encourage.start`]: '學府的路才剛開始，先把每一回合踏實走好。',
    [`${K}encourage.rising`]: '這段時間五維穩定成長，照這個節奏繼續下去。',
    [`${K}encourage.steady`]: '這段時間進步不多，調整一下訓練方向，下一段會更好。',
    [`${K}tutor_label`]: '教官評語',
    [`${K}gap`]: '距離期中目標（五維合計 {0}）還差 {1}',
    [`${K}gap_met`]: '已達期中目標（五維合計 {0}）',
    [`${K}confirm`]: '知道了',
};

export const ACADEMY_PROGRESS_REVIEW_STAT_SLOTS = ACADEMY_STAT_KEYS.length;

export interface AcademyProgressReviewStatRow {
    readonly key: AcademyStatKey;
    readonly value: number;
}

/** 期中目標差距；期中回合之後不顯示（null） */
export interface AcademyProgressReviewGap {
    readonly target: number;
    readonly total: number;
    readonly remaining: number;
    readonly met: boolean;
}

export interface AcademyProgressReviewViewModel {
    readonly review: AcademyProgressReview;
    readonly stats: readonly AcademyProgressReviewStatRow[];
    readonly gap: AcademyProgressReviewGap | null;
}

function safeNumber(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** 建立進度回顧畫面資料。不修改傳入的快照。 */
export function buildAcademyProgressReviewViewModel(
    snapshot: Readonly<AcademyProgressReviewSnapshot>,
): AcademyProgressReviewViewModel {
    const review = buildProgressReview(snapshot);
    const stats = ACADEMY_STAT_KEYS.map((key) => ({ key, value: safeNumber(snapshot.stats?.[key]) }));

    let gap: AcademyProgressReviewGap | null = null;
    if (review.nextMilestone?.id === 'midterm') {
        const target = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const total = stats.reduce((sum, row) => sum + row.value, 0);
        gap = { target, total, remaining: Math.max(0, target - total), met: total >= target };
    }
    return { review, stats, gap };
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_PROGRESS_REVIEW_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 把畫面資料轉成節點內容（文字與顯示開關）；確定鍵恆可按 */
export function academyProgressReviewView(
    model: Readonly<AcademyProgressReviewViewModel>,
    lookup: AcademyFlowTextLookup,
): AcademyFlowViewState {
    const { review } = model;
    const texts: Record<string, string> = {
        academyProgressTitle: textOf(lookup, `${K}title`),
        academyProgressGain: review.hasHistory
            ? textOf(lookup, `${K}gain`, review.coveredTurns, review.totalGain)
            : textOf(lookup, `${K}no_history`),
        academyProgressNext: review.nextMilestone
            ? textOf(lookup, `${K}next_milestone`, textOf(lookup, `${K}milestone.${review.nextMilestone.id}`), review.nextMilestone.turnsLeft)
            : '',
        academyProgressGrade: textOf(lookup, `${K}estimated_grade`, review.estimatedGrade),
        academyProgressGap: '',
        academyProgressTutorLabel: textOf(lookup, `${K}tutor_label`),
        academyProgressTutorLine: textOf(lookup, review.encourageKey),
        academyProgressConfirmLabel: textOf(lookup, `${K}confirm`),
    };
    const actives: Record<string, boolean> = { academyProgressGap: false };
    const enabled: Record<string, boolean> = { academyProgressConfirm: true };

    for (let i = 0; i < ACADEMY_PROGRESS_REVIEW_STAT_SLOTS; i++) {
        const row = model.stats[i];
        texts[`academyProgressStatName${i}`] = row ? statLabelText(lookup, row.key) : '';
        texts[`academyProgressStatValue${i}`] = row ? String(row.value) : '';
    }

    if (model.gap) {
        texts.academyProgressGap = model.gap.met
            ? textOf(lookup, `${K}gap_met`, model.gap.total)
            : textOf(lookup, `${K}gap`, model.gap.target, model.gap.remaining);
        actives.academyProgressGap = true;
    }
    return { texts, actives, enabled };
}

/** 按下確定鍵：只回呼 onConfirm()，回傳 true。這裡不改引擎、不改快照。 */
export function pressAcademyProgressReviewConfirm(onConfirm: () => void): boolean {
    onConfirm();
    return true;
}


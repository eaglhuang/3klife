// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547) 版面與色碼；學府培育心情季事件與期中達標規格書.md §4 期中達標（PROG-2-11272）
/**
 * AcademyStageView — 修業主畫面「舞台」的 ViewModel（純邏輯，不依賴 cc）
 *
 * 把快照與引擎給的課程卡整理成畫面要的資料：倒數目標、心情、五維評級、五張課程卡（教官、好感、
 * 預估增益、失敗率、彩圈）、操作提示與訓練演出劇本。修業頁經 AcademySessionExtra 取用；訓練演出劇本由 AcademyTrainFxLayer 照單繪製。
 * 門檻值一律讀引擎現有設定，本檔不自訂遊戲規則；評級字母分段只供顯示（暫定）。
 *
 * Unity 對照：像 Presenter 產出的 ViewModel，MonoBehaviour 只負責畫。
 */
import { ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, chronicleKindOf, type AcademyStateSnapshot, type AcademyStatKey, type AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES, academyMidtermGoalTotal, clampMood, midtermGoalMet, moodTierOf } from '../../core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_GRADE_SCORE_MIN, academyRatingScore, midtermMissRatingDeduction } from '../../core/systems/nurture/AcademyGraduation';
import { isSummerCampComplete, readSummerCampState, summerCampRules } from '../../core/systems/nurture/AcademySummerCamp';
import type { IAcademyCourseCard, IAcademyTrainFx } from '../../core/systems/nurture/AcademyCoursePlacement';
import { resolveMentorResonanceGlow } from './AcademyMentorResonanceGlow';
import { academyTextOf, statLabelText, type AcademyFlowTextLookup, type AcademySessionMode } from './AcademyFlowView';
import { academyHelpModel, type AcademyHelpId, type AcademyHelpPanelModel } from './AcademyHelpButton';

/**
 * 新文字申請中、四語系 JSON 尚未收錄的預設中文（翻譯管理員收錄後移出）。
 * 不放進 ACADEMY_STAGE_FALLBACK_ZH_TW，避免語系對照測試要求四語系先有鍵。
 */
export const ACADEMY_STAGE_PENDING_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.stage.summer.left': '夏訓還剩 {0} 回合',
};

export const ACADEMY_STAGE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.stage.goal.midterm': '下一個目標：期中考評（第 {0} 回合）',
    'ui.academy.stage.goal.rite': '下一個目標：弱冠禮（第 {0} 回合）',
    'ui.academy.stage.goal.graduation': '下一個目標：結業（第 {0} 回合）',
    'ui.academy.stage.goal.left': '還剩 {0} 回合',
    'ui.academy.stage.goal.total': '五維合計 {0} / {1}',
    'ui.academy.stage.goal.total_only': '五維合計 {0}',
    'ui.academy.stage.goal.score': '評級分 {0} / {1}',
    'ui.academy.stage.goal.met': '已達標',
    'ui.academy.stage.goal.short': '尚差 {0}',
    'ui.academy.stage.goal.rite_note': '屆時三選一領悟戰法',
    'ui.academy.stage.goal.grade': '衝刺 {0} 級',
    'ui.academy.stage.goal.top': '已達 S 級',
    'ui.academy.stage.midterm_done.met': '期中考評：已達標',
    'ui.academy.stage.midterm_done.missed': '期中考評：未達標',
    'ui.academy.stage.course.gain': '+{0}',
    'ui.academy.stage.course.fail': '失敗率 {0}%',
    'ui.academy.stage.course.bonus': '教官加成 +{0}%',
    'ui.academy.stage.course.empty': '無教官',
    'ui.academy.stage.course.more': '+{0}',
    'ui.academy.stage.course.rainbow': '彩圈',
    'ui.academy.stage.course.friendship': '友情訓練',
    'ui.academy.stage.mentor.bond': '羈絆 {0}',
    'ui.academy.stage.hint.tap': '點一下課程看預估，再點一次開始',
    'ui.academy.stage.hint.rainbow': '彩圈出現了！抓緊機會',
    'ui.academy.stage.hint.selected': '再點一次開始{0}訓練：預估 +{1}，失敗率 {2}%',
    'ui.academy.stage.fx.rainbow': '彩圈爆發！',
    'ui.academy.stage.fx.double_rainbow': '連環彩圈！',
    'ui.academy.stage.fx.success': '訓練成功',
    'ui.academy.stage.fx.fail': '訓練失手',
    'ui.academy.stage.fx.setback': '精力不濟',
    'ui.academy.stage.fx.unlock': '{0} 可以出彩圈了',
    'ui.academy.stage.fx.skip': '點一下跳過',
    'ui.academy.ux.guide_default': '先選一項修習，精力用完就休息。',
    'ui.academy.ux.stat_short.str': '力',
    'ui.academy.ux.stat_short.int': '智',
    'ui.academy.ux.stat_short.lea': '統',
    'ui.academy.ux.stat_short.pol': '政',
    'ui.academy.ux.stat_short.cha': '魅',
    'ui.academy.friendship_ready': '師承共鳴！本回合訓練加成 {0}%',
};

/** 一張課程卡最多畫幾位教官頭像，其餘用「+N」表示 */
export const STAGE_MENTOR_SLOTS = 3;
const BOND_MAX = 100;

/** 屬性評級分段（顯示用，單項上限 500） */
const STAT_GRADES: readonly { grade: string; min: number }[] = [
    { grade: 'S', min: 400 }, { grade: 'A', min: 300 }, { grade: 'B', min: 200 },
    { grade: 'C', min: 120 }, { grade: 'D', min: 70 }, { grade: 'E', min: 30 }, { grade: 'F', min: 0 },
];

export function statGradeOf(value: number): string {
    return (STAT_GRADES.find((g) => value >= g.min) ?? STAT_GRADES[STAT_GRADES.length - 1]).grade;
}

export function statTotalOf(stats: Readonly<AcademyStats>): number {
    return ACADEMY_STAT_KEYS.reduce((sum, k) => sum + stats[k], 0);
}

export type StageGoalStatus = 'met' | 'short' | 'info';

export interface StageGoalModel {
    title: string;
    left: string;
    progress: string;
    statusText: string;
    status: StageGoalStatus;
    /** 進度條 0～1；沒有門檻的目標為 null */
    ratio: number | null;
    /** 期中考評結束後的結果提示；考評前為空字串 */
    history: string;
}

export interface StageMentorModel {
    id: string;
    name: string;
    bondRatio: number;
    /** 羈絆數值文字（例：羈絆 45）；畫面不再顯示，保留給除錯與測試 */
    bondText: string;
    /** 羈絆原始值（0～100）；畫面用 bondRingTier 決定頭像外圈級別 */
    bond: number;
    /** 支援卡（友情訓練用支援卡亮）；教官為 false */
    support: boolean;
    isSpecialty: boolean;
    rainbow: boolean;
    /** 女將：頭像框用粉紅，男將用淺藍（查不到性別當男將） */
    female: boolean;
}

export interface StageCourseModel {
    stat: AcademyStatKey;
    gainText: string;
    failText: string;
    failLevel: 'safe' | 'warn' | 'danger';
    bonusText: string;
    emptyText: string;
    moreText: string;
    rainbowText: string;
    rainbow: boolean;
    selected: boolean;
    mentors: StageMentorModel[];
}

export interface StageStatModel {
    stat: AcademyStatKey;
    label: string;
    /** 單字簡稱（雷達軸名用） */
    shortLabel: string;
    value: number;
    grade: string;
}

export interface StageModel {
    childId: string;
    goal: StageGoalModel;
    /** 夏訓剩餘回合的獨立一行；沒有進行中的夏訓時為 null（畫面不顯示該行） */
    summerLeft: string | null;
    moodId: string;
    stats: StageStatModel[];
    courses: StageCourseModel[];
    hint: string;
    resonanceHint: string;
    /** 「？說明鈕」的面板資料：主畫面說明，預設收起 */
    help: AcademyHelpPanelModel;
    /** 引導官框內的一句話：師承共鳴提示優先，其次操作提示，沒有就用預設建議 */
    guideText: string;
}

export interface StageInput {
    snapshot: Readonly<AcademyStateSnapshot>;
    cards: readonly IAcademyCourseCard[];
    selected: AcademyStatKey | null;
    mode: AcademySessionMode;
    /** 教官是否為女將；沒給就一律當男將 */
    isFemale?: (mentorId: string) => boolean;
    /** 目前展開的說明面板；沒給就全部收起 */
    helpOpen?: AcademyHelpId | null;
}

type T = (key: string, ...args: (string | number)[]) => string;

/** 查語系；呼叫端查無時退回本檔 zh-TW 預設 */
export function stageTextOf(lookup: AcademyFlowTextLookup): T {
    return (key, ...args) => academyTextOf((k) => {
        const found = lookup(k);
        return found === k ? (ACADEMY_STAGE_FALLBACK_ZH_TW[k] ?? ACADEMY_STAGE_PENDING_ZH_TW[k] ?? k) : found;
    }, key, ...args);
}

const K = 'ui.academy.stage.';

export function stageGoalOf(snapshot: Readonly<AcademyStateSnapshot>, lookup: AcademyFlowTextLookup): StageGoalModel {
    const t = stageTextOf(lookup);
    const turn = Math.min(snapshot.currentTurn, ACADEMY_TOTAL_TURNS);
    const total = statTotalOf(snapshot.stats);
    const midterm = ACADEMY_GROWTH_RULES.midtermGoal;
    // 期中考評在該回合開始前就結算：回合到了、打斷點未處理時，仍顯示期中目標
    const beforeMidterm = turn < midterm.turn || snapshot.pendingInterrupt === 'MIDTERM';
    const history = beforeMidterm ? '' : midtermHistory(snapshot, t);
    // 倒數歸零（已過該節點）時整行留空，由畫面隱藏，不顯示「還剩 0 回合」
    const left = (target: number): string => (target - turn > 0 ? t(`${K}goal.left`, target - turn) : '');

    if (beforeMidterm) {
        const need = academyMidtermGoalTotal();
        const met = midtermGoalMet(snapshot.stats);
        return {
            title: t(`${K}goal.midterm`, midterm.turn), left: left(midterm.turn),
            progress: t(`${K}goal.total`, total, need),
            statusText: met ? t(`${K}goal.met`) : t(`${K}goal.short`, need - total),
            status: met ? 'met' : 'short', ratio: Math.min(1, total / need), history,
        };
    }
    if (turn < midterm.comingOfAgeTurn) {
        return {
            title: t(`${K}goal.rite`, midterm.comingOfAgeTurn), left: left(midterm.comingOfAgeTurn), progress: t(`${K}goal.total_only`, total),
            statusText: t(`${K}goal.rite_note`), status: 'info', ratio: null, history,
        };
    }
    const score = academyRatingScore(snapshot.stats, midtermMissRatingDeduction(snapshot.midtermMissed));
    const next = (['B', 'A', 'S'] as const).find((g) => score < ACADEMY_GRADE_SCORE_MIN[g]);
    const need = ACADEMY_GRADE_SCORE_MIN[next ?? 'S'];
    return {
        title: t(`${K}goal.graduation`, ACADEMY_TOTAL_TURNS), left: left(ACADEMY_TOTAL_TURNS),
        progress: t(`${K}goal.score`, score, need),
        statusText: next ? `${t(`${K}goal.grade`, next)}　${t(`${K}goal.short`, need - score)}` : t(`${K}goal.top`),
        status: next ? 'short' : 'met', ratio: Math.min(1, score / need), history,
    };
}

/**
 * 夏訓剩餘回合（獨立資料來源：快照 summerCamp）。沒有夏訓、或已修滿時回 null，不產生 0 或空字串。
 */
export function stageSummerLeftOf(snapshot: Readonly<AcademyStateSnapshot>, lookup: AcademyFlowTextLookup): string | null {
    const state = readSummerCampState(snapshot.summerCamp);
    if (!state || isSummerCampComplete(state)) return null;
    const remaining = summerCampRules().turns - state.turnsDone;
    if (remaining <= 0) return null;
    return stageTextOf(lookup)(`${K}summer.left`, remaining);
}

/** 期中結果看紀事（引擎在考評時寫「期中達標／期中未達標」） */
function midtermHistory(snapshot: Readonly<AcademyStateSnapshot>, t: T): string {
    if (snapshot.chronicles.some((c) => chronicleKindOf(c) === 'MIDTERM_MET')) return t(`${K}midterm_done.met`);
    if (snapshot.chronicles.some((c) => chronicleKindOf(c) === 'MIDTERM_MISSED')) return t(`${K}midterm_done.missed`);
    return '';
}

function courseOf(card: IAcademyCourseCard | undefined, stat: AcademyStatKey, selected: boolean, t: T, isFemale?: (id: string) => boolean): StageCourseModel {
    const mentors = card?.mentors ?? [];
    // 彩圈教官排前面，超出格數時不會被藏掉
    const ordered = [...mentors].sort((a, b) => Number(b.rainbow) - Number(a.rainbow));
    const fail = card?.failRatePct ?? 0;
    return {
        stat,
        gainText: card ? t(`${K}course.gain`, card.gainPreview) : '',
        failText: card ? t(`${K}course.fail`, fail) : '',
        failLevel: fail >= 30 ? 'danger' : fail > 0 ? 'warn' : 'safe',
        bonusText: card && card.bonusPct > 0 ? t(`${K}course.bonus`, card.bonusPct) : '',
        emptyText: mentors.length === 0 ? t(`${K}course.empty`) : '',
        moreText: mentors.length > STAGE_MENTOR_SLOTS ? t(`${K}course.more`, mentors.length - STAGE_MENTOR_SLOTS) : '',
        // 支援卡亮的彩圈叫「友情訓練」（PROG-2-12504）
        rainbowText: !card?.rainbow ? '' : mentors.some((m) => m.rainbow && m.source === 'support') ? t(`${K}course.friendship`) : t(`${K}course.rainbow`),
        rainbow: !!card?.rainbow,
        selected,
        mentors: ordered.slice(0, STAGE_MENTOR_SLOTS).map((m) => ({
            id: m.id, name: m.name, bondRatio: Math.max(0, Math.min(1, m.bond / BOND_MAX)),
            bondText: t(`${K}mentor.bond`, Math.max(0, Math.min(BOND_MAX, Math.floor(m.bond)))), bond: m.bond, support: m.source === 'support',
            isSpecialty: m.isSpecialty, rainbow: m.rainbow, female: isFemale?.(m.id) === true,
        })),
    };
}

export function stageModel(input: Readonly<StageInput>, lookup: AcademyFlowTextLookup): StageModel {
    const t = stageTextOf(lookup);
    const s = input.snapshot;
    const idle = input.mode === 'idle';
    const courses = ACADEMY_STAT_KEYS.map((stat) => courseOf(
        input.cards.find((c) => c.stat === stat), stat, idle && input.selected === stat, t, input.isFemale));
    const picked = idle && input.selected ? input.cards.find((c) => c.stat === input.selected) : undefined;
    const hint = !idle ? ''
        : picked ? t(`${K}hint.selected`, statLabelText(lookup, picked.stat), picked.gainPreview, picked.failRatePct)
            : courses.some((c) => c.rainbow) ? t(`${K}hint.rainbow`) : t(`${K}hint.tap`);
    const resonance = resolveMentorResonanceGlow(input.mode === 'settling' ? s.lastTrainMentorEffect : null);
    return {
        childId: s.childId,
        goal: stageGoalOf(s, lookup),
        summerLeft: stageSummerLeftOf(s, lookup),
        moodId: moodTierOf(clampMood(s.mood)).id,
        stats: ACADEMY_STAT_KEYS.map((stat) => ({
            stat, label: statLabelText(lookup, stat), shortLabel: t(`ui.academy.ux.stat_short.${stat}`), value: s.stats[stat], grade: statGradeOf(s.stats[stat]),
        })),
        courses,
        hint,
        resonanceHint: resonance.visible ? t('ui.academy.friendship_ready', `+${resonance.bonusPct - 100}`) : '',
        help: academyHelpModel('stage', lookup, input.helpOpen === 'stage'),
        guideText: (resonance.visible ? t('ui.academy.friendship_ready', `+${resonance.bonusPct - 100}`) : '') || hint || t('ui.academy.ux.guide_default'),
    };
}

// ── 訓練演出劇本 ──────────────────────────────────────

export type TrainFxTier = 'rainbow' | 'normal' | 'fail';

export interface TrainFxScript {
    tier: TrainFxTier;
    durationSec: number;
    sparks: number;
    rays: number;
    rings: number;
    shakePx: number;
    sounds: readonly string[];
    title: string;
    statLabel: string;
    gain: number;
    /** 屬性數字從 from 滾到 to */
    from: number;
    to: number;
    notes: string[];
    /** 獲得跳字（學識點、師承提示）；沒有時為空字串 */
    reward: string;
    skipText: string;
}

/** 訓練結果對應的音效（audio bundle 的 clip 名）與音量；修業頁播放（AcademySessionSfx），演出劇本也引用 */
export const ACADEMY_TRAIN_SFX: Readonly<Record<TrainFxTier, { sounds: readonly string[]; volume: number }>> = {
    rainbow: { sounds: ['ult_c_burst', 'tactic_heal_sparkle'], volume: 1 },
    normal: { sounds: ['buff'], volume: 0.7 },
    fail: { sounds: ['hurt'], volume: 0.7 },
};

/** 演出用到的音效，畫面開啟時預載 */
export const ACADEMY_FX_SOUNDS: readonly string[] = Object.values(ACADEMY_TRAIN_SFX).flatMap((s) => s.sounds);

/** 失敗優先，其次彩圈（友情訓練大成功），其餘一般成功 */
export function trainFxTierOf(fx: Readonly<Pick<IAcademyTrainFx, 'failed' | 'rainbow'>>): TrainFxTier {
    return fx.failed ? 'fail' : fx.rainbow ? 'rainbow' : 'normal';
}

export function trainFxScript(
    fx: Readonly<IAcademyTrainFx>,
    before: Readonly<AcademyStats>,
    after: Readonly<AcademyStats>,
    mentorNames: Readonly<Record<string, string>>,
    lookup: AcademyFlowTextLookup,
    reward = '',
): TrainFxScript {
    const t = stageTextOf(lookup);
    const tier = trainFxTierOf(fx);
    const notes = fx.bondChanges.filter((c) => c.unlockedRainbow).map((c) => t(`${K}fx.unlock`, mentorNames[c.id] ?? c.id));
    if (fx.setback && !fx.failed) notes.push(t(`${K}fx.setback`));
    const multi = fx.rainbowCount > 1;
    const title = tier === 'fail' ? t(`${K}fx.fail`)
        : tier === 'normal' ? t(`${K}fx.success`)
            : t(multi ? `${K}fx.double_rainbow` : `${K}fx.rainbow`);
    const base = {
        rainbow: { durationSec: 2.4, sparks: multi ? 72 : 52, rays: 18, rings: 3, shakePx: multi ? 26 : 18, sounds: ACADEMY_TRAIN_SFX.rainbow.sounds },
        normal: { durationSec: 0.9, sparks: 12, rays: 0, rings: 1, shakePx: 0, sounds: ACADEMY_TRAIN_SFX.normal.sounds },
        fail: { durationSec: 1.2, sparks: 10, rays: 0, rings: 0, shakePx: 9, sounds: ACADEMY_TRAIN_SFX.fail.sounds },
    }[tier];
    return {
        tier, ...base, title, notes, reward,
        statLabel: statLabelText(lookup, fx.stat),
        // 數字必須與結算、五維卡同源：增量取 before→after 的實際差，不用引擎的訓練基礎值
        gain: after[fx.stat] - before[fx.stat],
        from: before[fx.stat], to: after[fx.stat],
        skipText: t(`${K}fx.skip`),
    };
}

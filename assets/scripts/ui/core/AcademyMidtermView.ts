// @spec-source → 學府培育心情季事件與期中達標規格書.md §4；設計稿 academy-ux-1205 第 4 頁期中考評
/**
 * AcademyMidtermView — 學府期中考評專用畫面（分數條、五維小結、三張方針卡）
 *
 * 純邏輯（不依賴 cc）：輸出 FlowView，節點 id 見 academy-midterm-main.json，由 applyFlowView 套用。
 * 按鈕 id 沿用打斷彈窗的 interruptOption0..2／interruptConfirm，接線端可直接重用同一組 bindings。
 *
 * 門檻與獎懲一律讀 academy-growth-rules.json 的 midtermGoal。引擎在打斷點出現時就已結算獎懲，
 * 這裡顯示的是結算後的五維（達標者加完仍達標、未達標者五維不變，判定不受影響）。
 *
 * 指針定位：applyFlowView 只能改「寬度 = 父層寬 × 比例」。指針軌道 midtermMarkerRail 的寬度設為分數條的兩倍，
 * 指針置中放在 midtermMarker 內，所以 midtermMarker 的中心剛好落在分數條的同一比例位置。
 */
import { ACADEMY_GROWTH_RULES, academyMidtermGoalTotal, type AcademyGrowthRules } from '../../core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_TUNING } from '../../core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, type AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { academyTextOf, statLabelText, type AcademyFlowTextLookup, type AcademyFlowViewState } from './AcademyFlowView';

export const ACADEMY_MIDTERM_OPTION_SLOTS = 3;

/** 達標下限在分數條上的位置（與版面兩段的分界一致）；滿條＝門檻 ÷ 此值 */
export const ACADEMY_MIDTERM_PASS_AT = 0.5;

/** 指針中心不貼到兩端，避免「學子目前」標籤超出面板 */
export const ACADEMY_MIDTERM_MARKER_MIN = 0.07;
export const ACADEMY_MIDTERM_MARKER_MAX = 0.93;

const K = 'ui.academy.ux.midterm_';
const SEE_RESULT_KEY = 'ui.academy.ux.see_result';

/**
 * 語系檔還沒有這些 key 時的繁中後備字。
 * 前段沿用施工卡 A（#3613）已定的鍵名；後段是本畫面另需、尚未進語系檔的鍵。
 */
export const ACADEMY_MIDTERM_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '期中考評',
    [`${K}sub`]: '第 {0} 回合 ・ 學府修業期中檢視',
    [`${K}goal`]: '考評目標：達標門檻 {0}',
    [`${K}now`]: '學子目前 {0}',
    [`${K}seg_low`]: '未達標',
    [`${K}seg_pass`]: '達標',
    [`${K}summary`]: '五維達標小結',
    [`${K}policy_title`]: '本期方針',
    [`${K}policy_pick`]: '三選一',
    [`${K}pick_hint`]: '選定本期方針後，即可看結果。',
    [SEE_RESULT_KEY]: '看結果',

    [`${K}turn`]: '第 {0} 回合',
    [`${K}tick_pass`]: '達標下限 {0}',
    [`${K}result_met`]: '五維合計達標，獎勵已入帳：五維各 +{0}',
    [`${K}result_miss`]: '五維合計未達標：精力 {0}',
    [`${K}total`]: '合計 {0}／達標 {1}',
    [`${K}seal.STRENGTH`]: '強',
    [`${K}seal.BALANCE`]: '均',
    [`${K}seal.NOURISH`]: '養',
};

/** 方針說明沿用打斷彈窗的語系 key 與引擎數值 */
const POLICY_DESC_ARGS: Readonly<Record<string, readonly number[]>> = {
    STRENGTH: [ACADEMY_TUNING.midtermStrengthPrimaryPct, ACADEMY_TUNING.midtermStrengthOtherPct],
    BALANCE: [ACADEMY_TUNING.midtermBalanceLowestPct, ACADEMY_TUNING.midtermBalanceExtraEnergy],
    NOURISH: [ACADEMY_TUNING.midtermNourishEnergyPerTurn],
};

export interface AcademyMidtermViewModel {
    turn: number;
    stats: AcademyStats;
    /** snapshot.interruptOptions（方針 id，順序即卡片順序） */
    options: readonly string[];
    /** 玩家點選中的方針；未選為 null */
    picked: string | null;
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const fallback = ACADEMY_MIDTERM_FALLBACK_ZH_TW[key];
    const withFallback: AcademyFlowTextLookup = (k) => {
        const localized = lookup(k);
        return localized === k ? (fallback ?? k) : localized;
    };
    return academyTextOf(withFallback, key, ...args);
}

export function academyMidtermView(
    vm: Readonly<AcademyMidtermViewModel>,
    lookup: AcademyFlowTextLookup,
    goal: AcademyGrowthRules['midtermGoal'] = ACADEMY_GROWTH_RULES.midtermGoal,
): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => textOf(lookup, K + key, ...args);
    const total = ACADEMY_STAT_KEYS.reduce((sum, key) => sum + vm.stats[key], 0);
    // 預設規則（JSON midtermGoal）跟 v66 開關（680／600）；注入的 goal 用它自己的門檻
    const threshold = goal === ACADEMY_GROWTH_RULES.midtermGoal ? academyMidtermGoalTotal() : goal.fiveStatTotalAtLeast;
    const met = total >= threshold;
    const ratio = threshold > 0 ? (total / threshold) * ACADEMY_MIDTERM_PASS_AT : 1;

    const texts: Record<string, string> = {
        midtermTitle: t('title'),
        midtermSubtitle: t('sub', vm.turn),
        midtermTurn: t('turn', vm.turn),
        midtermGoalTitle: t('goal', threshold),
        midtermSegMiss: t('seg_low'),
        midtermSegPass: t('seg_pass'),
        midtermMarkerLabel: t('now', total),
        midtermTickZero: '0',
        midtermTickPass: t('tick_pass', threshold),
        midtermResult: met ? t('result_met', goal.metReward.statDelta) : t('result_miss', goal.missPenalty.energyDelta),
        midtermStatsTitle: t('summary'),
        midtermStatsTotal: t('total', total, threshold),
        midtermPolicyTitle: t('policy_title'),
        midtermPolicySub: t('policy_pick'),
        midtermHint: t('pick_hint'),
        interruptConfirmLabel: textOf(lookup, SEE_RESULT_KEY),
    };
    const actives: Record<string, boolean> = {};
    const enabled: Record<string, boolean> = { interruptConfirm: vm.picked !== null };

    for (const key of ACADEMY_STAT_KEYS) {
        texts[`midtermStatName_${key}`] = statLabelText(lookup, key);
        texts[`midtermStatValue_${key}`] = String(vm.stats[key]);
    }

    for (let i = 0; i < ACADEMY_MIDTERM_OPTION_SLOTS; i++) {
        const id = vm.options[i];
        const args = id === undefined ? undefined : POLICY_DESC_ARGS[id];
        const known = id !== undefined && args !== undefined;
        actives[`interruptOption${i}`] = known;
        actives[`midtermPicked${i}`] = known && vm.picked === id;
        enabled[`interruptOption${i}`] = known;
        texts[`midtermSeal${i}`] = known ? t(`seal.${id}`) : '';
        texts[`midtermPolicyName${i}`] = known ? academyTextOf(lookup, `ui.academy.int.midterm.${id}.name`) : '';
        texts[`midtermPolicyDesc${i}`] = known ? academyTextOf(lookup, `ui.academy.int.midterm.${id}.desc`, ...args) : '';
    }

    const marker = Math.max(ACADEMY_MIDTERM_MARKER_MIN, Math.min(ACADEMY_MIDTERM_MARKER_MAX, ratio));
    return { texts, actives, enabled, fills: { midtermMarker: marker } };
}

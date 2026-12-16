// @spec-source → 夏訓選擇畫面稿 71-summer-camp（academy-flow-1209，12/09 提案；數值為占位，待 PM 校準）
/**
 * AcademySummerCampView — 夏訓（避暑講學）選擇與進度的純資料模型（純邏輯，不依賴 cc）。
 *
 * 只回答畫面要顯示什麼：四張方針卡（名稱、主修加成、其餘倍率、精力門檻、可否選與不可選原因）、
 * 進度（第幾回合／共幾回合）、完成後的結果摘要。判定全部沿用 AcademySummerCamp 的規則，不另寫一套。
 * 文字只給 i18n key 與參數，不在這裡翻譯；不改傳入的物件。
 *
 * 未接入 AcademyFlowView、AcademyFlowController、LobbyScene 或 GameSession；接點見任務回報。
 */
import {
    ACADEMY_SUMMER_CAMP_POLICIES,
    canStartSummerCamp,
    isSummerCampComplete,
    summerCampRules,
    type AcademySummerCampPolicy,
    type AcademySummerCampState,
} from './AcademySummerCamp';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';

/** 方針卡上「主修加成」的一列：屬性與倍率（百分比整數，150 = ×1.5）。 */
export interface AcademySummerCampFocusRow {
    readonly stat: AcademyStatKey;
    /** 屬性名稱的 i18n key */
    readonly statLabelKey: string;
    readonly pct: number;
}

/** 不可選原因；params 由畫面填入（例如所需精力）。 */
export interface AcademySummerCampBlockReason {
    readonly key: string;
    readonly params: Readonly<Record<string, number>>;
}

export interface AcademySummerCampPolicyCard {
    readonly id: AcademySummerCampPolicy;
    readonly nameKey: string;
    readonly descKey: string;
    /** 主修屬性（依 ACADEMY_STAT_KEYS 順序）；沒有主修的方針為空陣列 */
    readonly focus: readonly AcademySummerCampFocusRow[];
    /** 非主修屬性的倍率（百分比整數） */
    readonly otherPct: number;
    /** 本次夏訓附帶的出遊事件次數 */
    readonly outingEvents: number;
    /** 此卡是否為畫面上目前選取的方針 */
    readonly selected: boolean;
    readonly enabled: boolean;
    /** 不可選時的原因；可選為 null */
    readonly blockReason: AcademySummerCampBlockReason | null;
}

export interface AcademySummerCampProgress {
    /** 未開始為 0；進行中為即將修習的第幾回合（1 起算）；完成後為最後一回合 */
    readonly currentTurn: number;
    readonly turnsTotal: number;
    readonly turnsDone: number;
    readonly turnsLeft: number;
    /** 0 ～ 100 的整數，供進度條使用 */
    readonly percent: number;
    /** 未開始／進行中／已完成三種狀態的文字 key */
    readonly statusKey: 'ui.academy.summercampview.status.notStarted' | 'ui.academy.summercampview.status.inProgress' | 'ui.academy.summercampview.status.done';
    /** 「第 {0} ／ 共 {1} 回合」的文字 key；{0} 填 currentTurn，{1} 填 turnsTotal */
    readonly turnTextKey: 'ui.academy.summercampview.progress.turn';
}

export interface AcademySummerCampResult {
    readonly policyId: AcademySummerCampPolicy;
    readonly policyNameKey: string;
    readonly turnsDone: number;
    readonly turnsTotal: number;
    readonly outingEventsLeft: number;
    /** 摘要文字 key；{0} 填 outingEventsLeft */
    readonly summaryKey: 'ui.academy.summercampview.result.summary';
}

export interface AcademySummerCampViewModel {
    /** 目前精力與開始夏訓所需精力，供畫面顯示門檻 */
    readonly energy: number;
    readonly requiredEnergy: number;
    readonly policies: readonly AcademySummerCampPolicyCard[];
    readonly progress: AcademySummerCampProgress;
    /** 夏訓完成後才有結果摘要；其餘為 null */
    readonly result: AcademySummerCampResult | null;
}

export interface AcademySummerCampViewInput {
    /** 角色目前精力 */
    readonly energy: number;
    /** 目前進行中或已完成的夏訓狀態；沒有夏訓為 null */
    readonly state?: AcademySummerCampState | null;
    /** 畫面上選取的方針（尚未開始前的預覽）；未給為 null */
    readonly selectedPolicy?: AcademySummerCampPolicy | null;
}

const POLICY_NAME_KEY: Readonly<Record<AcademySummerCampPolicy, string>> = {
    WEN: 'ui.academy.summercampview.policy.WEN.name',
    WU: 'ui.academy.summercampview.policy.WU.name',
    YOUXUE: 'ui.academy.summercampview.policy.YOUXUE.name',
    BALANCED: 'ui.academy.summercampview.policy.BALANCED.name',
};

const POLICY_DESC_KEY: Readonly<Record<AcademySummerCampPolicy, string>> = {
    WEN: 'ui.academy.summercampview.policy.WEN.desc',
    WU: 'ui.academy.summercampview.policy.WU.desc',
    YOUXUE: 'ui.academy.summercampview.policy.YOUXUE.desc',
    BALANCED: 'ui.academy.summercampview.policy.BALANCED.desc',
};

function statLabelKey(stat: AcademyStatKey): string {
    return `ui.academy.summercampview.stat.${stat}`;
}

function focusRowsFor(policy: AcademySummerCampPolicy): AcademySummerCampFocusRow[] {
    const focusPct = summerCampRules().policies[policy].focusPct;
    const rows: AcademySummerCampFocusRow[] = [];
    for (const stat of ACADEMY_STAT_KEYS) {
        const pct = focusPct[stat];
        if (pct === undefined) continue;
        rows.push({ stat, statLabelKey: statLabelKey(stat), pct });
    }
    return rows;
}

/** 夏訓狀態文字與進度數字；未開始時 currentTurn 為 0。 */
function buildProgress(state: AcademySummerCampState | null | undefined): AcademySummerCampProgress {
    const turnsTotal = summerCampRules().turns;
    if (!state) {
        return {
            currentTurn: 0,
            turnsTotal,
            turnsDone: 0,
            turnsLeft: turnsTotal,
            percent: 0,
            statusKey: 'ui.academy.summercampview.status.notStarted',
            turnTextKey: 'ui.academy.summercampview.progress.turn',
        };
    }
    const turnsDone = Math.min(turnsTotal, Math.max(0, state.turnsDone));
    const done = isSummerCampComplete(state);
    return {
        currentTurn: done ? turnsTotal : turnsDone + 1,
        turnsTotal,
        turnsDone,
        turnsLeft: turnsTotal - turnsDone,
        percent: Math.round((turnsDone / turnsTotal) * 100),
        statusKey: done ? 'ui.academy.summercampview.status.done' : 'ui.academy.summercampview.status.inProgress',
        turnTextKey: 'ui.academy.summercampview.progress.turn',
    };
}

/** 方針卡是否可選；已有夏訓時不可再選，精力不足也不可選。 */
function policyBlockReason(
    state: AcademySummerCampState | null | undefined,
    energy: number,
): AcademySummerCampBlockReason | null {
    if (state && isSummerCampComplete(state)) {
        return { key: 'ui.academy.summercampview.reason.finished', params: {} };
    }
    if (state) {
        return { key: 'ui.academy.summercampview.reason.inProgress', params: {} };
    }
    const start = canStartSummerCamp(energy);
    if (!start.ok) {
        return { key: 'ui.academy.summercampview.reason.energy', params: { required: start.requiredEnergy } };
    }
    return null;
}

function buildResult(state: AcademySummerCampState | null | undefined): AcademySummerCampResult | null {
    if (!state || !isSummerCampComplete(state)) return null;
    return {
        policyId: state.policy,
        policyNameKey: POLICY_NAME_KEY[state.policy],
        turnsDone: summerCampRules().turns,
        turnsTotal: summerCampRules().turns,
        outingEventsLeft: Math.max(0, state.outingEventsLeft),
        summaryKey: 'ui.academy.summercampview.result.summary',
    };
}

/** 組出夏訓選擇畫面的資料模型。不改傳入的狀態物件。 */
export function buildAcademySummerCampViewModel(input: AcademySummerCampViewInput): AcademySummerCampViewModel {
    const state = input.state ?? null;
    const selected = input.selectedPolicy ?? null;
    const energy = Number.isFinite(input.energy) ? input.energy : 0;
    const blockReason = policyBlockReason(state, energy);
    const rules = summerCampRules();

    const policies: AcademySummerCampPolicyCard[] = ACADEMY_SUMMER_CAMP_POLICIES.map((id) => {
        const rule = rules.policies[id];
        return {
            id,
            nameKey: POLICY_NAME_KEY[id],
            descKey: POLICY_DESC_KEY[id],
            focus: focusRowsFor(id),
            otherPct: rule.otherPct,
            outingEvents: rule.outingEvents,
            selected: selected === id,
            enabled: blockReason === null,
            blockReason,
        };
    });

    return {
        energy,
        requiredEnergy: canStartSummerCamp(energy).requiredEnergy,
        policies,
        progress: buildProgress(state),
        result: buildResult(state),
    };
}

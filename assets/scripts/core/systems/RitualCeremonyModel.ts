// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6 開蒙禮、§6.3 開蒙問道、§6A.5 方針沿用與切換（PROG-2-10406）
/**
 * RitualCeremonyModel — 開蒙禮儀式、問道方針與四拍開獎純邏輯（純邏輯，不依賴 cc）
 *
 * 數值來源：assets/resources/data/ritual-kaimeng.json（ritual.kaimeng，provisional）。
 * 缺欄位或型別錯誤時 parseKaimengRitualConfig 回傳明確失敗碼，模組載入時直接拋錯（fail-fast）。
 */
import ritualKaimengRaw from '../../../resources/data/ritual-kaimeng.json';

export type KaimengPolicy = 'steady' | 'risk' | 'odd';

/** 單一問道方針的效果（對應 ritual.kaimeng.policies[policy]） */
export interface KaimengPolicyEffects {
    readonly starDropChanceMul: number;
    readonly jumpStarChanceMul: number;
    readonly rareAwakenMul: number;
    /** 跳星與覺醒都沒中時，保底因子數的增減（risk 為 -1） */
    readonly pityPenaltyIfNoHit: number;
    /** 鎖定主色因子的出現率倍率（odd 為 1.5） */
    readonly focusMul: number;
}

/** ritual.kaimeng 設定（與 ritual-kaimeng.json 同形） */
export interface KaimengRitualConfig {
    readonly version: number;
    readonly provisional: boolean;
    readonly minFriendLv: number;
    readonly yearlyLimit: number;
    readonly teachLimitPerMentorPerYear: number;
    readonly feeSilver: number;
    readonly teachSeasons: number;
    readonly beatCount: number;
    readonly policies: Readonly<Record<KaimengPolicy, KaimengPolicyEffects>>;
}

export type KaimengConfigParseResult =
    | { ok: true; config: KaimengRitualConfig }
    | { ok: false; reason: 'CONFIG_MISSING_FIELD' | 'CONFIG_INVALID_FIELD'; field: string };

const POLICY_KEYS: readonly KaimengPolicy[] = ['steady', 'risk', 'odd'];
const POLICY_NUMBER_FIELDS: readonly (keyof KaimengPolicyEffects)[] = [
    'starDropChanceMul',
    'jumpStarChanceMul',
    'rareAwakenMul',
    'pityPenaltyIfNoHit',
    'focusMul',
];
const ROOT_NUMBER_FIELDS = [
    'version',
    'minFriendLv',
    'yearlyLimit',
    'teachLimitPerMentorPerYear',
    'feeSilver',
    'teachSeasons',
    'beatCount',
] as const;

/**
 * 解析 ritual.kaimeng 設定。任何缺欄位、非有限數、或方針缺漏都回傳失敗碼與欄位路徑，不吞錯。
 */
export function parseKaimengRitualConfig(raw: unknown): KaimengConfigParseResult {
    if (raw === null || typeof raw !== 'object') {
        return { ok: false, reason: 'CONFIG_MISSING_FIELD', field: '<root>' };
    }
    const root = raw as Record<string, unknown>;
    const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    for (const key of ROOT_NUMBER_FIELDS) {
        if (root[key] === undefined) return { ok: false, reason: 'CONFIG_MISSING_FIELD', field: key };
        if (!isNum(root[key])) return { ok: false, reason: 'CONFIG_INVALID_FIELD', field: key };
    }
    if (root.provisional === undefined) return { ok: false, reason: 'CONFIG_MISSING_FIELD', field: 'provisional' };
    if (typeof root.provisional !== 'boolean') return { ok: false, reason: 'CONFIG_INVALID_FIELD', field: 'provisional' };
    if (root.policies === undefined || root.policies === null || typeof root.policies !== 'object') {
        return { ok: false, reason: 'CONFIG_MISSING_FIELD', field: 'policies' };
    }
    const policiesRaw = root.policies as Record<string, unknown>;
    const policies = {} as Record<KaimengPolicy, KaimengPolicyEffects>;
    for (const key of POLICY_KEYS) {
        const entry = policiesRaw[key];
        if (entry === undefined || entry === null || typeof entry !== 'object') {
            return { ok: false, reason: 'CONFIG_MISSING_FIELD', field: 'policies.' + key };
        }
        const e = entry as Record<string, unknown>;
        for (const f of POLICY_NUMBER_FIELDS) {
            const path = 'policies.' + key + '.' + f;
            if (e[f] === undefined) return { ok: false, reason: 'CONFIG_MISSING_FIELD', field: path };
            if (!isNum(e[f])) return { ok: false, reason: 'CONFIG_INVALID_FIELD', field: path };
        }
        policies[key] = {
            starDropChanceMul: e.starDropChanceMul as number,
            jumpStarChanceMul: e.jumpStarChanceMul as number,
            rareAwakenMul: e.rareAwakenMul as number,
            pityPenaltyIfNoHit: e.pityPenaltyIfNoHit as number,
            focusMul: e.focusMul as number,
        };
    }
    return {
        ok: true,
        config: {
            version: root.version as number,
            provisional: root.provisional,
            minFriendLv: root.minFriendLv as number,
            yearlyLimit: root.yearlyLimit as number,
            teachLimitPerMentorPerYear: root.teachLimitPerMentorPerYear as number,
            feeSilver: root.feeSilver as number,
            teachSeasons: root.teachSeasons as number,
            beatCount: root.beatCount as number,
            policies,
        },
    };
}

const parsedKaimengConfig = parseKaimengRitualConfig(ritualKaimengRaw);
if (!parsedKaimengConfig.ok) {
    throw new Error('ritual-kaimeng: 設定缺欄位或錯誤 (' + parsedKaimengConfig.reason + ': ' + parsedKaimengConfig.field + ')');
}
/** 預設開蒙設定（來自 ritual-kaimeng.json） */
export const KAIMENG_RITUAL_CONFIG: KaimengRitualConfig = parsedKaimengConfig.config;
export type CompatSymbol = '◎' | '○' | '△' | '×';

export interface RitualMentorInput {
    id: string;
    name: string;
    gender: 'male' | 'female';
    isFemale: boolean;
    shimenId: string;
    shimenName: string;
    /** 與另一位傳承師是否為夫妻（非生父母時解鎖額外加成） */
    isSpousePair?: boolean;
}

export interface RitualInput {
    childId: string;
    childSurname: string;
    childGivenName: string;
    childAge: number;
    ritualDone: boolean;
    mentorA: RitualMentorInput;
    mentorB: RitualMentorInput;
    /** 正式拜入哪位傳承師門下（'A' 或 'B'，不改姓氏） */
    chosenMentorSide: 'A' | 'B';
    policy: KaimengPolicy;
    compatSymbol: CompatSymbol;
    isRebornBody?: boolean;
}

export interface RitualFourBeatOutcome {
    childId: string;
    /** 姓氏回歸自家，不因拜師改姓 */
    childSurname: string;
    chosenMentorId: string;
    chosenShimenId: string | null;
    chosenShimenName: string | null;
    kaimengPolicy: KaimengPolicy;
    /** 學府第 13/25 回合開春爆發前，允許切換一次當次方針 */
    burstPolicyState: {
        currentPolicy: KaimengPolicy;
        switchedInAcademy: boolean;
    };
    /** 本次方針的效果（來自 ritual.kaimeng.policies） */
    policyEffects: KaimengPolicyEffects;
    beats: {
        beat1Compat: CompatSymbol;
        beat2JumpStarChanceMul: number;
        beat3RareAwakenMul: number;
        beat4SpiritStage: 1;
    };
}

export type RitualExecuteResult =
    | { ok: true; outcome: RitualFourBeatOutcome }
    | {
          ok: false;
          reason: 'ALREADY_DONE' | 'TOO_YOUNG' | 'SAME_MENTOR' | 'SAME_GENDER_PAIR';
      };

/** 執行開蒙禮儀式（一生一次、一男一女傳承師、拜師門不改姓、產出四拍結果）。 */
export function executeKaimengRitual(
    input: Readonly<RitualInput>,
    config: KaimengRitualConfig = KAIMENG_RITUAL_CONFIG,
): RitualExecuteResult {
    if (input.ritualDone) {
        return { ok: false, reason: 'ALREADY_DONE' };
    }
    if (!input.isRebornBody && input.childAge < 5) {
        return { ok: false, reason: 'TOO_YOUNG' };
    }
    if (input.mentorA.id === input.mentorB.id) {
        return { ok: false, reason: 'SAME_MENTOR' };
    }
    if (input.mentorA.gender === input.mentorB.gender) {
        return { ok: false, reason: 'SAME_GENDER_PAIR' };
    }

    const chosen = input.chosenMentorSide === 'A' ? input.mentorA : input.mentorB;
    const effects = config.policies[input.policy];

    return {
        ok: true,
        outcome: {
            childId: input.childId,
            childSurname: input.childSurname,
            chosenMentorId: chosen.id,
            // 再育體不入師門（保留本姓），一般子嗣記錄師門歸屬
            chosenShimenId: input.isRebornBody ? null : chosen.shimenId,
            chosenShimenName: input.isRebornBody ? null : chosen.shimenName,
            kaimengPolicy: input.policy,
            policyEffects: effects,
            burstPolicyState: {
                currentPolicy: input.policy,
                switchedInAcademy: false,
            },
            beats: {
                beat1Compat: input.compatSymbol,
                beat2JumpStarChanceMul: effects.jumpStarChanceMul,
                beat3RareAwakenMul: effects.rareAwakenMul,
                beat4SpiritStage: 1,
            },
        },
    };
}

/** 開蒙禮守門：友誼門檻（熟識 = Lv2，§6.1）。 */
export const KAIMENG_MIN_FRIEND_LV = KAIMENG_RITUAL_CONFIG.minFriendLv;
/** 開蒙禮守門：每年開蒙禮次數上限（§6.2 防呆條款所引之年上限）。 */
export const KAIMENG_YEARLY_LIMIT = KAIMENG_RITUAL_CONFIG.yearlyLimit;

export type MentorGender = 'male' | 'female';

/** 免友誼門檻的傳承師身分（§6.1：家主、親生子的生父母、雲遊名師）。 */
export type MentorExemptKind = 'HOUSE_HEAD' | 'BIRTH_PARENT' | 'WANDERING_MASTER';

export interface KaimengMentorCandidate {
    id: string;
    gender: MentorGender;
    /** 與家主的友誼等級，由呼叫端注入（模組內不讀存檔） */
    friendLv: number;
    /** 有值即免友誼門檻 */
    exemptKind?: MentorExemptKind;
}

export type KaimengGateReason = 'YEARLY_LIMIT_REACHED' | 'SAME_MENTOR' | 'SAME_GENDER_PAIR' | 'FRIENDSHIP_TOO_LOW';

export type KaimengGateResult = { ok: true } | { ok: false; reason: KaimengGateReason };

/** 友誼門檻：免檢身分直接通過；其餘需 friendLv ≥ minFriendLv（NaN 視為不足）。 */
export function checkMentorFriendship(
    candidate: Readonly<KaimengMentorCandidate>,
    minFriendLv: number = KAIMENG_MIN_FRIEND_LV,
): { ok: true } | { ok: false; reason: 'FRIENDSHIP_TOO_LOW' } {
    if (candidate.exemptKind !== undefined) {
        return { ok: true };
    }
    if (!(candidate.friendLv >= minFriendLv)) {
        return { ok: false, reason: 'FRIENDSHIP_TOO_LOW' };
    }
    return { ok: true };
}

/** 一男一女判定：兩格不得為同一人，且性別必須不同。 */
export function checkMentorGenderPair(
    mentorA: Readonly<Pick<KaimengMentorCandidate, 'id' | 'gender'>>,
    mentorB: Readonly<Pick<KaimengMentorCandidate, 'id' | 'gender'>>,
): { ok: true } | { ok: false; reason: 'SAME_MENTOR' | 'SAME_GENDER_PAIR' } {
    if (mentorA.id === mentorB.id) {
        return { ok: false, reason: 'SAME_MENTOR' };
    }
    if (mentorA.gender === mentorB.gender) {
        return { ok: false, reason: 'SAME_GENDER_PAIR' };
    }
    return { ok: true };
}

/** 預設傳承師豁免（家主、親生父母）：不計每位傳承師年上限與師父稱號，也不計家族每年場次。 */
export function isDefaultParentExempt(kind: MentorExemptKind | undefined): boolean {
    return kind === 'HOUSE_HEAD' || kind === 'BIRTH_PARENT';
}

/**
 * 本場是否計入家族每年開蒙場次（PM 裁定 2026-12-04，待確認）。
 * 任一格為預設傳承師豁免（家主、親生父母代教）即不計入；雲遊名師不豁免。
 * 預覽與送出都經 checkKaimengGate 讀此判定，兩者結果必須一致。
 */
export function countsTowardFamilyYearly(
    mentorA: Readonly<Pick<KaimengMentorCandidate, 'exemptKind'>>,
    mentorB: Readonly<Pick<KaimengMentorCandidate, 'exemptKind'>>,
): boolean {
    return !(isDefaultParentExempt(mentorA.exemptKind) || isDefaultParentExempt(mentorB.exemptKind));
}

/** 每年開蒙禮次數上限判定：已用次數達上限即拒絕。 */
export function checkKaimengYearlyLimit(
    usedThisYear: number,
    limit: number = KAIMENG_YEARLY_LIMIT,
): { ok: true } | { ok: false; reason: 'YEARLY_LIMIT_REACHED' } {
    if (usedThisYear >= limit) {
        return { ok: false, reason: 'YEARLY_LIMIT_REACHED' };
    }
    return { ok: true };
}

export interface RosterMentorEntry {
    id: string;
    gender: MentorGender;
    /** 呼叫端判定：在世、在名冊、非被擒、非出征、非占用 */
    available: boolean;
}

export interface RosterGenderStatus {
    hasMale: boolean;
    hasFemale: boolean;
    /** 名冊缺的性別（缺人時該格延後，不得同性別補位） */
    missingGenders: MentorGender[];
}

/** 名冊缺人狀態：統計可用男女武將，回報缺的性別。 */
export function evaluateRosterGenderStatus(roster: readonly RosterMentorEntry[]): RosterGenderStatus {
    const hasMale = roster.some((e) => e.available && e.gender === 'male');
    const hasFemale = roster.some((e) => e.available && e.gender === 'female');
    const missingGenders: MentorGender[] = [];
    if (!hasMale) {
        missingGenders.push('male');
    }
    if (!hasFemale) {
        missingGenders.push('female');
    }
    return { hasMale, hasFemale, missingGenders };
}

export interface KaimengGateInput {
    usedThisYear: number;
    mentorA: KaimengMentorCandidate;
    mentorB: KaimengMentorCandidate;
    /** 友誼門檻，預設 KAIMENG_MIN_FRIEND_LV */
    minFriendLv?: number;
}

/** 開蒙禮守門總判定：家族年上限（豁免場次不套用）→ 一男一女 → 兩位傳承師友誼門檻。失敗回傳原因碼，不拋例外。 */
export function checkKaimengGate(input: Readonly<KaimengGateInput>): KaimengGateResult {
    if (countsTowardFamilyYearly(input.mentorA, input.mentorB)) {
        const yearly = checkKaimengYearlyLimit(input.usedThisYear);
        if (!yearly.ok) {
            return yearly;
        }
    }
    const pair = checkMentorGenderPair(input.mentorA, input.mentorB);
    if (!pair.ok) {
        return pair;
    }
    const minLv = input.minFriendLv ?? KAIMENG_MIN_FRIEND_LV;
    const friendA = checkMentorFriendship(input.mentorA, minLv);
    if (!friendA.ok) {
        return friendA;
    }
    const friendB = checkMentorFriendship(input.mentorB, minLv);
    if (!friendB.ok) {
        return friendB;
    }
    return { ok: true };
}

/** 學府第 13/25 回合開春爆發前切換修業方針（整段學府最多切換一次）。 */
export function switchAcademyBurstPolicy(
    state: Readonly<{ currentPolicy: KaimengPolicy; switchedInAcademy: boolean }>,
    nextPolicy: KaimengPolicy,
): { ok: true; state: { currentPolicy: KaimengPolicy; switchedInAcademy: boolean } } | { ok: false; reason: 'ALREADY_SWITCHED' | 'SAME_POLICY' } {
    if (state.switchedInAcademy) {
        return { ok: false, reason: 'ALREADY_SWITCHED' };
    }
    if (state.currentPolicy === nextPolicy) {
        return { ok: false, reason: 'SAME_POLICY' };
    }
    return {
        ok: true,
        state: {
            currentPolicy: nextPolicy,
            switchedInAcademy: true,
        },
    };
}

// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 資格、§6.3 開蒙問道、§6.5 一男一女與缺人保底、§11 稱號計次（PROG-2-10647 卡 A；PROG-2-10661 卡 B 補統一資格與束脩）
/**
 * KaimengRiteService — 開蒙禮可被呼叫的服務層（不做畫面、不自動執行）。
 *
 * 提供：
 * - previewKaimeng：畫面預覽。資格判定與 performKaimeng 走同一函式 evaluateKaimengEligibility，預覽可開始 ⇔ 送出不會被拒。
 * - performKaimeng：執行開蒙、扣束脩（銀兩帳本 spendSilver）、寫入 lineage 分區（經注入的 ISaveSlicePort）。
 * - queryKaimengRecord：查某孩子是否已開蒙（一生一次）。
 *
 * 約束：
 * - 不決定預設傳承師或方針；呼叫端（畫面）必須明確傳入。
 * - 舊的自動 enrollment 由 NurtureService.performDueRites 停用；開蒙完成後由呼叫端呼叫 NurtureService.recordKaimengDone 寫入 ritesDone。
 * - 豁免傳承（家主、生父母擔任預設傳承師）不計入每位傳承師年上限與師父稱號次數（使用者裁決 2026-12-03）。
 * - 家族每年開蒙場次上限 3（config.yearlyLimit，PM 裁定）：預覽與送出經同一守門判定；家主、親生父母代教的場次不計入（待確認，見 RitualCeremonyModel.countsTowardFamilyYearly）。
 * - 名冊缺任一性別：回傳 ROSTER_GENDER_MISSING，該格延後，不得同性別補位（§6.5 第 3 項）。
 */
import {
    KAIMENG_RITUAL_CONFIG,
    checkKaimengGate,
    countsTowardFamilyYearly,
    evaluateRosterGenderStatus,
    isDefaultParentExempt,
    executeKaimengRitual,
    type CompatSymbol,
    type KaimengGateReason,
    type KaimengMentorCandidate,
    type KaimengPolicy,
    type KaimengPolicyEffects,
    type KaimengRitualConfig,
    type RitualFourBeatOutcome,
    type RosterMentorEntry,
} from '../systems/RitualCeremonyModel';
import { evaluateTeachQuota, resolveTeacherTitle, type TeacherTitleId } from '../systems/LineageTitles';
import { SHARED_BASE_SAVE_KEYS, normalizeLineageSlice, type LineageKaimengRecord, type LineageSaveSlice } from '../shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../shared-base/SharedBasePorts';
import type { SilverLedger } from '../api/localserver/SilverWalletPort';

/** 銀兩帳本（家族 family.spendSilver 路徑）：預覽只需讀餘額，執行需扣與退。 */
export type KaimengSilverLedger = Pick<SilverLedger, 'silverBalance' | 'spendSilver' | 'creditSilver'>;

/** 傳承師資料（呼叫端由名冊組裝；本服務不讀存檔以外的遊戲狀態） */
export interface KaimengMentorProfile extends KaimengMentorCandidate {
    name: string;
    shimenId: string;
    shimenName: string;
}

export interface KaimengPairInput {
    childId: string;
    year: number;
    mentorA: KaimengMentorProfile;
    mentorB: KaimengMentorProfile;
    /** 名冊可用狀態（缺人判定用） */
    roster: readonly RosterMentorEntry[];
    /** 是否為再育體（不入師門、免年齡下限） */
    isRebornBody?: boolean;
    childAge: number;
}

export type KaimengBlockReason =
    | 'ALREADY_DONE'
    | 'ROSTER_GENDER_MISSING'
    | 'MENTOR_YEARLY_LIMIT'
    | KaimengGateReason
    | 'SILVER_LOW';

/** 統一資格判定結果（預覽與執行共用）。 */
export type KaimengEligibility =
    | { ok: true }
    | { ok: false; reason: Exclude<KaimengBlockReason, 'SILVER_LOW'>; missingGenders?: ('male' | 'female')[] };

export interface KaimengPreview {
    /** 統一資格：與 performKaimeng 同一判定；ok=false 時畫面不可開始 */
    eligibility: KaimengEligibility;
    /** 守門子集（家族年上限、一男一女、友誼門檻），保留給既有呼叫端 */
    gate: { ok: true } | { ok: false; reason: KaimengGateReason };
    /** 名冊缺的性別；非空時該格延後，不得同性別補位 */
    missingGenders: ('male' | 'female')[];
    /** 每位傳承師是否免束脩（家主、生父母、雲遊名師） */
    feeFree: Record<'A' | 'B', boolean>;
    /** 束脩合計（銀兩）；「束脩禮盒」抵扣由呼叫端處理 */
    feeSilverDue: number;
    /** 銀兩是否足夠支付束脩 */
    silverEnough: boolean;
    /** 可開始 ⇔ 資格通過且銀兩足夠（與 performKaimeng 的拒絕條件一致） */
    canStart: boolean;
    /** 需占用人員的傳承師（免占用：家主、生父母、雲遊名師） */
    mentorsToOccupy: string[];
    /** 占用季數 */
    occupySeasons: number;
    /** 問道三選一的方針效果（畫面用） */
    policyOptions: Readonly<Record<KaimengPolicy, KaimengPolicyEffects>>;
}

export type KaimengPerformInput = KaimengPairInput & {
    /** 孩子姓氏（儀式後不因拜師改姓）與名字 */
    childSurname: string;
    childGivenName: string;
    chosenSide: 'A' | 'B';
    policy: KaimengPolicy;
    compatSymbol: CompatSymbol;
};

export type KaimengPerformResult =
    | {
          ok: true;
          record: LineageKaimengRecord;
          outcome: RitualFourBeatOutcome;
          feeSilverDue: number;
          mentorsToOccupy: string[];
          /** 寫入後各傳承師的累計次數與稱號（只計非豁免次數） */
          titles: Record<string, { lifetimeTaught: number; title: TeacherTitleId }>;
      }
    | {
          ok: false;
          reason: KaimengBlockReason | 'TOO_YOUNG' | 'SAME_MENTOR' | 'SAME_GENDER_PAIR' | 'SAVE_FAILED';
          missingGenders?: ('male' | 'female')[];
      };

function toCandidate(p: KaimengMentorProfile): KaimengMentorCandidate {
    return { id: p.id, gender: p.gender, friendLv: p.friendLv, exemptKind: p.exemptKind };
}

function toRitualMentor(p: KaimengMentorProfile) {
    return {
        id: p.id,
        name: p.name,
        gender: p.gender,
        isFemale: p.gender === 'female',
        shimenId: p.shimenId,
        shimenName: p.shimenName,
    };
}

function feeFreeOf(p: KaimengMentorProfile): boolean {
    return p.exemptKind !== undefined;
}

/**
 * 統一資格判定（預覽與執行共用）。順序：已開蒙 → 名冊缺人 → 每位傳承師年上限 → 守門（家族年上限、一男一女、友誼）。
 * 不含銀兩；銀兩由各自路徑檢查，避免預覽與執行判定分岔。
 */
export function evaluateKaimengEligibility(
    input: Readonly<KaimengPairInput>,
    slice: LineageSaveSlice,
    config: KaimengRitualConfig = KAIMENG_RITUAL_CONFIG,
): KaimengEligibility {
    if (slice.kaimeng[input.childId]) {
        return { ok: false, reason: 'ALREADY_DONE' };
    }
    const status = evaluateRosterGenderStatus(input.roster);
    if (status.missingGenders.length > 0) {
        return { ok: false, reason: 'ROSTER_GENDER_MISSING', missingGenders: status.missingGenders };
    }
    const quotaA = evaluateTeachQuota({
        teachesThisYear: slice.teachByYear[mentorYearKey(input.mentorA.id, input.year)] ?? 0,
        isDefaultParentTeacher: isDefaultParentExempt(input.mentorA.exemptKind),
    });
    const quotaB = evaluateTeachQuota({
        teachesThisYear: slice.teachByYear[mentorYearKey(input.mentorB.id, input.year)] ?? 0,
        isDefaultParentTeacher: isDefaultParentExempt(input.mentorB.exemptKind),
    });
    if (!quotaA.allowed || !quotaB.allowed) {
        return { ok: false, reason: 'MENTOR_YEARLY_LIMIT' };
    }
    const gate = checkKaimengGate({
        usedThisYear: slice.kaimengByYear[String(input.year)] ?? 0,
        mentorA: toCandidate(input.mentorA),
        mentorB: toCandidate(input.mentorB),
        minFriendLv: config.minFriendLv,
    });
    if (!gate.ok) {
        return { ok: false, reason: gate.reason };
    }
    return { ok: true };
}

/** 預覽：不寫存檔、不扣銀兩；回傳統一資格、束脩、銀兩是否足夠、占用與方針選項。 */
export function previewKaimeng(
    input: Readonly<KaimengPairInput>,
    saveSlice: ISaveSlicePort,
    ledger: Pick<KaimengSilverLedger, 'silverBalance'>,
    config: KaimengRitualConfig = KAIMENG_RITUAL_CONFIG,
): KaimengPreview {
    const slice = readLineage(saveSlice);
    const eligibility = evaluateKaimengEligibility(input, slice, config);
    const gate = checkKaimengGate({
        usedThisYear: slice.kaimengByYear[String(input.year)] ?? 0,
        mentorA: toCandidate(input.mentorA),
        mentorB: toCandidate(input.mentorB),
        minFriendLv: config.minFriendLv,
    });
    const status = evaluateRosterGenderStatus(input.roster);
    const costs = feeAndOccupy(input, config);
    const silverEnough = ledger.silverBalance() >= costs.feeSilverDue;
    return {
        eligibility,
        gate: gate.ok ? { ok: true } : { ok: false, reason: gate.reason },
        missingGenders: status.missingGenders,
        feeFree: costs.feeFree,
        feeSilverDue: costs.feeSilverDue,
        silverEnough,
        canStart: eligibility.ok && silverEnough,
        mentorsToOccupy: costs.mentorsToOccupy,
        occupySeasons: config.teachSeasons,
        policyOptions: config.policies,
    };
}

function feeAndOccupy(input: Readonly<KaimengPairInput>, config: KaimengRitualConfig) {
    const feeFree = { A: feeFreeOf(input.mentorA), B: feeFreeOf(input.mentorB) };
    const feeCount = (feeFree.A ? 0 : 1) + (feeFree.B ? 0 : 1);
    const mentorsToOccupy = [input.mentorA, input.mentorB].filter((p) => !feeFreeOf(p)).map((p) => p.id);
    return { feeFree, feeSilverDue: feeCount * config.feeSilver, mentorsToOccupy };
}

/**
 * 執行開蒙：統一資格 → 四拍 → 扣束脩（銀兩不足即擋下、不扣）→ 寫入 lineage 分區。
 * 寫存檔失敗時退還已扣的束脩。
 */
export function performKaimeng(
    input: Readonly<KaimengPerformInput>,
    saveSlice: ISaveSlicePort,
    ledger: KaimengSilverLedger,
    config: KaimengRitualConfig = KAIMENG_RITUAL_CONFIG,
): KaimengPerformResult {
    const slice = readLineage(saveSlice);
    const eligibility = evaluateKaimengEligibility(input, slice, config);
    if (!eligibility.ok) {
        return eligibility.missingGenders
            ? { ok: false, reason: eligibility.reason, missingGenders: eligibility.missingGenders }
            : { ok: false, reason: eligibility.reason };
    }

    const exec = executeKaimengRitual(
        {
            childId: input.childId,
            childSurname: input.childSurname,
            childGivenName: input.childGivenName,
            childAge: input.childAge,
            ritualDone: false,
            mentorA: toRitualMentor(input.mentorA),
            mentorB: toRitualMentor(input.mentorB),
            chosenMentorSide: input.chosenSide,
            policy: input.policy,
            compatSymbol: input.compatSymbol,
            isRebornBody: input.isRebornBody,
        },
        config,
    );
    if (!exec.ok) {
        return { ok: false, reason: exec.reason };
    }

    const costs = feeAndOccupy(input, config);
    const fee = costs.feeSilverDue;
    if (fee > 0 && !ledger.spendSilver(fee)) {
        return { ok: false, reason: 'SILVER_LOW' };
    }

    const chosen = input.chosenSide === 'A' ? input.mentorA : input.mentorB;
    const record: LineageKaimengRecord = {
        childId: input.childId,
        year: input.year,
        mentorAId: input.mentorA.id,
        mentorBId: input.mentorB.id,
        chosenMentorId: chosen.id,
        chosenSide: input.chosenSide,
        policy: input.policy,
        chosenShimenId: input.isRebornBody ? null : chosen.shimenId,
    };

    const quotaA = evaluateTeachQuota({
        teachesThisYear: slice.teachByYear[mentorYearKey(input.mentorA.id, input.year)] ?? 0,
        isDefaultParentTeacher: isDefaultParentExempt(input.mentorA.exemptKind),
    });
    const quotaB = evaluateTeachQuota({
        teachesThisYear: slice.teachByYear[mentorYearKey(input.mentorB.id, input.year)] ?? 0,
        isDefaultParentTeacher: isDefaultParentExempt(input.mentorB.exemptKind),
    });
    const next: LineageSaveSlice = {
        kaimeng: { ...slice.kaimeng, [input.childId]: record },
        kaimengByYear: countsTowardFamilyYearly(input.mentorA, input.mentorB)
            ? { ...slice.kaimengByYear, [String(input.year)]: (slice.kaimengByYear[String(input.year)] ?? 0) + 1 }
            : { ...slice.kaimengByYear },
        teachLifetime: { ...slice.teachLifetime },
        teachByYear: { ...slice.teachByYear },
    };
    const titles: Record<string, { lifetimeTaught: number; title: TeacherTitleId }> = {};
    const bump = (p: KaimengMentorProfile, counts: boolean) => {
        if (counts) {
            const yk = mentorYearKey(p.id, input.year);
            next.teachByYear[yk] = (next.teachByYear[yk] ?? 0) + 1;
            next.teachLifetime[p.id] = (next.teachLifetime[p.id] ?? 0) + 1;
        }
        const lifetime = next.teachLifetime[p.id] ?? 0;
        titles[p.id] = { lifetimeTaught: lifetime, title: resolveTeacherTitle(lifetime) };
    };
    bump(input.mentorA, quotaA.countsTowardLimit);
    bump(input.mentorB, quotaB.countsTowardLimit);

    const written = saveSlice.write(SHARED_BASE_SAVE_KEYS.lineage, next);
    if (written.code !== 'ok') {
        if (fee > 0) ledger.creditSilver(fee);
        return { ok: false, reason: 'SAVE_FAILED' };
    }
    return {
        ok: true,
        record,
        outcome: exec.outcome,
        feeSilverDue: fee,
        mentorsToOccupy: costs.mentorsToOccupy,
        titles,
    };
}

/** 查詢某孩子的開蒙紀錄（無則 undefined）。 */
export function queryKaimengRecord(saveSlice: ISaveSlicePort, childId: string): LineageKaimengRecord | undefined {
    return readLineage(saveSlice).kaimeng[childId];
}

function mentorYearKey(mentorId: string, year: number): string {
    return mentorId + '|' + String(year);
}

function readLineage(saveSlice: ISaveSlicePort): LineageSaveSlice {
    return normalizeLineageSlice(saveSlice.read(SHARED_BASE_SAVE_KEYS.lineage));
}

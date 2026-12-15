// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 資格、§6.3 開蒙問道、§6.5 一男一女與缺人保底、§11 稱號計次（PROG-2-10647，卡 A）
/**
 * KaimengRiteService — 開蒙禮可被呼叫的服務層（不做畫面、不自動執行）。
 *
 * 提供：
 * - previewKaimeng：卡 B 畫面用的預覽（守門結果、缺人延後、束脩、占用、問道方針效果）。
 * - performKaimeng：執行開蒙並寫入 lineage 分區（經注入的 ISaveSlicePort，單機版走本機 adapter）。
 * - queryKaimengRecord：查某孩子是否已開蒙（一生一次）。
 *
 * 約束：
 * - 不決定預設傳承師或方針；呼叫端（卡 B 畫面）必須明確傳入。
 * - 不改舊的自動 enrollment 行為（EnrollmentRites／NurtureService 不動）。
 * - 豁免傳承（家主、生父母擔任預設傳承師）不計入每年上限與師父稱號次數（使用者裁決 2026-12-03）。
 * - 名冊缺任一性別：回傳 ROSTER_GENDER_MISSING，該格延後，不得同性別補位（§6.5 第 3 項）。
 */
import {
    KAIMENG_RITUAL_CONFIG,
    checkKaimengGate,
    evaluateRosterGenderStatus,
    executeKaimengRitual,
    type CompatSymbol,
    type KaimengGateReason,
    type KaimengMentorCandidate,
    type KaimengPolicy,
    type KaimengPolicyEffects,
    type KaimengRitualConfig,
    type MentorExemptKind,
    type RitualFourBeatOutcome,
    type RosterMentorEntry,
} from '../systems/RitualCeremonyModel';
import { evaluateTeachQuota, resolveTeacherTitle, type TeacherTitleId } from '../systems/LineageTitles';
import { isObserverId } from './KaimengObserverClock';
import { SHARED_BASE_SAVE_KEYS, normalizeLineageSlice, type LineageKaimengRecord, type LineageSaveSlice } from '../shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../shared-base/SharedBasePorts';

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

export interface KaimengPreview {
    /** 守門結果（年上限、一男一女、友誼門檻；不含豁免次數） */
    gate: { ok: true } | { ok: false; reason: KaimengGateReason };
    /** 名冊缺的性別；非空時該格延後，不得同性別補位 */
    missingGenders: ('male' | 'female')[];
    /** 每位傳承師是否免束脩（家主、生父母、雲遊名師） */
    feeFree: Record<'A' | 'B', boolean>;
    /** 束脩合計（銀兩）；「束脩禮盒」抵扣由呼叫端處理 */
    feeSilverDue: number;
    /** 需占用人員的傳承師（免占用：家主、生父母、雲遊名師） */
    mentorsToOccupy: string[];
    /** 占用季數 */
    occupySeasons: number;
    /** 問道三選一的方針效果（卡 B 畫面用） */
    policyOptions: Readonly<Record<KaimengPolicy, KaimengPolicyEffects>>;
}

export type KaimengPerformInput = KaimengPairInput & {
    /** 孩子姓氏（儀式後不因拜師改姓）與名字 */
    childSurname: string;
    childGivenName: string;
    chosenSide: 'A' | 'B';
    policy: KaimengPolicy;
    compatSymbol: CompatSymbol;
    /** 學府先生觀禮補位的那一格（缺人延後滿一季後才有）；該格不給加成、不計次數、不占用 */
    observerSide?: 'A' | 'B';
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
          reason: 'ALREADY_DONE' | 'TOO_YOUNG' | 'SAME_MENTOR' | 'SAME_GENDER_PAIR' | 'ROSTER_GENDER_MISSING'
              | 'MENTOR_YEARLY_LIMIT' | 'OBSERVER_NOT_CHOOSABLE' | 'OBSERVER_NOT_NEEDED' | KaimengGateReason | 'SAVE_FAILED';
          missingGenders?: ('male' | 'female')[];
      };

function isDefaultParentExempt(kind: MentorExemptKind | undefined): boolean {
    return kind === 'HOUSE_HEAD' || kind === 'BIRTH_PARENT';
}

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

/** 預覽：不寫存檔，回傳守門與缺人、束脩、占用與方針選項。 */
export function previewKaimeng(
    input: Readonly<KaimengPairInput>,
    saveSlice: ISaveSlicePort,
    config: KaimengRitualConfig = KAIMENG_RITUAL_CONFIG,
): KaimengPreview {
    const slice = readLineage(saveSlice);
    const gate = checkKaimengGate({
        usedThisYear: slice.kaimengByYear[String(input.year)] ?? 0,
        mentorA: toCandidate(input.mentorA),
        mentorB: toCandidate(input.mentorB),
        minFriendLv: config.minFriendLv,
    });
    const status = evaluateRosterGenderStatus(input.roster);
    const costs = feeAndOccupy(input, config);
    return {
        gate: gate.ok ? { ok: true } : { ok: false, reason: gate.reason },
        missingGenders: status.missingGenders,
        feeFree: costs.feeFree,
        feeSilverDue: costs.feeSilverDue,
        mentorsToOccupy: costs.mentorsToOccupy,
        occupySeasons: config.teachSeasons,
        policyOptions: config.policies,
    };
}

function feeAndOccupy(input: Readonly<KaimengPairInput>, config: KaimengRitualConfig) {
    const feeFree = { A: feeFreeOf(input.mentorA), B: feeFreeOf(input.mentorB) };
    const feeCount = (feeFree.A ? 0 : 1) + (feeFree.B ? 0 : 1);
    const mentorsToOccupy = [input.mentorA, input.mentorB].filter((p) => !feeFreeOf(p) && !isObserverId(p.id)).map((p) => p.id);
    return { feeFree, feeSilverDue: feeCount * config.feeSilver, mentorsToOccupy };
}

/** 執行開蒙：守門 → 缺人延後 → 每位傳承師年上限 → 執行四拍 → 寫入 lineage 分區。 */
export function performKaimeng(
    input: Readonly<KaimengPerformInput>,
    saveSlice: ISaveSlicePort,
    config: KaimengRitualConfig = KAIMENG_RITUAL_CONFIG,
): KaimengPerformResult {
    const slice = readLineage(saveSlice);
    if (slice.kaimeng[input.childId]) {
        return { ok: false, reason: 'ALREADY_DONE' };
    }
    const status = evaluateRosterGenderStatus(input.roster);
    const observerSide = input.observerSide;
    if (observerSide) {
        // 學府先生觀禮：只能補缺的那一性別，且不能當「選擇的那位」（不給加成）
        const obs = observerSide === 'A' ? input.mentorA : input.mentorB;
        if (!isObserverId(obs.id)) return { ok: false, reason: 'OBSERVER_NOT_NEEDED' };
        if (!status.missingGenders.includes(obs.gender)) return { ok: false, reason: 'OBSERVER_NOT_NEEDED' };
        if (input.chosenSide === observerSide) return { ok: false, reason: 'OBSERVER_NOT_CHOOSABLE' };
        const realMissing = status.missingGenders.filter((g) => g !== obs.gender);
        if (realMissing.length > 0) {
            return { ok: false, reason: 'ROSTER_GENDER_MISSING', missingGenders: realMissing };
        }
    } else if (status.missingGenders.length > 0) {
        return { ok: false, reason: 'ROSTER_GENDER_MISSING', missingGenders: status.missingGenders };
    }

    // 學府先生不計次數、不進稱號、不占用；其餘照常
    const quotaA = observerSide === 'A'
        ? { allowed: true, countsTowardLimit: false }
        : evaluateTeachQuota({
            teachesThisYear: slice.teachByYear[mentorYearKey(input.mentorA.id, input.year)] ?? 0,
            isDefaultParentTeacher: isDefaultParentExempt(input.mentorA.exemptKind),
        });
    const quotaB = observerSide === 'B'
        ? { allowed: true, countsTowardLimit: false }
        : evaluateTeachQuota({
            teachesThisYear: slice.teachByYear[mentorYearKey(input.mentorB.id, input.year)] ?? 0,
            isDefaultParentTeacher: isDefaultParentExempt(input.mentorB.exemptKind),
        });
    if (!quotaA.allowed || !quotaB.allowed) {
        return { ok: false, reason: 'MENTOR_YEARLY_LIMIT' };
    }

    // 守門：年上限 → 一男一女 → 友誼門檻（與 checkKaimengGate 同順序）
    const gate = checkKaimengGate({
        usedThisYear: slice.kaimengByYear[String(input.year)] ?? 0,
        mentorA: toCandidate(input.mentorA),
        mentorB: toCandidate(input.mentorB),
        minFriendLv: config.minFriendLv,
    });
    if (!gate.ok) {
        return { ok: false, reason: gate.reason };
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

    const next: LineageSaveSlice = {
        kaimeng: { ...slice.kaimeng, [input.childId]: record },
        familyArt: { ...slice.familyArt },
        kaimengByYear: { ...slice.kaimengByYear, [String(input.year)]: (slice.kaimengByYear[String(input.year)] ?? 0) + 1 },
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
    if (observerSide !== 'A') bump(input.mentorA, quotaA.countsTowardLimit);
    if (observerSide !== 'B') bump(input.mentorB, quotaB.countsTowardLimit);

    const written = saveSlice.write(SHARED_BASE_SAVE_KEYS.lineage, next);
    if (written.code !== 'ok') {
        return { ok: false, reason: 'SAVE_FAILED' };
    }
    const costs = feeAndOccupy(input, config);
    return {
        ok: true,
        record,
        outcome: exec.outcome,
        feeSilverDue: costs.feeSilverDue,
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

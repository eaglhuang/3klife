// @spec-source → 伺服器B級存檔與重演規格書 (doc_spec_1654) §6.3 培育要先命令化、§13 第 4 項；PROG-2-12701
/**
 * AcademyGraduationRule — 學府結業結算的純規則（不依賴 cc、不碰名冊存放與存檔）。
 *
 * 原在 GameSession.graduateFromAcademy 裡的兩段計算抽出來，本機權威端 academy.graduate 與
 * 日後伺服器重演器共用同一份：
 *   1. prepareAcademyGraduation：父母因子傳承來源 → 結算入口（新快照）或直接結業（舊快照），算出評級、新戰法、新特質；
 *   2. stampAcademyGraduate：戰法授予（skill.grant）之後，把評級、結業季、因子、稱號、師恩蓋到武將身上；
 *   3. academyGraduationWireResultOf／academyLastGraduateOf：回給畫面的結果與屆次傳承摘要。
 * 授予戰法、領連線券、寫名冊、清紀錄、落盤仍由宿主做（各自是命令或存放）。
 */
import type { GeneralConfig } from '../../models/GeneralUnit';
import type { AcademyStateSnapshot } from './AcademyTypes';
import { applyAcademyGraduation } from './AcademyGraduation';
import { settleAcademyGraduation } from './AcademyGraduationSettle';
import { readLastGraduate, type AcademyLastGraduate } from './AcademyCohortCarryover';
import { buildGraduationSettleInput, usesGraduationSettle, type AcademyGraduationWireResult } from './AcademyGraduationWire';

export type AcademyGraduationApplied = ReturnType<typeof applyAcademyGraduation>;
export type AcademyGraduationSettled = ReturnType<typeof settleAcademyGraduation>;

export interface AcademyGraduationPlan {
    applied: AcademyGraduationApplied;
    settled: AcademyGraduationSettled | null;
}

/** 結業計算：roster 用來找父母（fatherId、motherId）的結業因子與世代表；不改傳入物件 */
export function prepareAcademyGraduation(
    general: Readonly<GeneralConfig>,
    roster: readonly Readonly<GeneralConfig>[],
    snapshot: Readonly<AcademyStateSnapshot>,
): AcademyGraduationPlan {
    // 帶年度累計的新快照走結算入口（祈禱→評級→師恩→因子，重入安全）；舊存檔維持直接結業（PROG-2-11505）
    // 父母因子傳承：來源取父母武將的結業因子與世代表；承姓出身欄位一併帶進，結算後存回子嗣
    const sources = [(general as { fatherId?: string }).fatherId, (general as { motherId?: string }).motherId].flatMap((pid) => {
        const parent = pid ? roster.find((g) => g.id === pid) : undefined;
        return parent ? [{ sourceId: parent.id, factors: parent.academyGraduationFactors, generations: parent.academyFactorGenerations }] : [];
    });
    const settleInput = usesGraduationSettle(snapshot) ? buildGraduationSettleInput(snapshot) : null;
    if (settleInput && sources.length > 0) {
        settleInput.inheritance = {
            rootSeedHex: general.id, sources,
            surnameFromId: general.surnameFromId, surnameOriginId: general.surnameOriginId, primaryOriginId: general.primaryOriginId,
        };
    }
    const settled = settleInput ? settleAcademyGraduation(general, snapshot, settleInput) : null;
    const applied = settled ? settled.factors.graduation : applyAcademyGraduation(general, snapshot, { tacticsGrantedBySkillApi: true, greenCandidates: snapshot.academyHintCandidates });
    return { applied, settled };
}

/** 戰法授予之後蓋章：granted＝授予後名冊上的同一位武將（帶新的 learnedTactics／skillMeta） */
export function stampAcademyGraduate(plan: Readonly<AcademyGraduationPlan>, granted: Readonly<GeneralConfig>, graduatedSeason: number): GeneralConfig {
    const { applied, settled } = plan;
    return {
        ...applied.general,
        learnedTactics: granted.learnedTactics,
        skillMeta: granted.skillMeta,
        // 結業時清掉「持續到結業」的調整值（期中方針 policy:*）
        skillModifiers: (granted.skillModifiers ?? []).filter((m) => m.until !== 'graduation'),
        graduationRating: applied.grade,
        graduatedSeason,
        // 師恩存武將身上（道場傳承資料），結業清學府紀錄後仍在
        // 傳承到的因子（結算已併進 settled.general）；以 applied.general 為底，不補子嗣身上就沒有
        ...(settled?.general.academyGraduationFactors ? { academyGraduationFactors: settled.general.academyGraduationFactors } : {}),
        ...(settled?.snapshot.factorGenerations ? { academyFactorGenerations: settled.snapshot.factorGenerations } : {}),
        // 結業稱號（結算依學府與評級查表）：以 applied.general 為底，不補會整條丟掉，傳承頁讀不到
        ...(settled?.graduationTitleId ? { academyGraduationTitleId: settled.graduationTitleId } : {}),
        ...(settled?.teacherGratitude ? { academyTeacherGratitude: settled.teacherGratitude } : {}),
    } as GeneralConfig;
}

/** 回給畫面的結果：結算後的快照與步驟交呼叫端逐步演出 */
export function academyGraduationWireResultOf(plan: Readonly<AcademyGraduationPlan>, stamped: GeneralConfig): AcademyGraduationWireResult {
    const { applied, settled } = plan;
    return settled ? { ...applied, general: stamped, snapshot: settled.snapshot, steps: settled.steps } : { ...applied, general: stamped };
}

/** 屆次傳承：留下這一屆的評級、師恩等級與最高羈絆教官（旗標預設關） */
export function academyLastGraduateOf(generalId: string, plan: Readonly<AcademyGraduationPlan>): AcademyLastGraduate | null {
    const { applied, settled } = plan;
    return readLastGraduate({
        titleId: `academy-graduate:${generalId}`,
        grade: applied.grade,
        mentorGratitudeLevel: settled?.snapshot.mentorGratitude?.level ?? 0,
        topMentorId: settled?.teacherGratitude?.mentorId ?? null,
    });
}

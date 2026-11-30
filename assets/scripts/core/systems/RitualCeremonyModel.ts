// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6 開蒙禮、§6.3 開蒙問道、§6A.5 方針沿用與切換（PROG-2-10406）
/**
 * RitualCeremonyModel — 開蒙禮儀式、問道方針與四拍開獎純邏輯（純邏輯，不依賴 cc）
 */

export type KaimengPolicy = 'steady' | 'risk' | 'odd';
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
export function executeKaimengRitual(input: Readonly<RitualInput>): RitualExecuteResult {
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
    const jumpMul = input.policy === 'risk' ? 2 : 1;
    const rareMul = input.policy === 'risk' ? 2 : 1;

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
            burstPolicyState: {
                currentPolicy: input.policy,
                switchedInAcademy: false,
            },
            beats: {
                beat1Compat: input.compatSymbol,
                beat2JumpStarChanceMul: jumpMul,
                beat3RareAwakenMul: rareMul,
                beat4SpiritStage: 1,
            },
        },
    };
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

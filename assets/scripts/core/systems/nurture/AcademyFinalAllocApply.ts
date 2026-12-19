/**
 * AcademyFinalAllocApply.ts — 期末加點套到武將（PROG-2-12508）
 *
 * 結業寫回後，把期末加點與奧義套到武將身上；只用既有欄位，不改存檔格式：
 * - 五維：平面欄位 str/lea/int/pol/cha ＋ 詳情來源（syncGrownStatsToDetailSources）
 * - 期末點：從武將的學識點帳本扣（academyKnowledgeLedger，refId=academy-final-alloc）
 * - 奧義：固有技能升級不在這裡改技能持有，回傳 innateUpgradeSkillId 交給呼叫端走 skill.upgrade；
 *         專屬技能把對應 ultimateSlots 設為已解鎖（已解鎖就不重給）
 */
import type { GeneralConfig } from '../../models/GeneralUnit';
import { syncGrownStatsToDetailSources } from './AcademyGraduation';
import type { AcademyGrade } from './AcademyGraduation';
import { createKnowledgeLedger, spendKnowledge, type AcademyKnowledgeLedger } from './AcademyKnowledgeLedger';
import {
    FINAL_ALLOC_STAT_KEYS,
    applyFinalAlloc,
    createFinalAllocState,
    resolveAcademyOugi,
    usedPointsOf,
    type AcademyFinalAllocState,
    type AcademyOugiResult,
} from './AcademyFinalAllocation';
import type { AcademyStats } from './AcademyTypes';

export const FINAL_ALLOC_LEDGER_REF = 'academy-final-alloc';

/** 武將目前五維（平面欄位） */
export function generalStatsOf(general: Readonly<GeneralConfig>): AcademyStats {
    const rec = general as unknown as Record<string, unknown>;
    const out = {} as AcademyStats;
    for (const k of FINAL_ALLOC_STAT_KEYS) {
        const v = rec[k];
        out[k] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
    return out;
}

/** 固有技能與專屬奧義 id */
export function ougiSkillIdsOf(general: Readonly<GeneralConfig>): { innateSkillId: string | null; exclusiveSkillId: string | null } {
    const exclusive = (general.ultimateSlots ?? []).find((s) => s.isExclusive && !!s.ultimateId);
    return { innateSkillId: general.skillId || null, exclusiveSkillId: exclusive?.ultimateId ?? null };
}

/** 期末點＝武將學識點帳本餘額（舊技能點已在遷移時併入學識點） */
export function finalAllocStateFor(general: Readonly<GeneralConfig>): AcademyFinalAllocState {
    return createFinalAllocState({ skillPoints: 0, knowledgePoints: general.academyKnowledgeLedger?.balance ?? 0 });
}

export function resolveOugiFor(general: Readonly<GeneralConfig>, grade: AcademyGrade): AcademyOugiResult {
    return resolveAcademyOugi({ grade, ...ougiSkillIdsOf(general) });
}

export interface AcademyFinalAllocApplyResult {
    readonly general: GeneralConfig;
    readonly ougi: AcademyOugiResult;
    /** 專屬奧義這次有沒有真的寫上（重入為 false） */
    readonly ougiApplied: boolean;
    /** 要交給 skill.upgrade 升級的固有技能；沒有為 null */
    readonly innateUpgradeSkillId: string | null;
    readonly spent: number;
}

export function applyFinalAllocToGeneral(
    general: Readonly<GeneralConfig>,
    state: AcademyFinalAllocState,
    grade: AcademyGrade,
): AcademyFinalAllocApplyResult {
    const next = JSON.parse(JSON.stringify(general)) as GeneralConfig;
    const spent = usedPointsOf(state);
    let ledger: AcademyKnowledgeLedger = next.academyKnowledgeLedger ?? createKnowledgeLedger();
    let applied = state;
    if (spent > 0) {
        const res = spendKnowledge(ledger, 'tactic', spent, { refId: FINAL_ALLOC_LEDGER_REF });
        if (!res.ok) {
            // 帳本不夠（被別處花掉）就整筆不加
            applied = { totalPoints: 0, alloc: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 } };
        } else {
            ledger = res.ledger;
            next.academyKnowledgeLedger = ledger;
        }
    }
    const stats = applyFinalAlloc(generalStatsOf(next), applied);
    const rec = next as unknown as Record<string, number>;
    for (const k of FINAL_ALLOC_STAT_KEYS) rec[k] = stats[k];
    syncGrownStatsToDetailSources(next, stats);

    const ougi = resolveOugiFor(next, grade);
    let ougiApplied = false;
    let innateUpgradeSkillId: string | null = null;
    if (ougi.unlocked && ougi.skillId) {
        if (ougi.kind === 'innate_upgrade') {
            innateUpgradeSkillId = ougi.skillId;
        } else {
            next.ultimateSlots = (next.ultimateSlots ?? []).map((s) => {
                if (s.ultimateId !== ougi.skillId || !s.isExclusive || s.isUnlocked) return s;
                ougiApplied = true;
                return { ...s, isUnlocked: true };
            });
        }
    }
    return { general: next, ougi, ougiApplied, innateUpgradeSkillId, spent: usedPointsOf(applied) };
}

/**
 * 固有技能升不了（經驗門檻等）時的備案（PM 12/19 裁決）：改給專屬奧義。
 * 兩者都不行回 applied=false，呼叫端記警告並在結算窗顯示原因。
 */
export function applyOugiFallback(general: Readonly<GeneralConfig>): { general: GeneralConfig; applied: boolean; skillId: string | null } {
    const { exclusiveSkillId } = ougiSkillIdsOf(general);
    if (!exclusiveSkillId) return { general: general as GeneralConfig, applied: false, skillId: null };
    let applied = false;
    const next = JSON.parse(JSON.stringify(general)) as GeneralConfig;
    next.ultimateSlots = (next.ultimateSlots ?? []).map((s) => {
        if (s.ultimateId !== exclusiveSkillId || !s.isExclusive || s.isUnlocked) return s;
        applied = true;
        return { ...s, isUnlocked: true };
    });
    return { general: next, applied, skillId: exclusiveSkillId };
}

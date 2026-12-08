/**
 * AcademySeasonEndState — 期末加點的宿主狀態轉換（純函式，不依賴 cc）（gradbuy）
 *
 * 備援路徑：GameSession 的結業結果已帶 seasonEnd（見 AcademyGraduateLedger），控制器優先用它；
 * 這裡只在結果沒帶時使用。LobbyScene 解鎖後可連同注入一起移除。
 * LobbyScene 把結業當下的學府快照交給這裡：讀出 AcademyGraduationController 要的 SeasonEndHostState，
 * 購買成功後再把 SeasonEndCommit 寫回快照（學識點帳本、本季計數、已學會）。
 * 欄位名沿用學府快照（academyPoints、academyHintCounts、academyHintCandidates），舊檔缺欄位一律當 0／空。
 */
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { createLedger, readAcademyPoints } from '../../core/systems/nurture/AcademySkillPointLedger';
import type { SeasonEndCommit, SeasonEndHostState } from './AcademyGraduationController';

function nonNegativeInt(value: unknown): number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** 由學府快照讀出期末加點狀態；快照為 null（沒有可用的結業快照）回空狀態 */
export function seasonEndHostStateOf(snapshot: Readonly<AcademyStateSnapshot> | null): SeasonEndHostState {
    if (!snapshot) {
        return { ledger: createLedger(0), purchasesThisSeason: 0, spentThisSeason: 0, hintCounts: {}, poolIds: [], learnedIds: [] };
    }
    return {
        ledger: readAcademyPoints(snapshot.academyPoints),
        purchasesThisSeason: nonNegativeInt(snapshot.purchasesThisSeason),
        spentThisSeason: nonNegativeInt(snapshot.spentThisSeason),
        hintCounts: { ...(snapshot.academyHintCounts ?? {}) },
        poolIds: [...(snapshot.academyHintCandidates ?? [])],
        learnedIds: [...snapshot.learnedTactics],
    };
}

/** 購買成功後的快照：寫回帳本與本季計數，並把該戰法記為已學會（避免同一戰法重複付費） */
export function applySeasonEndCommit(snapshot: Readonly<AcademyStateSnapshot>, commit: SeasonEndCommit): AcademyStateSnapshot {
    const learnedTactics = snapshot.learnedTactics.includes(commit.tacticId)
        ? [...snapshot.learnedTactics]
        : [...snapshot.learnedTactics, commit.tacticId];
    return {
        ...snapshot,
        academyPoints: { ...commit.ledger },
        purchasesThisSeason: commit.purchasesThisSeason,
        spentThisSeason: commit.spentThisSeason,
        learnedTactics,
    };
}

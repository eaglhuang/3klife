// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列（期末加點）；PROG-2-11259
/**
 * AcademyGraduateLedger — 結業後留在武將身上的學識點帳本與期末加點交易（純邏輯，不依賴 cc）。
 *
 * 結業會清掉修業紀錄，所以餘額、本季購買次數與花費改存在名冊的 GeneralConfig.academyLedger，隨存檔落盤。
 * 舊存檔沒有這個欄位：讀成 0 點、空池，不補發點數。換季後本季計數歸零，點數保留。
 * 購買順序是「先授予戰法、確認拿到、才扣點」，任一步失敗都不扣。
 */
import type { GeneralConfig } from '../../models/GeneralUnit';
import { readAcademyPoints, type AcademySkillPointLedger } from './AcademySkillPointLedger';
import type { AcademyStateSnapshot } from './AcademyTypes';

export interface AcademyGraduateLedger {
    points: AcademySkillPointLedger;
    /** 下面兩個本季計數所屬的季（totalSeasonsElapsed） */
    season: number;
    purchasesThisSeason: number;
    spentThisSeason: number;
    hintCounts: Record<string, number>;
    /** 結業可購買的戰法 id（依來源順序） */
    poolIds: string[];
}

/** 期末加點區塊要讀的狀態 */
export interface SeasonEndHostState {
    readonly ledger: AcademySkillPointLedger;
    /** 本季已買次數（驅動累計計價） */
    readonly purchasesThisSeason: number;
    /** 本季已花費學識點（驅動單季上限） */
    readonly spentThisSeason: number;
    /** 提示次數 {戰法 id: 次數}；未提示不給折扣 */
    readonly hintCounts: Readonly<Record<string, number>>;
    /** 結業可取得的戰法 id（依來源順序） */
    readonly poolIds: readonly string[];
    /** 已學會的戰法 id */
    readonly learnedIds: readonly string[];
}

/** 一筆通過計價的購買 */
export interface SeasonEndCommit {
    readonly tacticId: string;
    readonly price: number;
    readonly ledger: AcademySkillPointLedger;
    readonly purchasesThisSeason: number;
    readonly spentThisSeason: number;
}

export interface SeasonEndDeps {
    state(): SeasonEndHostState;
    /** 寫回購買結果；回傳 false 代表沒有成交（不扣點） */
    commit(next: SeasonEndCommit): boolean | void | Promise<boolean | void>;
}

/** 宿主（GameSession）提供的名冊、授予與存檔能力 */
export interface AcademyGraduateLedgerPort {
    find(generalId: string): GeneralConfig | undefined;
    replace(general: GeneralConfig): void;
    /** 經 skill.grant 授予戰法 */
    grant(generalId: string, tacticId: string): Promise<void>;
    season(): number;
    persist(): Promise<void>;
}

function count(value: unknown): number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** 讀名冊上的帳本；缺欄位或壞值回預設，跨季時本季計數歸零 */
export function readGraduateLedger(raw: unknown, season: number): AcademyGraduateLedger {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<AcademyGraduateLedger>;
    const sameSeason = r.season === season;
    const hintCounts: Record<string, number> = {};
    for (const [id, n] of Object.entries(r.hintCounts ?? {})) if (count(n) > 0) hintCounts[id] = count(n);
    return {
        points: readAcademyPoints(r.points),
        season,
        purchasesThisSeason: sameSeason ? count(r.purchasesThisSeason) : 0,
        spentThisSeason: sameSeason ? count(r.spentThisSeason) : 0,
        hintCounts,
        poolIds: Array.isArray(r.poolIds) ? r.poolIds.filter((id): id is string => typeof id === 'string') : [],
    };
}

/**
 * 結業時要寫到武將身上的帳本。已經有帳本（結業重送）就原樣沿用，不重發點數；
 * 修業快照沒有學識點也沒有候選戰法（舊檔）時回 undefined，不新增欄位。
 */
export function graduateLedgerFrom(
    snapshot: Readonly<AcademyStateSnapshot>,
    previous: AcademyGraduateLedger | undefined,
    season: number,
): AcademyGraduateLedger | undefined {
    if (previous) return previous;
    if (snapshot.academyPoints === undefined && !snapshot.academyHintCandidates?.length) return undefined;
    return readGraduateLedger({
        points: snapshot.academyPoints,
        season,
        hintCounts: snapshot.academyHintCounts,
        poolIds: snapshot.academyHintCandidates,
    }, season);
}

/** 綁定某位結業武將的期末加點存取 */
export function academySeasonEndFor(port: AcademyGraduateLedgerPort, generalId: string): SeasonEndDeps {
    return {
        state: () => {
            const general = port.find(generalId);
            const record = readGraduateLedger(general?.academyLedger, port.season());
            return {
                ledger: record.points,
                purchasesThisSeason: record.purchasesThisSeason,
                spentThisSeason: record.spentThisSeason,
                hintCounts: record.hintCounts,
                poolIds: record.poolIds,
                learnedIds: [...(general?.learnedTactics ?? [])],
            };
        },
        commit: async (next) => {
            const general = port.find(generalId);
            if (!general?.academyLedger || (general.learnedTactics ?? []).includes(next.tacticId)) return false;
            const record = readGraduateLedger(general.academyLedger, port.season());
            // 計價後帳本已被別筆購買改過：拒絕，避免用舊餘額覆蓋
            if (next.ledger.balance !== record.points.balance - next.price || next.ledger.spent !== record.points.spent + next.price) return false;
            await port.grant(generalId, next.tacticId);
            const granted = port.find(generalId);
            if (!granted?.learnedTactics?.includes(next.tacticId)) return false;
            port.replace({
                ...granted,
                academyLedger: {
                    ...record,
                    points: { ...next.ledger },
                    purchasesThisSeason: next.purchasesThisSeason,
                    spentThisSeason: next.spentThisSeason,
                },
            });
            await port.persist();
            return true;
        },
    };
}

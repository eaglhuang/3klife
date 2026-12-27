// @spec-source → 招賢館新畫面接進大廳（PROG-2-12458）；招募規則仍在 RecruitHallController、尋訪規則在 DungeonRescue
/**
 * RecruitLobbyWire — 把大廳現有的名冊、黃金、尋訪、官職接成 RecruitFlowHost（純 TS，不依賴 cc）。
 * 價格、條件、扣款、入名冊、存檔都沿用原本流程，這裡只做轉接，LobbyScene 只負責提供依賴。
 * Unity 對照：一個 Adapter，把遊戲服務轉成畫面要的介面。
 */
import { rescueRefreshLine, rescueRefreshRemainingMs, type RescueOutcome } from '../../core/systems/DungeonRescue';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { RecruitFlowHost } from './RecruitFlow';
import type { RecruitVisit } from './RecruitModel';
import type { UxLookup } from './UxText';

export type RecruitRescueResult =
    | { ok: true; outcome: RescueOutcome; general: GeneralConfig; qualityTag: string }
    | { ok: false; remainingMs: number };

export interface RecruitLobbyDeps {
    heroPoolIds: () => readonly string[];
    generals: () => readonly GeneralConfig[];
    rosterIds: () => readonly string[];
    heldIds?: () => ReadonlySet<string>;
    gold: () => number;
    spendGold: (amount: number) => boolean;
    addGenerals: (generals: GeneralConfig[]) => Promise<void>;
    officer: () => { tier: number; exp: number };
    /** 上次民間尋訪的時間（毫秒）；沒去過是 null */
    rescueLastMs: () => number | null;
    performRescue: (nowMs: number) => Promise<RecruitRescueResult>;
    now: () => number;
    lookup: UxLookup;
    areaOf: (general: GeneralConfig) => string | null;
    openGeneral: (generalId: string) => void;
    openOfficer: () => void;
    toast: (message: string) => void;
}

/** 舊招賢館頁開關：網址帶 ?recruitLegacy=1 就退回舊頁（不用 localStorage，api-bypass 棘輪；不用重新打包） */
export function recruitLegacyFlag(): boolean {
    try {
        return typeof location !== 'undefined' && new URLSearchParams(location.search).get('recruitLegacy') === '1';
    } catch {
        return false;
    }
}

export function createRecruitHost(d: RecruitLobbyDeps): RecruitFlowHost {
    return {
        candidates: () => d.heroPoolIds().map((id) => d.generals().find((g) => g.id === id)).filter((g): g is GeneralConfig => !!g),
        ownedIds: () => new Set(d.rosterIds()),
        heldIds: d.heldIds,
        gold: d.gold,
        spendGold: d.spendGold,
        recruit: async (general) => { await d.addGenerals([{ ...general }]); },
        officer: d.officer,
        visitWaitMs: () => {
            const last = d.rescueLastMs();
            return last === null ? 0 : rescueRefreshRemainingMs(last, d.now());
        },
        visit: async (): Promise<RecruitVisit | null> => {
            const result = await d.performRescue(d.now());
            if (!result.ok) {
                d.toast(rescueRefreshLine((result as { remainingMs: number }).remainingMs));
                return null;
            }
            return { outcome: result.outcome, name: result.general.name, quality: result.qualityTag };
        },
        openGeneral: d.openGeneral,
        openOfficer: d.openOfficer,
        lookup: d.lookup,
        areaOf: d.areaOf,
    };
}

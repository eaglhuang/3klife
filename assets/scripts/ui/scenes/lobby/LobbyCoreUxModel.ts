// @spec-source → 大廳「更多」、諸侯榜、日報派人接線（PROG-2-12434）
/**
 * LobbyCoreUxModel — 新畫面要的大廳資料與去向（純邏輯，不開畫面）；開畫面在 LobbyCoreUxWire。
 * 規則與數字都沿用既有系統，這裡只取值與轉接。信箱已由 MindRequestPanel 接好，典禮在 LobbySeasonPanels。
 */
import type { Node } from 'cc';
import type { GameSession } from '../../../core/managers/GameSession';
import { dispatchClickMessage, dispatchSettleToast, findDispatchJob } from '../../../core/systems/DispatchCatalog';
import { lobbyActionLock, type LobbyActionLock } from '../../../core/systems/OfficerFeatureUnlocks';
import type { LobbyActionId } from '../../core/LobbyCityHubController';
import { dispatchGeneralFrom, rankDispatchCandidates, type DailyReportSource, type DispatchCandidate } from '../../coreux/DailyDispatchModel';
import type { LordsBoardSource } from '../../coreux/LordsBoardModel';
import { worldTableView } from '../../../core/world/CityStartOwners';
import type { MoreMenuItemId, MoreMenuSource } from '../../coreux/MoreMenuModel';
import { uxText, type UxLookup } from '../../coreux/UxText';

/** 這幾格走大廳原本的功能入口，鎖定規則也跟著它們 */
const ACTION_OF: Partial<Readonly<Record<MoreMenuItemId, LobbyActionId>>> = {
    domestic: 'domestic', recruitHall: 'recruitHall', governorHall: 'governorHall', sandtable: 'sandtable', outing: 'outing',
};

const BUILDING_TEXT = Object.freeze({ 'ui.more.building': '還在蓋' } as const);

/** 這一格的畫面還沒有時顯示的字（翻譯申請 i18n-requests/PROG-2-12439.json） */
export function buildingText(lookup?: UxLookup): string { return uxText(BUILDING_TEXT, lookup)('ui.more.building'); }

/** 按方向算 ☰ 鈕的錨點：直屏與原本相同（頂列第二排），橫屏在右下、換季鈕上方 */
export function moreButtonAnchor(portrait: boolean): { top?: number; bottom?: number; right: number } {
    return portrait ? { top: 33, right: 20 } : { bottom: 140, right: 24 };
}

export type MoreMenuOwnItem = 'prison' | 'honorWall' | 'rankingBoard' | 'clan' | 'battleReview' | 'settings' | 'tournament';

export interface LobbyCoreUxContext {
    readonly node: Node;
    session(): GameSession;
    lookup: UxLookup;
    bringToFront(node: Node): void;
    toast(message: string): void;
    /** 城池與諸侯的武將名字（不在我方名冊裡的） */
    nameOf(generalId: string): string | undefined;
    runAction(action: LobbyActionId): void;
    showLockReason(action: LobbyActionId, lock: LobbyActionLock): void;
    /** 其餘各格各自打開原本的畫面 */
    open: Readonly<Record<MoreMenuOwnItem, () => void>>;
    prisonView(): { visible: boolean; dot: boolean };
    /** 內政、剛解鎖功能的亮點；日報的亮點由這裡算 */
    dotOf(id: MoreMenuItemId): boolean;
    /** 今天的日報（LobbyScene._dailyReport） */
    report(): DailyReportSource | null;
    claimRevenge(): void;
    grantGold(amount: number): void;
    /** 頁面開著時橫幅提示先排隊 */
    holdBanners?(on: boolean): void;
}

type LordsSession = Pick<GameSession, 'rivals' | 'rivalRulerIds' | 'military' | 'territories' | 'roster' | 'resolveLeadGeneralId' | 'playerHallMapSeat'>;

/** 我方的算法與外交畫面的 playerPower 相同：不算已故武將 */
export function lordsSourceOf(session: LordsSession, nameOf: (id: string) => string | undefined): LordsBoardSource {
    const roster = session.roster;
    const id = session.resolveLeadGeneralId(roster[0]?.id ?? '');
    const find = (generalId: string): string | undefined => roster.find((g) => g.id === generalId)?.name ?? nameOf(generalId);
    const table = worldTableView(session.playerHallMapSeat, new Set(session.rivals.nations.filter((n) => n.fallen).map((n) => n.id)));
    return {
        ...(table ? { cityCounts: table.cityCount } : {}),
        world: session.rivals, rulerIds: session.rivalRulerIds, nameOf: find,
        me: {
            id, name: find(id) ?? '', troops: session.military.cityTroops,
            generalCount: roster.filter((g) => g.status !== 'dead').length,
            // 大地圖開著時諸侯的領地數就是城數，您也照同一把尺，排名才比得起來（只影響這張榜）
            territories: table ? table.cityCount.player ?? 0 : session.territories.length,
        },
    };
}

type DispatchSession = Pick<GameSession, 'dispatchState' | 'dispatchIdleGenerals' | 'queryJournal' | 'roster' | 'dispatchJobById' | 'settleDispatchJobs' | 'save' | 'dailyNews' | 'morningReport' | 'markDailyNewsRead' | 'markMorningReportRead'>;

export function dailyDispatchHostOf(
    session: () => DispatchSession,
    ctx: Pick<LobbyCoreUxContext, 'report' | 'claimRevenge' | 'grantGold' | 'toast' | 'lookup' | 'bringToFront'>,
    now: () => number = Date.now,
) {
    const nameOf = (id: string): string => session().roster.find((g) => g.id === id)?.name ?? id;
    const save = (): void => { void session().save().catch(() => undefined); };
    return {
        report: () => ctx.report(),
        dispatchState: () => session().dispatchState,
        nameOf, now,
        candidates: (jobId: string): DispatchCandidate[] => {
            const job = findDispatchJob(jobId);
            if (!job) return [];
            const s = session();
            const roster = s.roster;
            return rankDispatchCandidates(job, s.dispatchIdleGenerals(now()).map((g) => ({
                id: g.id, name: g.name,
                general: dispatchGeneralFrom(roster.find((r) => r.id === g.id) ?? {}, s.queryJournal({ generalUid: g.id }).map((e) => e.category)),
            })));
        },
        dispatch: (jobId: string, generalId: string): boolean => {
            const result = session().dispatchJobById(jobId, now(), generalId);
            ctx.toast(dispatchClickMessage(result));
            if (result.ok) save();
            return result.ok;
        },
        settle: () => {
            const done = session().settleDispatchJobs(now(), (amount) => ctx.grantGold(amount));
            if (done.length === 0) return;
            ctx.toast(dispatchSettleToast(done, nameOf));
            save();
        },
        claimRevenge: () => ctx.claimRevenge(),
        seen: (news: readonly number[], night: boolean): void => {
            const s = session();
            const unread = news.filter((i) => s.dailyNews.news[i]?.read === false);
            const morning = night && !s.morningReport.read;
            if (unread.length === 0 && !morning) return;
            if (unread.length > 0) s.markDailyNewsRead(unread);
            if (morning) s.markMorningReportRead();
            save();
        },
        lookup: ctx.lookup,
        bringToFront: (node: Node) => ctx.bringToFront(node),
    };
}

/** 「更多」整頁與 ☰ 亮點要的資料 */
export function moreSourceOf(ctx: LobbyCoreUxContext, dailySeen: boolean): MoreMenuSource {
    const session = ctx.session();
    const tier = session.officerState.currentTier;
    return {
        session, nowMs: Date.now(), prison: ctx.prisonView(),
        lockedOf: (id) => { const action = ACTION_OF[id]; return !!action && lobbyActionLock(action, tier).locked; },
        dotOf: (id) => (id === 'dailyReport' ? !dailySeen && ctx.report() !== null : ctx.dotOf(id)),
    };
}

/** 選了某一格要去哪；還沒開放的只說明原因 */
export function pickMore(id: MoreMenuItemId, ctx: LobbyCoreUxContext, own: { openDaily(): void; openLords(): void }): void {
    const action = ACTION_OF[id];
    if (action) {
        const lock = lobbyActionLock(action, ctx.session().officerState.currentTier);
        if (lock.locked) ctx.showLockReason(action, lock);
        else ctx.runAction(action);
    } else if (id === 'dailyReport') own.openDaily();
    else if (id === 'lordsBoard') own.openLords();
    else ctx.open[id as MoreMenuOwnItem]();
}

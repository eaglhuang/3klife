/**
 * LobbyScene season-panel logic (split step 3): TodayThree card, Year1 goals, YearEnd ceremony.
 * Moved from LobbyScene.ts; behavior-neutral. State fields and @property stay on LobbyScene and are
 * reached through LobbySeasonPanelsContext (replaces `this`). LobbyScene keeps one-line delegating stubs.
 */
import { assetManager, AudioClip, Label, Node, Tween, tween, Vec3 } from 'cc';
import { findUcufNode } from '../../core/UcufNodeLookup';
import { services } from '../../../core/managers/ServiceLoader';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { lobbyActionLock, type LobbyActionLock } from '../../../core/systems/OfficerFeatureUnlocks';
import { lobbyActionName, type LobbyActionId } from '../../core/LobbyCityHubController';
import { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { YearEndCeremonyPanel } from '../../components/YearEndCeremonyPanel';
import { openYearEndPages } from '../../coreux/YearEndPages';
import type { YearEndSource } from '../../coreux/YearEndModel';
import { buildYearEndCeremonyResult } from '../../../core/systems/YearEndCeremonyRuntime';
import { collectYearEndOutcome, retryYearEndCredit, settleYearEnd, unfinishedCeremonyYear, yearEndSettlementOf, type YearEndCredit, type YearEndSettlement } from '../../../core/systems/YearEndSettlement';
import { pickCeremonyCrowd, type CeremonyCrowdConfig } from '../../../core/systems/YearEndCeremonyCrowd';
import { buildFameBoard, type CeremonyBoard } from '../../../core/systems/YearEndCeremonyPodium';
import { claimYearEndRewards } from '../../../core/systems/YearEndCeremonyReward';
import { Year1GoalsPanel } from '../../components/Year1GoalsPanel';
import { TodayThreeTasksCard } from '../../components/TodayThreeTasksCard';
import { buildTodayThreeView } from '../../../core/systems/TodayThreeTasks';
import { measureTodayThreeTopRow } from './TodayThreeTopRow';
import { Year1GoalsController, type Year1GoalsSessionPort } from '../../core/Year1GoalsController';
import { claimYear1GoalReward } from '../../../core/systems/Year1GoalsReward';
import type { YearEndRankingResult } from '../../../core/systems/YearEndRankingService';
import ceremonyRankingConfig from '../../../../resources/data/master/year-end-ranking-config.json';
import ceremonyCrowdConfig from '../../../../resources/data/master/ceremony-crowd-lines.json';
import { swornBrothersOf } from '../../../core/systems/SwornPact';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import { CEREMONY_PLAYER_ID } from '../../../core/systems/YearEndCeremonyRuntime';
import { YearEndRankingService } from '../../../core/systems/YearEndRankingService';
import { fameChampionIds } from '../../../core/systems/YearEndCeremonyPodium';
import { buildYearEndHonorRecord } from '../../../core/systems/HonorWallModel';
import { AnnualRankingManager } from '../../../core/systems/annual_ranking/AnnualRankingManager';
import { loadGeneralNameTagStyle } from '../../components/GeneralNameTag';
import type { ScreenButtonBinding } from './LobbyConstants';
import { withYear1ZhFallback } from '../../../core/systems/Year1I18nFallback';
import { withFirstYearZh } from '../../../core/systems/FirstYearGoals';
import { openStreetEntry } from '../../life/cocos/LifeStreetEntry';
import { isLobbyPanelOpen } from '../../core/FullscreenPageGate';
import { dressYear1Card } from '../../core/LobbyMaterialSkin';
import { isConfirmModalName, LOBBY_POPUP_HOST_ORDER } from '../LobbyPopupLayer';

/** 彈窗宿主（首年目標牌是常駐牌子不算；諸侯來訪宿主常駐啟用，也不能拿來判斷） */
const TODAY_THREE_POPUPS: readonly string[] = LOBBY_POPUP_HOST_ORDER.filter((name) => name !== 'Year1GoalsHost' && name !== 'LordInteractionHost');

/** Narrow view of LobbyScene used by the season panels (node roots, state slots, host services). */
export interface LobbySeasonPanelsContext {
    readonly node: Node;
    readonly panelT: (key: string, ...args: string[]) => string;
    readonly generals: readonly GeneralConfig[];
    readonly sessionEventUnsubscribers: Array<() => void>;
    readonly childGrowthPopup: { refreshAvailability(): unknown } | null;
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    showToast(message: string): void;
    runCityHubAction(action: LobbyActionId): void;
    openNurtureHub(): void;
    /** 和大廳的推進季節鈕同一條路 */
    advanceSeason(): void;
    /** 打開還沒看的阿米名帖 */
    showAmiLetters(): void;
    bringNodeToFront(node: Node): void;
    isOpeningInProgress(): boolean;
    showLockReason(action: string, lock: LobbyActionLock): void;
    queueYear1Toast(message: string): void;
    settleYear1Goals(): Promise<void>;
    ceremonyHost: UIScreenPreviewHost | null;
    ceremonyPanel: YearEndCeremonyPanel | null;
    ceremonyResult: YearEndRankingResult | null;
    ceremonyClaiming: boolean;
    pendingCeremonyYear: number;
    year1Goals: Year1GoalsController | null;
    year1Panel: Year1GoalsPanel | null;
    todayThreeCard: TodayThreeTasksCard | null;
}

/** 年終頒獎典禮（PROG-2-10046）：UCUF 畫面＋YearEndCeremonyPanel；名單與獎勵由 YearEndRankingService 以真實聲望結算 */
export async function mountYearEndCeremony(ctx: LobbySeasonPanelsContext): Promise<void> {
    const host = await ctx.mountPreviewScreenHost('YearEndCeremonyHost', 'year-end-ceremony-screen', [
        { buttonId: 'btnYcSkip', handler: () => { ctx.ceremonyPanel?.skip(); } },
        { buttonId: 'btnYcClose', handler: () => { void claimYearEndCeremonyReward(ctx); } },
    ]);
    const nodeOf = (id: string): Node | null => host.binder.getNode(id) ?? null;
    const labelOf = (id: string): Label | null => nodeOf(id)?.getComponent(Label) ?? null;
    const panel = host.node.addComponent(YearEndCeremonyPanel);
    panel.stageNode = nodeOf('ycStage');
    panel.hintLabel = labelOf('ycHint');
    panel.dialogueLabel = labelOf('ycDialogue');
    panel.rewardLabel = labelOf('ycReward');
    panel.crowdContainer = nodeOf('ycCrowd');
    panel.crowdLineLabel = labelOf('ycCrowdLine');
    panel.setNameTagStyle(await loadGeneralNameTagStyle());
    panel.skipButton = nodeOf('btnYcSkip');
    panel.closeButton = nodeOf('btnYcClose');
    const theme = await services().specLoader.getThemeService().catch(() => null);
    panel.setServices(ctx.panelT, theme);
    // 敲鑼／掌聲：clip 名取自資料表，null＝目前沒有合適音檔（待補），不播
    for (const clip of Object.values(ceremonyRankingConfig.ceremonyAudio)) {
        if (clip) ensureCeremonyClip(clip);
    }
    panel.setOnCue((cue) => {
        const clip = ceremonyRankingConfig.ceremonyAudio[cue];
        if (clip) services().audio.playSfx(clip);
    });
    host.binder.setTexts({
        btnYcSkipLabel: ctx.panelT('ui.ceremony.skip'),
        btnYcCloseLabel: ctx.panelT('ui.ceremony.close'),
    });
    ctx.ceremonyHost = host;
    ctx.ceremonyPanel = panel;
    host.node.active = false;
}

/** 首年目標（PROG-2-10062）：進度條掛在大廳上方中央；完成就領獎、跳 Toast，進度條隨事件刷新 */
/** 今天三件事小卡（PROG-2-10752）：第一場勝利後出現在大廳左側；狀態走 session.todayThree，規則在 TodayThreeTasks.ts */
export function mountTodayThree(ctx: LobbySeasonPanelsContext): void {
    let host = ctx.node.getChildByName('TodayThreeHost');
    if (!host) {
        host = new Node('TodayThreeHost');
        host.layer = ctx.node.layer; // 預設 DEFAULT 層，UI 相機畫不到
        host.setParent(ctx.node);
    }
    const card = host.getComponent(TodayThreeTasksCard) ?? host.addComponent(TodayThreeTasksCard);
    card.mount(ctx.panelT, {
        onItem: (target) => onTodayThreeItem(ctx, target),
        onToggle: (collapsed) => { services().session.setTodayThreeCollapsed(collapsed); refreshTodayThree(ctx); },
        topRow: () => measureTodayThreeTopRow(ctx.node),
        canDismiss: () => !ctx.isOpeningInProgress() && services().session.openingPhase === null && !isTodayThreeCovered(ctx.node.children),
    });
    ctx.todayThreeCard = card;
    ctx.sessionEventUnsubscribers.push(
        services().event.on(GAME_SESSION_EVENTS.Loaded, () => refreshTodayThree(ctx)),
        services().event.on(GAME_SESSION_EVENTS.BattleSettled, () => refreshTodayThree(ctx)),
        services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => refreshTodayThree(ctx)),
        services().event.on(GAME_SESSION_EVENTS.RosterChanged, () => refreshTodayThree(ctx)),
    );
    refreshTodayThree(ctx);
}

/** 依 session.todayThree 刷新小卡；開場期間（信、名將登場、宿命轉蛋）先不顯示 */
export function refreshTodayThree(ctx: LobbySeasonPanelsContext): void {
    const card = ctx.todayThreeCard;
    if (!card?.isValid) return;
    const session = services().session;
    card.refresh(buildTodayThreeView(session.todayThree, session.gameTime.currentYear));
    if (ctx.isOpeningInProgress() || session.openingPhase !== null || isLobbyPanelOpen(ctx.node.children)) card.node.active = false;
    keepTodayThreeOnTop(ctx);
}

/** 有面板或彈窗開著：小卡不可再拉到它們上面 */
function isTodayThreeCovered(children: ReadonlyArray<{ readonly name: string; readonly activeInHierarchy: boolean }>): boolean {
    return isLobbyPanelOpen(children) || children.some((c) => c.activeInHierarchy && (TODAY_THREE_POPUPS.includes(c.name) || isConfirmModalName(c.name)));
}

/**
 * 小卡在大廳節點的排序要在後掛的面板（紅顏展示、開場面板、背景掛載的彈窗）之上，否則會被蓋住看不到（PROG-2-10752 實拍）。
 * 只在小卡顯示時才拉到最上層。
 */
export function keepTodayThreeOnTop(ctx: LobbySeasonPanelsContext): void {
    const card = ctx.todayThreeCard;
    if (card?.isValid && card.node.active && !isTodayThreeCovered(ctx.node.children)) ctx.bringNodeToFront(card.node);
}

/** 直拿、橫拿的推進鈕位置不同：不寫方位，讓那顆鈕亮幾秒 */
const SEASON_HINT_SEC = 4;
const SEASON_PULSE_HALF_SEC = 0.4;
const seasonHintTimer = {};
let pulsing: Node | null = null;

/** 按鈕本身放大縮小：它帶橫向 Layout，多掛一層光暈子節點會把字擠開 */
function pointAtAdvanceButton(ctx: LobbySeasonPanelsContext): void {
    const stop = (): void => {
        Tween.stopAllByTarget(seasonHintTimer);
        if (!pulsing?.isValid) return;
        Tween.stopAllByTarget(pulsing);
        pulsing.setScale(1, 1, 1);
    };
    stop();
    pulsing = findUcufNode(ctx.node, 'lobby-hall-screen.back') as Node | null;
    if (!pulsing) return;
    const grow = tween<Node>().to(SEASON_PULSE_HALF_SEC, { scale: new Vec3(1.1, 1.1, 1) }).to(SEASON_PULSE_HALF_SEC, { scale: new Vec3(1, 1, 1) });
    tween(pulsing).repeatForever(grow).start();
    tween(seasonHintTimer).delay(SEASON_HINT_SEC).call(stop).start();
}

/** 小卡項目點擊：推進一季只指出按鈕（不替玩家代按）；其餘跳到對應大廳功能 */
export function onTodayThreeItem(ctx: LobbySeasonPanelsContext, target: string): void {
    if (target === 'season') {
        const key = 'todayThree.hint.season_here';
        const text = ctx.panelT(key);
        ctx.showToast(text === key ? '按亮起的按鈕，推進一季。' : text);
        pointAtAdvanceButton(ctx);
        return;
    }
    const action = target as LobbyActionId;
    const session = services().session;
    const lock = lobbyActionLock(action, session.officerState.currentTier);
    if (lock.locked) {
        ctx.showLockReason(action, lock);
        return;
    }
    ctx.runCityHubAction(action);
}

export async function mountYear1Goals(ctx: LobbySeasonPanelsContext): Promise<void> {
    const host = await ctx.mountPreviewScreenHost('Year1GoalsHost', 'year1-goals-screen', [
        { buttonId: 'btnY1Next', handler: () => { runYear1GoalsNext(ctx); } },
    ]);
    const nodeOf = (id: string): Node | null => host.binder.getNode(id) ?? null;
    const panel = host.node.getComponent(Year1GoalsPanel) ?? host.node.addComponent(Year1GoalsPanel);
    panel.progressLabel = nodeOf('y1Progress')?.getComponent(Label) ?? null;
    panel.hintLabel = nodeOf('y1Hint')?.getComponent(Label) ?? null;
    panel.barTrack = nodeOf('y1BarTrack');
    panel.barFill = nodeOf('y1BarFill');
    panel.nextButton = nodeOf('btnY1Next');
    const theme = await services().specLoader.getThemeService().catch(() => null);
    // 重新整理回大廳時語系字串可能還沒載完：t 回傳鍵名就用中文預設，載完（onLocaleChanged）後重畫（PROG-2-12334）
    const year1T = withFirstYearZh(withYear1ZhFallback(ctx.panelT));
    panel.setServices(year1T, theme);
    const applyGoLabel = (): void => { host.binder.setTexts({ btnY1NextLabel: year1T('year1.panel.go') }); };
    applyGoLabel();
    const sessionPort: Year1GoalsSessionPort = {
        get year1Goals() { return services().session.year1Goals; },
        get currentYear() { return services().session.gameTime.currentYear; },
        // 與 NurtureFlowController.candidates() 同條件：在世且已開獎（有 fate）、尚未畢業
        get hasNurtureChild() { return services().session.roster.some((g) => !!g.fate && g.status !== 'dead' && !(g as { graduationRating?: string }).graduationRating); },
        get isAdultHousehold() { return services().session.isAdultHousehold(); },
        markYear1GoalClaimed: (goalId) => services().session.markYear1GoalClaimed(goalId),
        excludeFromYearSilverIncome: (amount) => services().session.excludeFromYearSilverIncome(amount),
        holdActionSaves: () => services().session.holdActionSaves(),
    };
    ctx.year1Goals = new Year1GoalsController({
        session: sessionPort,
        claim: (goal, kind) => claimYear1GoalReward(services().api, goal, kind),
        t: year1T,
        get table() { return services().session.year1GoalTable; },
        focusSeason: () => (services().session.isReworkSave() ? services().session.gameTime.currentSeason : null),
        errandDone: () => services().session.isGuildErrandDone(),
        toast: (message) => ctx.queueYear1Toast(message),
    });
    ctx.year1Panel = panel;
    const refresh = (): void => {
        applyGoLabel();
        void ctx.settleYear1Goals().then(() => dressYear1Card(nodeOf('year1GoalsCard'), nodeOf('btnY1Next')));
    };
    ctx.sessionEventUnsubscribers.push(
        services().event.on(GAME_SESSION_EVENTS.Year1GoalsChanged, refresh),
        services().event.on(GAME_SESSION_EVENTS.Loaded, refresh),
        services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, refresh),
        services().event.on(GAME_SESSION_EVENTS.BattleSettled, refresh),
        services().event.on(GAME_SESSION_EVENTS.RosterChanged, refresh),
        services().i18n.onLocaleChanged(() => refresh()),
    );
    host.node.active = true;
    refresh();
    // 字串還沒載完就先畫了：載完會觸發 onLocaleChanged 重畫；失敗也不影響（已有中文預設）
    if (!services().i18n.isLoaded) void services().i18n.ensureLoaded().catch(() => undefined);
}

/** 「下一步」按鈕：未解鎖只給提示，已解鎖就開對應功能 */
export function runYear1GoalsNext(ctx: LobbySeasonPanelsContext): void {
    const action = ctx.year1Goals?.getView().nextAction as LobbyActionId | null | undefined;
    if (!action) return;
    // 第一年新流程的「前往」：進大街（不是大廳功能列表裡的項目）
    if ((action as string) === 'street') {
        openStreetEntry(ctx.node);
        return;
    }
    if ((action as string) === 'season') {
        ctx.advanceSeason();
        return;
    }
    if ((action as string) === 'letters') {
        ctx.showAmiLetters();
        return;
    }
    const session = services().session;
    const lock = lobbyActionLock(action, session.officerState.currentTier);
    if (lock.locked) {
        ctx.showLockReason(action, lock);
        return;
    }
    // 培育沒有子選單：「前往」一律開培育院整頁（不走舊的培育流程）
    if (action === 'nurture') {
        ctx.openNurtureHub();
        return;
    }
    ctx.runCityHubAction(action);
}

/** 典禮要的單一音效：大廳平常沒載入 audio bundle，只取這一個 clip（不整包載入，省手機記憶體）；失敗就靜音 */
export function ensureCeremonyClip(name: string): void {
    const audio = services().audio;
    if (audio.hasClip(name)) return;
    const loadClip = (bundle: { load: (path: string, type: typeof AudioClip, cb: (err: Error | null, clip: AudioClip) => void) => void }): void => {
        bundle.load(`clips/${name}`, AudioClip, (err, clip) => { if (!err && clip) audio.registerClip(name, clip); });
    };
    const existing = assetManager.getBundle('audio');
    if (existing) { loadClip(existing); return; }
    assetManager.loadBundle('audio', (err, bundle) => { if (!err && bundle) loadClip(bundle); });
}

/** 典禮要顯示的歸零前資料：只放記憶體，重開遊戲就沒有（典禮也不重播） */
const ceremonyDisplays = new Map<string, { boards: CeremonyBoard[]; pages: YearEndSource }>();

export function ceremonyDisplayOf(gameId: string, year: number): { boards: CeremonyBoard[]; pages: YearEndSource } | undefined {
    return ceremonyDisplays.get(`${gameId}:${year}`);
}

/**
 * 歲末結算：四件事（首年榜單目標、人生檔案、榮譽牆、年榜歸零）和賞賜壓在同一筆存檔，典禮只負責顯示。
 * 榮譽牆已有該年紀錄代表前三件做過；歸零另以帳本年份守門，重複呼叫安全。
 */
function settleBooksAndReward(
    ctx: LobbySeasonPanelsContext,
    year: number,
    build: () => YearEndRankingResult,
    credit: YearEndCredit,
    keepProgress = false,
): YearEndSettlement {
    const session = services().session;
    const release = session.holdActionSaves();
    const flush = (): Promise<void> => release().catch((error) => console.warn('[LobbySeasonPanels] 歲末存檔失敗', error));
    try {
        const settlement = settleYearEnd(session.clanUuid, year, () => {
            const result = build();
            if (!session.honorWallSlice().honorWallRecords.some((item) => item.year === year)) {
                const boards = buildCeremonyFameBoards(ctx, year);
                ceremonyDisplays.set(`${session.clanUuid}:${year}`, { boards, pages: yearEndPagesSource(year) });
                session.recordYear1Sprint(year, result.playerRank);
                session.noteLifeAward(fameChampionIds(boards));
                void session.archiveYearEndHonor(buildYearEndHonorRecord(year, result.standings)).catch(() => undefined);
            }
            void session.settleAnnualRankingYear(year, keepProgress).catch(() => undefined);
            return result;
        }, credit);
        settlement.claim = settlement.claim.finally(flush);
        return settlement;
    } catch (error) {
        void flush();
        throw error;
    }
}

/** 歲末結算當下就算榜、入帳；之後開典禮拿同一份結果 */
export function settleYearEndReward(ctx: LobbySeasonPanelsContext, year: number): YearEndSettlement {
    const session = services().session;
    return settleBooksAndReward(ctx, year, () => {
        const { scoreInput, context } = session.yearEndScoreInputs();
        const result = buildYearEndCeremonyResult(year, scoreInput, ctx.panelT('ui.ceremony.house'), context);
        const playerScore = result.standings.find((entry) => entry.isPlayer)?.score ?? 0;
        void session.recordYearEndCeremonyScore(year, playerScore).catch(() => undefined);
        return result;
    }, creditYearEndReward);
}

/**
 * 典禮開著時被關掉：重開後用存檔裡的年份與分數重算名次，裝回「未看完」狀態並回傳年份（沒有回 0）。
 * 入帳沿用同一 grantKey；發放紀錄已滿、無法確認有沒有發過時不再送。黑馬獎重啟後無從重算，不在補播內。
 */
export function restoreUnfinishedCeremony(ctx: LobbySeasonPanelsContext): number {
    const session = services().session;
    const record = session.lastCeremonyRecord;
    const year = unfinishedCeremonyYear(record, session.gameTime.currentYear, session.honorWallSlice().honorWallRecords.map((item) => item.year));
    if (!record || year <= 0 || yearEndSettlementOf(session.clanUuid)?.year === year) return 0;
    const credit = session.canResendYearEndReward(year)
        ? creditYearEndReward
        : async () => ({ ok: true, alreadyClaimed: true, silver: 0, gems: 0, silverBalance: null });
    // 舊版存檔停在「結算了、典禮沒走完」（榮譽牆沒有上一年）：這裡連四件事一起補做
    settleBooksAndReward(ctx, year, () => YearEndRankingService.evaluateYearEndRanking(year,
        [{ id: CEREMONY_PLAYER_ID, name: ctx.panelT('ui.ceremony.house'), score: record.score, isPlayer: true }]), credit, true);
    return year;
}

/** 進大廳時：上一次歲末賞賜沒入帳成功就再送一次 */
export function retryYearEndReward(ctx: LobbySeasonPanelsContext): Promise<void> {
    const session = services().session;
    return retryYearEndCredit(session.clanUuid, session.lastCeremonyRecord, session.gameTime.currentYear,
        (year, score) => YearEndRankingService.evaluateYearEndRanking(year, [{ id: CEREMONY_PLAYER_ID, name: ctx.panelT('ui.ceremony.house'), score, isPlayer: true }]),
        creditYearEndReward,
        (year) => session.canResendYearEndReward(year));
}

async function creditYearEndReward(result: YearEndRankingResult) {
    // 進大廳補送時沒有外層壓存檔：發獎和扣回年收入要落在同一筆
    const release = services().session.holdActionSaves();
    try {
        const outcome = await claimYearEndRewards(services().api, result, () => services().session.save());
        services().session.excludeFromYearSilverIncome(outcome.silver);
        // 扣回年收入後要再存一次，否則存檔裡仍含賞賜
        if (outcome.silver > 0) await services().session.save().catch(() => undefined);
        return outcome;
    } finally {
        await release();
    }
}

/** 有待播年份就開典禮；回傳是否真的開了。第 1 次看不給跳過，播完（或跳過）才記下「已看過」存檔 */
export function openYearEndCeremony(ctx: LobbySeasonPanelsContext): boolean {
    const host = ctx.ceremonyHost;
    const panel = ctx.ceremonyPanel;
    const year = ctx.pendingCeremonyYear;
    if (!host || !panel || year <= 0) return false;
    ctx.pendingCeremonyYear = 0;
    const session = services().session;
    const held = yearEndSettlementOf(session.clanUuid);
    const settlement = held?.year === year ? held : settleYearEndReward(ctx, year);
    const result = settlement.result;
    // 首年目標（PROG-2-10062）：「金榜題名」已在歲末結算記下，這裡判新手滿貫；只多一行賀詞，不動榜單分數與名次
    if (ctx.year1Goals?.isGrandSlam(year)) result.newbieGrandSlam = true;
    ctx.ceremonyResult = result;
    // 觀禮武將（PROG-2-10106）：名冊好感高者優先，不足用資料檔名將補滿
    panel.setCrowd(
        pickCeremonyCrowd(session.roster, (id) => session.bondAffinityOf(id), ceremonyCrowdConfig),
        ceremonyCrowdConfig.cheerKeys,
        ceremonyCrowdConfig.lineIntervalSeconds,
        { win: ceremonyCrowdConfig.winRelayKeys, lose: ceremonyCrowdConfig.loseRelayKeys },
    );
    // 觀眾彩蛋（shard-c 增補）：第 4～5 名勉勵；本府武將得獎時（以得獎者自己的 id 查），其結義兄弟觀眾說專屬祝賀
    panel.setCrowdExtras(
        ceremonyCrowdConfig as CeremonyCrowdConfig,
        (winnerId) => {
            const winner = session.roster.find((g) => g.id === winnerId);
            return winner
                ? { winnerName: winner.name, winnerAge: (winner as { age?: number }).age, brotherIds: swornBrothersOf(session.swornState(), winnerId) }
                : null;
        },
    );
    const shown = ceremonyDisplayOf(session.clanUuid, year);
    const pages = shown?.pages ?? yearEndPagesSource(year);
    panel.setOnFinished(() => {
        settlement.watched = true;
        void session.markYearEndCeremonySeen().catch(() => undefined);
        // 回顧與怪怪獎蓋在典禮上面，看完或跳過就露出「收下賞賜」（PROG-2-12406）
        openYearEndPages(ctx.node, { source: pages, roll: Math.random(), lookup: ctx.panelT, bringToFront: (node) => ctx.bringNodeToFront(node) });
    });
    panel.setPortraits({
        npc: Object.fromEntries(ceremonyRankingConfig.npcFillPool.map((npc) => [npc.id, npc.portraitId])),
        player: session.resolveLeadGeneralId(session.roster[0]?.id ?? ''),
    });
    panel.setFameBoards(shown?.boards ?? buildCeremonyFameBoards(ctx, year));
    panel.bindRankingResult(result, session.yearEndCeremonySeen);
    // 典禮期間把提示（例如 SR 升星）先收著，典禮收掉後再播，免得蓋住頒獎畫面
    services().event.emit('TOAST_SUPPRESS', { on: true });
    host.node.active = true;
    ctx.bringNodeToFront(host.node);
    return true;
}

/** 典禮三頁要的資料：歲末結算就把帳本歸零，所以歸零前先把數字抄下來 */
function yearEndPagesSource(year: number): YearEndSource {
    const session = services().session;
    const ledger = AnnualRankingManager.getInstance().ledger;
    const people = session.roster.map((g) => {
        const { graduationRating, graduatedSeason } = g as { graduationRating?: string; graduatedSeason?: number };
        return { id: g.id, name: g.name, graduationRating, graduatedSeason };
    });
    const book = new Map(people.map((p) => [p.id, ledger.getMetrics(p.id)]));
    return {
        people, year, totalSeasons: session.gameTime.totalSeasonsElapsed,
        metric: (id, key) => book.get(id)?.[key] ?? 0,
        heroId: session.resolveLeadGeneralId(people[0]?.id ?? ''),
    };
}

/**
 * 風雲榜（第 2 幕的第 2、3 榜）：取各榜大廳預覽（前三名＋本府最佳名次）；
 * 帳本沒資料、榜未啟用或任何錯誤都回空陣列，典禮退化成只有名門榜。
 */
export function buildCeremonyFameBoards(ctx: LobbySeasonPanelsContext, year: number): CeremonyBoard[] {
    try {
        const manager = AnnualRankingManager.getInstance();
        const roster = services().session.roster;
        const generals: Record<string, { generalId: string; name: string; isPlayerFaction: boolean; gender: 'M' | 'F' }> = {};
        for (const g of roster) generals[g.id] = { generalId: g.id, name: g.name, isPlayerFaction: true, gender: g.gender === '女' ? 'F' : 'M' };
        for (const g of ctx.generals) if (!generals[g.id]) generals[g.id] = { generalId: g.id, name: g.name, isPlayerFaction: false, gender: g.gender === '女' ? 'F' : 'M' };
        const previews = manager.getLobbyPreviews(Object.keys(generals), roster.map((g) => g.id), { year, quarter: 4, generals });
        const boards: CeremonyBoard[] = [];
        for (const preview of previews) {
            const board = buildFameBoard(preview, (id) => {
                const g = ctx.generals.find((x) => x.id === id) ?? roster.find((x) => x.id === id);
                return { name: g?.name ?? id, gender: g?.gender === '女' ? 'F' : 'M' };
            });
            if (board) boards.push(board);
        }
        return boards;
    } catch {
        return [];
    }
}

export function closeYearEndCeremony(ctx: LobbySeasonPanelsContext): void {
    services().event.emit('TOAST_SUPPRESS', { on: false });
    if (ctx.ceremonyHost) ctx.ceremonyHost.node.active = false;
    void ctx.childGrowthPopup?.refreshAvailability();
}

/** 餘額顯示按下當時的值（賞賜是結算時入帳的，之後可能花過）；查不到才用入帳當時的 */
async function currentSilver(fallback: number | null): Promise<number | string> {
    try {
        const bal = await services().api.query<Record<string, number>>('wallet.balance', { currency: 'silver' });
        if (!isApiFail(bal) && typeof bal.result.silver === 'number') return bal.result.silver;
    } catch {
        // 查詢失敗就沿用入帳當時的餘額
    }
    return fallback ?? '';
}

/**
 * 「收下賞賜」：經 reward.claim 入帳銀兩與玉璧（grantKey 防重領，重按或重開遊戲都不會重發），
 * 成功後顯示入帳結果，停一下再關閉；失敗保留視窗讓玩家再按一次。
 */
export async function claimYearEndCeremonyReward(ctx: LobbySeasonPanelsContext): Promise<void> {
    const result: YearEndRankingResult | null = ctx.ceremonyResult;
    const panel = ctx.ceremonyPanel;
    if (!result || !panel || ctx.ceremonyClaiming) return;
    ctx.ceremonyClaiming = true;
    try {
        const outcome = await collectYearEndOutcome(yearEndSettlementOf(services().session.clanUuid), result, creditYearEndReward);
        if (!outcome.ok) {
            panel.showClaimMessage(ctx.panelT('ui.ceremony.claim_failed'));
            return;
        }
        panel.showClaimMessage(outcome.alreadyClaimed
            ? ctx.panelT('ui.ceremony.claimed_again')
            : ctx.panelT('ui.ceremony.claimed', String(outcome.silver), String(await currentSilver(outcome.silverBalance)), String(outcome.gems)));
        ctx.ceremonyResult = null;
        tween(ctx.ceremonyHost!.node).delay(1.6).call(() => closeYearEndCeremony(ctx)).start();
    } finally {
        ctx.ceremonyClaiming = false;
    }
}

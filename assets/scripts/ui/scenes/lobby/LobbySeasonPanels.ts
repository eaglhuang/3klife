/**
 * LobbyScene season-panel logic (split step 3): TodayThree card, Year1 goals, YearEnd ceremony.
 * Moved from LobbyScene.ts; behavior-neutral. State fields and @property stay on LobbyScene and are
 * reached through LobbySeasonPanelsContext (replaces `this`). LobbyScene keeps one-line delegating stubs.
 */
import { assetManager, AudioClip, Color, Label, LabelOutline, Node, tween, UITransform, Widget } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { lobbyActionLock, type LobbyActionLock } from '../../../core/systems/OfficerFeatureUnlocks';
import { year1StripMetrics, year1StripTop } from '../../core/Year1StripLayout';
import { peekOrientation } from '../../core/OrientationManager';
import { buildYear1StripWire } from '../../../core/systems/Year1ProgressHint';
import { lobbyActionName, type LobbyActionId } from '../../core/LobbyCityHubController';
import { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { YearEndCeremonyPanel } from '../../components/YearEndCeremonyPanel';
import { openYearEndPages } from '../../coreux/YearEndPages';
import type { YearEndSource } from '../../coreux/YearEndModel';
import { buildYearEndCeremonyResult } from '../../../core/systems/YearEndCeremonyRuntime';
import { pickCeremonyCrowd, type CeremonyCrowdConfig } from '../../../core/systems/YearEndCeremonyCrowd';
import { buildFameBoard, type CeremonyBoard } from '../../../core/systems/YearEndCeremonyPodium';
import { claimYearEndRewards } from '../../../core/systems/YearEndCeremonyReward';
import { Year1GoalsPanel } from '../../components/Year1GoalsPanel';
import { TodayThreeTasksCard } from '../../components/TodayThreeTasksCard';
import { buildTodayThreeView } from '../../../core/systems/TodayThreeTasks';
import { Year1GoalsController, type Year1GoalsSessionPort } from '../../core/Year1GoalsController';
import { claimYear1GoalReward } from '../../../core/systems/Year1GoalsReward';
import type { YearEndRankingResult } from '../../../core/systems/YearEndRankingService';
import ceremonyRankingConfig from '../../../../resources/data/master/year-end-ranking-config.json';
import ceremonyCrowdConfig from '../../../../resources/data/master/ceremony-crowd-lines.json';
import { swornBrothersOf } from '../../../core/systems/SwornPact';
import { buildYearEndHonorRecord } from '../../../core/systems/HonorWallModel';
import { AnnualRankingManager } from '../../../core/systems/annual_ranking/AnnualRankingManager';
import { loadGeneralNameTagStyle } from '../../components/GeneralNameTag';
import type { ScreenButtonBinding } from './LobbyConstants';
import { withYear1ZhFallback } from '../../../core/systems/Year1I18nFallback';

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
    year1Strip: Node | null;
    year1StripLabel: Label | null;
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
        host.setParent(ctx.node);
    }
    const card = host.getComponent(TodayThreeTasksCard) ?? host.addComponent(TodayThreeTasksCard);
    card.mount(ctx.panelT, {
        onItem: (target) => onTodayThreeItem(ctx, target),
        onToggle: (collapsed) => { services().session.setTodayThreeCollapsed(collapsed); refreshTodayThree(ctx); },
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
    if (ctx.isOpeningInProgress() || session.openingPhase !== null) card.node.active = false;
    keepTodayThreeOnTop(ctx);
}

/**
 * 小卡在大廳節點的排序要在後掛的面板（紅顏展示、開場面板、背景掛載的彈窗）之上，否則會被蓋住看不到（PROG-2-10752 實拍）。
 * 只在小卡顯示時才拉到最上層。
 */
export function keepTodayThreeOnTop(ctx: LobbySeasonPanelsContext): void {
    const card = ctx.todayThreeCard;
    if (card?.isValid && card.node.active) ctx.bringNodeToFront(card.node);
}

/** 小卡項目點擊：推進一季只提示位置（下一季按鈕在大廳右下角，不替玩家代按）；其餘跳到對應大廳功能 */
export function onTodayThreeItem(ctx: LobbySeasonPanelsContext, target: string): void {
    if (target === 'season') {
        ctx.showToast(ctx.panelT('todayThree.hint.season'));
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
    const year1T = withYear1ZhFallback(ctx.panelT);
    panel.setServices(year1T, theme);
    const applyGoLabel = (): void => { host.binder.setTexts({ btnY1NextLabel: year1T('year1.panel.go') }); };
    applyGoLabel();
    const sessionPort: Year1GoalsSessionPort = {
        get year1Goals() { return services().session.year1Goals; },
        get currentYear() { return services().session.gameTime.currentYear; },
        markYear1GoalClaimed: (goalId) => services().session.markYear1GoalClaimed(goalId),
        excludeFromYearSilverIncome: (amount) => services().session.excludeFromYearSilverIncome(amount),
    };
    ctx.year1Goals = new Year1GoalsController({
        session: sessionPort,
        claim: (goal, kind) => claimYear1GoalReward(services().api, goal, kind),
        t: year1T,
        toast: (message) => ctx.queueYear1Toast(message),
    });
    ctx.year1Panel = panel;
    ensureYear1Strip(ctx, host.node);
    const refresh = (): void => { applyGoLabel(); void ctx.settleYear1Goals(); };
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

export function ensureYear1Strip(ctx: LobbySeasonPanelsContext, parent: Node): void {
    if (ctx.year1Strip?.isValid) return;
    const node = new Node('Year1ProgressStrip');
    node.layer = parent.layer;
    node.addComponent(UITransform);
    // 方向切換走重載大廳（做法 C），節點只在載入時建一次，所以建立當下取方向即可
    const stripOrient = peekOrientation();
    const stripM = year1StripMetrics(stripOrient);
    const label = node.addComponent(Label);
    label.fontSize = stripM.fontSize;
    label.lineHeight = stripM.lineHeight;
    label.color = new Color().fromHEX('#FFF4D6');
    const outline = node.addComponent(LabelOutline);
    outline.color = Color.BLACK;
    outline.width = 2;
    // 條寬固定、文字縮放塞進去；位置貼在進度卡正下方（Year1StripLayout，避開頂列與進度卡）
    node.getComponent(UITransform)!.setContentSize(stripM.width, stripM.height);
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    const widget = node.addComponent(Widget);
    widget.isAlignTop = true;
    widget.isAbsoluteTop = true;
    widget.top = year1StripTop(stripOrient);
    widget.isAlignHorizontalCenter = true;
    widget.isAbsoluteHorizontalCenter = false;
    widget.horizontalCenter = 0;
    node.on(Node.EventType.TOUCH_END, () => { runYear1GoalsNext(ctx); });
    parent.addChild(node);
    ctx.year1Strip = node;
    ctx.year1StripLabel = label;
}

/** 依 Year1ProgressHint 的接線決策更新精簡條；隱藏時只關顯示 */
export function refreshYear1Strip(ctx: LobbySeasonPanelsContext): void {
    const strip = ctx.year1Strip;
    const goals = ctx.year1Goals;
    if (!strip?.isValid || !goals) return;
    const hint = goals.getProgressHint();
    const wire = buildYear1StripWire(hint, hint.nextNameKey ? withYear1ZhFallback(ctx.panelT)(hint.nextNameKey) : '');
    strip.active = wire.textKey !== null;
    if (wire.textKey && ctx.year1StripLabel) {
        ctx.year1StripLabel.string = withYear1ZhFallback(ctx.panelT)(wire.textKey, ...wire.textParams.map((value) => String(value)));
    }
}

/** 「下一步」按鈕與精簡條點擊共用：未解鎖只給提示，已解鎖就開對應功能 */
export function runYear1GoalsNext(ctx: LobbySeasonPanelsContext): void {
    const action = ctx.year1Goals?.getView().nextAction as LobbyActionId | null | undefined;
    if (!action) return;
    const session = services().session;
    const lock = lobbyActionLock(action, session.officerState.currentTier);
    if (lock.locked) {
        ctx.showLockReason(action, lock);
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

/** 有待播年份就開典禮；回傳是否真的開了。第 1 次看不給跳過，播完（或跳過）才記下「已看過」存檔 */
export function openYearEndCeremony(ctx: LobbySeasonPanelsContext): boolean {
    const host = ctx.ceremonyHost;
    const panel = ctx.ceremonyPanel;
    const year = ctx.pendingCeremonyYear;
    if (!host || !panel || year <= 0) return false;
    ctx.pendingCeremonyYear = 0;
    const session = services().session;
    const { scoreInput, context } = session.yearEndScoreInputs();
    const result = buildYearEndCeremonyResult(year, scoreInput, ctx.panelT('ui.ceremony.house'), context);
    // 首年目標（PROG-2-10062）：先用本年名次結算「金榜題名」，再判新手滿貫；只多一行賀詞，不動榜單分數與名次
    session.recordYear1Sprint(year, result.playerRank);
    if (ctx.year1Goals?.isGrandSlam(year)) result.newbieGrandSlam = true;
    ctx.ceremonyResult = result;
    const playerScore = result.standings.find((entry) => entry.isPlayer)?.score ?? 0;
    void session.recordYearEndCeremonyScore(year, playerScore).catch(() => undefined);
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
    const pages = yearEndPagesSource(year);
    panel.setOnFinished(() => {
        void session.archiveYearEndHonor(buildYearEndHonorRecord(year, result.standings)).catch(() => undefined);
        void session.settleAnnualRankingYear(year).catch(() => undefined).then(() => session.markYearEndCeremonySeen()).catch(() => undefined);
        // 回顧與怪怪獎蓋在典禮上面，看完或跳過就露出「收下賞賜」（PROG-2-12406）
        openYearEndPages(ctx.node, { source: pages, roll: Math.random(), lookup: ctx.panelT, bringToFront: (node) => ctx.bringNodeToFront(node) });
    });
    panel.setPortraits({
        npc: Object.fromEntries(ceremonyRankingConfig.npcFillPool.map((npc) => [npc.id, npc.portraitId])),
        player: session.resolveLeadGeneralId(session.roster[0]?.id ?? ''),
    });
    panel.setFameBoards(buildCeremonyFameBoards(ctx, year));
    panel.bindRankingResult(result, session.yearEndCeremonySeen);
    // 典禮期間把提示（例如 SR 升星）先收著，典禮收掉後再播，免得蓋住頒獎畫面
    services().event.emit('TOAST_SUPPRESS', { on: true });
    host.node.active = true;
    ctx.bringNodeToFront(host.node);
    return true;
}

/** 典禮三頁要的資料：典禮一收尾帳本就歸零，所以開場時先把數字抄下來 */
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
        const outcome = await claimYearEndRewards(services().api, result, () => services().session.save());
        if (!outcome.ok) {
            panel.showClaimMessage(ctx.panelT('ui.ceremony.claim_failed'));
            return;
        }
        services().session.excludeFromYearSilverIncome(outcome.silver);
        panel.showClaimMessage(outcome.alreadyClaimed
            ? ctx.panelT('ui.ceremony.claimed_again')
            : ctx.panelT('ui.ceremony.claimed', String(outcome.silver), String(outcome.silverBalance ?? ''), String(outcome.gems)));
        ctx.ceremonyResult = null;
        tween(ctx.ceremonyHost!.node).delay(1.6).call(() => closeYearEndCeremony(ctx)).start();
    } finally {
        ctx.ceremonyClaiming = false;
    }
}

/**
 * LobbyScene season popups (split step 4): season event popup, season chronicle popup + mailbox digest, season pass.
 * Moved from LobbyScene.ts; behavior-neutral. State fields stay on LobbyScene and are reached through
 * LobbySeasonPopupsContext (replaces `this`). LobbyScene keeps one-line delegating stubs.
 */
import { lobbyPopupBudget } from '../../../core/systems/LobbyAutoPopupBudget';
import { rebuildOnRotate } from '../../core/OrientationSceneReload';
import { Node, UITransform, Widget } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import type { LocalGachaService } from '../../../core/services/LocalGachaService';
import { ITEM_WOOD } from '../../../core/systems/ItemDef';
import { cityEncounterDef, type ChronicleTrigger } from '../../../core/systems/SeasonChronicle';
import { isReturnFromBattle } from '../../../core/systems/PostBattleQuietGate';
import { buildChronicleDigestNote, buildMissionDigestNote, planSeasonAdvanceFlow, type SeasonDigestNote } from '../../../core/systems/SeasonDigest';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { SeasonEventPopupController } from '../../core/SeasonEventPopupController';
import { seasonEventModalModel } from '../../core/SeasonEventModalModel';
import type { SeasonEventModalHost } from '../../core/SeasonEventModalHost';
import { canShowSeasonChronicle, SeasonChroniclePopupController } from '../../core/SeasonChroniclePopupController';
import { chronicleCardHeightFor } from '../../core/SeasonChronicleLayout';
import { peekOrientation } from '../../core/OrientationManager';
import { SeasonPassController } from '../../core/SeasonPassController';
import { digestText, SEASON_DIGEST_TOASTS } from '../../components/mind/SeasonDigestView';
import type { MindRequestPanel } from '../../components/mind/MindRequestPanel';
import { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { seasonClockOf, seasonText } from './LobbySceneHelpers';
import type { ScreenButtonBinding } from './LobbyConstants';
import type { LobbyEventModals } from './LobbyEventModals';
import { chronicleCarry, chronicleManual, shouldOpenDailyChronicle } from './LobbyChronicleCarry';

/** Narrow view of LobbyScene used by the season popups (host mounting, refresh hooks, state slots). */
export interface LobbySeasonPopupsContext {
    /** 有別的窗開著就排隊（回 true），之後補開；manual＝玩家手動開的，不必等自動窗序列 */
    holdWindow?(id: string, open: () => void, manual?: boolean): boolean;
    /** Gold wallet accessors; the currency API calls stay in LobbyScene so the api-bypass ratchet counts do not move between files. */
    readonly goldWallet: { gold(): number; spendGold(amount: number): ReturnType<LocalGachaService['spendCurrency']> };
    readonly sessionEventUnsubscribers: Array<() => void>;
    /** 這次進大廳是轉向重載：不重播進場彈窗 */
    readonly skipEntryPopups?: boolean;
    readonly childGrowthPopup: { refreshAvailability(): unknown } | null;
    readonly mindPanel: MindRequestPanel | null;
    readonly openingUiReady: boolean;
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    refreshDomestic(): void;
    refreshLobbyHallTopbar(): void;
    bringNodeToFront(node: import('cc').Node): void;
    isOpeningInProgress(): boolean;
    showNotOpenYet(): void;
    seasonEventPopup: SeasonEventPopupController<SeasonEventModalHost> | null;
    readonly eventModals: LobbyEventModals;
    seasonChroniclePopup: SeasonChroniclePopupController<UIScreenPreviewHost> | null;
    seasonPassPanel: SeasonPassController<UIScreenPreviewHost> | null;
}

/** 換季武將性格事件彈窗（LOOP-01，PROG-2-2201）：手動換季、快進結束與讀檔後對齊本季待回應事件 */
export async function mountSeasonEventPopup(ctx: LobbySeasonPopupsContext): Promise<void> {
    const wallet = ctx.goldWallet;
    const popup: SeasonEventPopupController<SeasonEventModalHost> = new SeasonEventPopupController<SeasonEventModalHost>({
        mountHost: async () => ctx.eventModals.seasonEventHost((optionIndex) => popup.respond(optionIndex)),
        apply: (host, view) => {
            const instance = services().session.pendingSeasonEvent;
            if (instance) host.render(seasonEventModalModel(instance, view, (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)));
        },
        next: () => services().session.pendingSeasonEvent,
        resolve: async (optionIndex) => {
            const result = await services().session.resolveSeasonEvent(optionIndex, {
                gold: () => wallet.gold(),
                spendGold: (amount) => wallet.spendGold(amount),
            });
            if (result.ok) { ctx.refreshDomestic(); ctx.refreshLobbyHallTopbar(); }
            return result;
        },
        toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 3 }); },
        lookup: (key, ...args) => services().i18n.t(key, ...args),
    });
    await popup.mount();
    ctx.seasonEventPopup = popup;
    rebuildOnRotate(popup.host, () => { popup.tryOpen(); });
    ctx.sessionEventUnsubscribers.push(services().event.on(GAME_SESSION_EVENTS.Loaded, () => { syncSeasonEventPopup(ctx); }));
    ctx.sessionEventUnsubscribers.push(services().i18n.onLocaleChanged(() => { if (popup.host?.node.active) popup.tryOpen(); }));
    syncSeasonEventPopup(ctx);
}

export function syncSeasonEventPopup(ctx: LobbySeasonPopupsContext): void {
    ctx.mindPanel?.refresh();
    // The modal queue opens it and puts it on top when its turn comes
    const event = services().session.pendingSeasonEvent;
    // 過季就沒了、又要玩家決定：一定出，照算名額
    if (event) lobbyPopupBudget.force('seasonEvent');
    ctx.seasonEventPopup?.tryOpen();
}

/**
 * 三國季報彈窗（LOOP-03，PROG-2-2203）：只在換季與換日首登時自動開；戰後回大廳同一天再進場不開（規格 §三-2）。
 * 掛在性格事件彈窗之前，兩者同時開時性格事件在上層。
 */
export async function mountSeasonChroniclePopup(ctx: LobbySeasonPopupsContext): Promise<void> {
    const wallet = ctx.goldWallet;
    const popup: SeasonChroniclePopupController<UIScreenPreviewHost> = new SeasonChroniclePopupController<UIScreenPreviewHost>({
        mountHost: (bindings) => ctx.mountPreviewScreenHost('SeasonChronicleHost', 'season-chronicle-screen', bindings),
        // 自動開與稍後補開都走這裡：別的窗開著就排隊（已開著的季報不收掉）
        canOpen: () => canShowSeasonChronicle({
            openingUiReady: ctx.openingUiReady,
            openingInProgress: ctx.isOpeningInProgress(),
            onboarding: services().session.onboarding,
            openingLetter: services().session.openingLetter,
        }) && (popup.isOpen || !ctx.holdWindow?.('chronicle', () => { popup.refreshAvailability(); }, chronicleManual.pending)),
        onOpened: (host) => ctx.bringNodeToFront(host.node),
        onClosed: () => { void ctx.childGrowthPopup?.refreshAvailability(); },
        apply: (host, view) => {
            if (!host.binder) return;
            applyFlowView(host.binder, view);
            resizeChronicleCard(host.binder.getNode('chronicleCard'), chronicleCardHeightFor(peekOrientation() === 'portrait', view.actives.encounterBox, view.cardHeight));
        },
        state: () => services().session.seasonChronicle,
        archive: () => services().session.chronicleArchive,
        seasonLabel: (season) => seasonText(seasonClockOf(services().session.gameTime, season)),
        stock: () => ({ gold: wallet.gold(), food: services().session.military.food, wood: services().session.itemCount(ITEM_WOOD) }),
        markRead: () => { chronicleCarry.pending = false; chronicleManual.pending = false; void services().session.markSeasonChronicleRead().catch(() => undefined); ctx.refreshDomestic(); },
        resolve: async (optionIndex) => {
            const result = await services().session.resolveCityEncounter(optionIndex, {
                gold: () => wallet.gold(),
                spendGold: (amount) => wallet.spendGold(amount),
            });
            if (result.ok) { ctx.refreshDomestic(); ctx.refreshLobbyHallTopbar(); }
            return result;
        },
        toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 3 }); },
    });
    await popup.mount();
    ctx.seasonChroniclePopup = popup;
    rebuildOnRotate(popup.host, () => { popup.rerender(); });
    // 轉向重載不重播進場彈窗，但還沒打開過的季報要補開
    const session = services().session;
    if (shouldOpenDailyChronicle({ newDay: session.loginStartedNewDay, rotated: ctx.skipEntryPopups === true, carried: chronicleCarry.pending, unread: session.seasonChronicleUnread })) openSeasonChronicle(ctx, 'daily-first-login');
}

export function openSeasonChronicle(ctx: LobbySeasonPopupsContext, trigger: ChronicleTrigger): void {
    const popup = ctx.seasonChroniclePopup;
    if (!popup?.host || !services().session.chronicleShouldOpen(trigger)) return;
    // 戰後首次回大廳靜默閘：日常首登的季報收進信箱，不在戰後疊彈窗（換季當下的季報照舊彈）
    if (trigger === 'daily-first-login' && isReturnFromBattle()) {
        fileSeasonDigest(ctx, null);
        return;
    }
    // 首年前 2 季不彈季報：改收進信箱（紅點），玩家想看再從信箱點「去看看」（PROG-2-10068）
    // 換季當下一律不自動開，改收進信箱
    if (trigger === 'season-advance' || !planSeasonAdvanceFlow(services().session.gameTime.totalSeasonsElapsed).openChronicle) {
        fileSeasonDigest(ctx, null);
        return;
    }
    if (!lobbyPopupBudget.take('chronicle')) { fileSeasonDigest(ctx, null); return; }
    chronicleCarry.pending = true;
    chronicleManual.pending = false;
    popup.open();
}

/** 這則紀要對應的市井奇遇是否還能抉擇（只有本季季報可抉擇，往期已逝） */
export function digestEncounterOpen(ctx: LobbySeasonPopupsContext, note: SeasonDigestNote): boolean {
    const chronicle = services().session.seasonChronicle;
    return note.kind === 'chronicle' && chronicle.season === note.season && chronicle.encounterId !== null && chronicle.encounterChoice === null;
}

/** 信箱「去看看」：收起信箱、開三國季報（可抉擇奇遇）；看過就算已讀 */
export function openChronicleFromDigest(ctx: LobbySeasonPopupsContext, id: string): void {
    const popup = ctx.seasonChroniclePopup;
    if (!popup?.host) return;
    services().session.markSeasonDigestRead(id);
    ctx.mindPanel?.close();
    chronicleManual.pending = true;
    popup.open();
}

/**
 * 把純資訊報表（任務回報、三國季報／市井奇遇）寫進信箱紀要（PROG-2-10068）。
 * 只寫純資訊的；需要玩家選擇的性格事件、血統里程碑照舊彈窗，不經這裡。有新增才提示一次。
 */
export function fileSeasonDigest(ctx: LobbySeasonPopupsContext, missionReport: { settled: number; succeeded: number; lines: readonly string[] } | null | undefined): void {
    const session = services().session;
    const season = session.gameTime.totalSeasonsElapsed;
    const chronicle = session.seasonChronicle;
    const def = cityEncounterDef(chronicle.encounterId);
    const notes = [
        buildMissionDigestNote(season, missionReport),
        buildChronicleDigestNote(season, { season: chronicle.season, trend: chronicle.trend, encounterTitle: def?.title, encounterDesc: def?.desc }),
    ].filter((n): n is SeasonDigestNote => n !== null);
    if (session.fileSeasonDigest(notes) === 0) return;
    void session.save().catch(() => undefined);
    ctx.mindPanel?.refresh();
    services().event.emit('SHOW_TOAST', { message: digestText((key, ...args) => services().i18n.t(key, ...args), (missionReport?.settled ? SEASON_DIGEST_TOASTS.withMission : SEASON_DIGEST_TOASTS.report)), duration: 4, lobby: true });
}

/** 季度通行證面板（ECO-13 Mock，PROG-2-2197） */
export async function mountSeasonPass(ctx: LobbySeasonPopupsContext): Promise<void> {
    const panel = new SeasonPassController<UIScreenPreviewHost>({
        mountHost: (bindings) => ctx.mountPreviewScreenHost('SeasonPassHost', 'season-pass-screen', bindings),
        apply: (host, view) => { if (host.binder) applyFlowView(host.binder, view); },
        state: () => services().session.seasonPass,
        levelUp: () => services().session.mockSeasonPassLevelUp(),
        unlockPremium: () => services().session.mockUnlockSeasonPassPremium(),
        claimAll: () => services().session.claimAllSeasonPass(),
        toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); },
    });
    await panel.mount();
    ctx.seasonPassPanel = panel;
}

export function openSeasonPass(ctx: LobbySeasonPopupsContext): void {
    const panel = ctx.seasonPassPanel;
    if (!panel?.host) { ctx.showNotOpenYet(); return; }
    panel.setOpen(true);
    ctx.bringNodeToFront(panel.host.node);
}

/** 改卡片高度後重新對齊卡片與子節點（子節點多半貼上緣） */
function resizeChronicleCard(card: Node | null, height: number): void {
    const transform = card?.getComponent(UITransform);
    if (!card || !transform || transform.height === height) return;
    transform.setContentSize(transform.width, height);
    card.getComponent(Widget)?.updateAlignment();
    for (const child of card.children) child.getComponent(Widget)?.updateAlignment();
}

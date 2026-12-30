/**
 * LobbyScene season HUD and season report panel (split step 5): HUD + treasury status mount/refresh, season report
 * panel mount, and its managed-UI controller. Moved from LobbyScene.ts; behavior-neutral. State fields stay on
 * LobbyScene and are reached through LobbySeasonHudContext (replaces `this`). LobbyScene keeps one-line delegating stubs.
 */
import { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import type { IUIManagedController } from '../../../shared/interfaces/IUIInterfaces';
import { SeasonReportComposite, type SeasonReportOpenPayload } from '../../components/SeasonReportComposite';
import { SeasonHudController } from '../../core/SeasonHudController';
import { TreasuryStatusController } from '../../core/TreasuryStatusController';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import type { ScreenButtonBinding } from './LobbyConstants';

/** Narrow view of LobbyScene used by the season HUD and season report panel. */
export interface LobbySeasonHudContext {
    readonly node: Node;
    readonly sessionEventUnsubscribers: Array<() => void>;
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    onClickAdvanceSeason(): Promise<void>;
    refreshCityHub(): void;
    ensureWidget(node: Node | null | undefined): void;
    seasonHud: SeasonHudController<UIScreenPreviewHost> | null;
    treasuryStatus: TreasuryStatusController | null;
    seasonReportPanel: SeasonReportComposite | null;
}

/** 季度 HUD：以 UCUF JSON（lobby-season-hud-screen）執行期組裝，顯示「第 N 年 M 季」與推進入口 */
export async function mountSeasonHud(ctx: LobbySeasonHudContext): Promise<void> {
    ctx.seasonHud = new SeasonHudController<UIScreenPreviewHost>({
        mountHost: (bindings) => ctx.mountPreviewScreenHost('SeasonHudHost', 'lobby-season-hud-screen', bindings),
        gameTime: () => services().session.gameTime,
        countdown: () => services().session.countdown,
        now: () => Date.now(),
        lookup: (key: string, ...args: string[]): string => services().i18n.t(key, ...args),
        onAdvance: () => { void ctx.onClickAdvanceSeason(); },
        afterRefresh: () => ctx.refreshCityHub(),
    });
    await ctx.seasonHud.mount();
    ctx.treasuryStatus = new TreasuryStatusController(ctx.node);
    await ctx.treasuryStatus.mount();

    const refresh = (): void => { refreshSeasonHud(ctx); };
    const event = services().event;
    ctx.sessionEventUnsubscribers.push(
        event.on(GAME_SESSION_EVENTS.SeasonAdvanced, refresh),
        event.on(GAME_SESSION_EVENTS.CountdownChanged, refresh),
        event.on(GAME_SESSION_EVENTS.Loaded, refresh),
    );
}

export function refreshSeasonHud(ctx: LobbySeasonHudContext): void {
    ctx.seasonHud?.refresh();
    ctx.treasuryStatus?.refresh();
}

export async function mountSeasonReportPanel(ctx: LobbySeasonHudContext): Promise<void> {
    const panelNode = ctx.node.getChildByName('SeasonReportComposite') ?? new Node('SeasonReportComposite');
    panelNode.layer = ctx.node.layer;
    if (!panelNode.parent) {
        panelNode.parent = ctx.node;
    }

    ctx.ensureWidget(panelNode);
    panelNode.setSiblingIndex(ctx.node.children.length - 1);

    ctx.seasonReportPanel = panelNode.getComponent(SeasonReportComposite) ?? panelNode.addComponent(SeasonReportComposite);
    panelNode.active = false;
}

export function createSeasonReportController(ctx: LobbySeasonHudContext): IUIManagedController {
    if (!ctx.seasonReportPanel) {
        throw new Error('[LobbyScene] SeasonReportComposite cannot be registered before mount');
    }

    return {
        node: ctx.seasonReportPanel.node,
        show: async (payload?: unknown) => {
            const panel = ctx.seasonReportPanel;
            if (!panel) throw new Error('[LobbyScene] SeasonReportComposite 尚未掛載或已卸載，無法開啟季報');
            await panel.show(payload as SeasonReportOpenPayload | undefined);
        },
        hide: () => {
            ctx.seasonReportPanel!.hide();
        },
    };
}

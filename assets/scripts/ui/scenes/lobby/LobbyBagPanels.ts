/**
 * LobbyScene split step 5 (Shop group, batch 2): ItemBag and DuplicatePull popup panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyBagContext.
 * LobbyScene keeps delegating methods with the original names; the general picker stays in the scene.
 */
import type { Node } from 'cc';
import { dropSpriteBorrow } from '../../core/AvatarBorrows';
import { services } from '../../../core/managers/ServiceLoader';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { buildDupPopupAliases } from '../../core/GachaResultCardTheme';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { DuplicatePullPopupController, type DuplicatePullChoice, type DuplicatePullEntry, type DuplicatePullQuips, type DuplicatePullRoute } from '../../core/DuplicatePullPopupController';
import type { PortraitFrameSpec } from '../../core/PortraitFrameFit';
import { DUPLICATE_HERO_PORTRAIT_SPEC, type ScreenButtonBinding } from './LobbyConstants';

/** What the Bag panels need from the scene (implemented by LobbyScene). */
export interface LobbyBagContext {
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    showNotOpenYet(): void;
    applyFramePortraits(
        binder: NonNullable<UIScreenPreviewHost['binder']>,
        prefix: string,
        keys: readonly string[],
        nodeIds?: (i: number) => readonly [mask: string, portrait: string],
        spec?: PortraitFrameSpec,
        fillSilhouette?: boolean,
    ): void;
}

export class LobbyBagPanels {
    private duplicatePullHost: UIScreenPreviewHost | null = null;
    private readonly _duplicatePull = new DuplicatePullPopupController();

    constructor(private readonly ctx: LobbyBagContext) {}

    /** DUP-01: duplicate pull popup (rebirth / infusion). Choice logic lives in DuplicatePullPopupController. */
    async mountDuplicatePullPopup(): Promise<void> {
        const choose = (route: DuplicatePullRoute): void => {
            if (this._duplicatePull.choose(route)) this.closeDuplicatePullPopup();
            else this.refreshDuplicatePullPopup();
        };
        void services().resource.loadJson<DuplicatePullQuips>('data/duplicate-pull-quips', { tags: ['LobbyScene'] })
            .then((quips) => this._duplicatePull.setQuips(quips)).catch(() => undefined);
        this.duplicatePullHost = await this.ctx.mountPreviewScreenHost('DuplicatePullPopupHost', 'duplicate-pull-popup-screen', [
            { buttonId: 'btnDupRebirth', handler: () => { choose('rebirth'); } },
            { buttonId: 'btnDupInfusion', handler: () => { choose('infusion'); } },
            { buttonId: 'btnDupStarUp', handler: () => { choose('starUp'); } },
            { buttonId: 'btnDupBatchDefault', handler: () => { this._duplicatePull.toggleBatchDefault(); this.refreshDuplicatePullPopup(); } },
        ]);
    }

    /** DUP-01: ask the player to route each duplicate pull; resolves with one choice per entry. */
    askDuplicatePullRoutes(entries: DuplicatePullEntry[]): Promise<DuplicatePullChoice[]> {
        // 視窗可能還沒掛（大廳出現後才背景掛）：先掛好再問，不能直接取消讓玩家選不到
        if (!this.duplicatePullHost) return this.ensureDuplicatePullPopup().catch(() => undefined).then(() => this._askDuplicatePull(entries));
        return this._askDuplicatePull(entries);
    }

    private _mountingDuplicatePull: Promise<void> | null = null;

    /** 掛一次就好；背景掛載與玩家觸發同時到也只建一個。掛失敗下次再試 */
    ensureDuplicatePullPopup(): Promise<void> {
        if (this.duplicatePullHost) return Promise.resolve();
        this._mountingDuplicatePull ??= this.mountDuplicatePullPopup().finally(() => { this._mountingDuplicatePull = null; });
        return this._mountingDuplicatePull;
    }

    private _askDuplicatePull(entries: DuplicatePullEntry[]): Promise<DuplicatePullChoice[]> {
        const result = this._duplicatePull.ask(entries);
        const host = this.duplicatePullHost;
        if (!host) {
            this._duplicatePull.cancel();
        } else if (this._duplicatePull.isOpen()) {
            host.node.active = true;
            this.ctx.bringNodeToFront(host.node);
            this.refreshDuplicatePullPopup();
        }
        return result;
    }

    private refreshDuplicatePullPopup(): void {
        const host = this.duplicatePullHost;
        const binder = host?.binder;
        if (!host || !binder) return;
        const view = this._duplicatePull.getView();
        applyFlowView(binder, view);
        // 左側稀有度徽章、立繪外框、徽章字色照稀有度色票（與十連結果卡同一套，PROG-2-9810）
        void host.restyleWithSlots(buildDupPopupAliases(view.texts.dupRarity));
        // 左側重逢名將立繪：沿用六框的頭頂對齊；沒立繪時 _applyFramePortraits 會退成剪影頭像
        if (view.portraitKey) this.ctx.applyFramePortraits(binder, 'dupHero', [view.portraitKey], () => ['dupHeroMask', 'dupHeroPortrait'], DUPLICATE_HERO_PORTRAIT_SPEC, true);
    }

    private closeDuplicatePullPopup(): void {
        if (this.duplicatePullHost) {
            this.duplicatePullHost.node.active = false;
        }
        dropSpriteBorrow(this.duplicatePullHost?.binder?.getSprite('dupHeroPortrait'));
    }
}

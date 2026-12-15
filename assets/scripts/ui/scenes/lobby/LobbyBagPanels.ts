/**
 * LobbyScene split step 5 (Shop group, batch 2): ItemBag and DuplicatePull popup panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyBagContext.
 * LobbyScene keeps delegating methods with the original names; the general picker stays in the scene.
 */
import type { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { ITEM_LONGEVITY_PILL } from '../../../core/systems/ItemDef';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { buildDupPopupAliases } from '../../core/GachaResultCardTheme';
import { LongevityPillController } from '../../core/LongevityPillController';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { BAG_CATEGORY_TABS, BAG_ROW_SLOTS, ItemBagController, type ItemBagGeneralTarget } from '../../core/ItemBagController';
import { DuplicatePullPopupController, type DuplicatePullChoice, type DuplicatePullEntry, type DuplicatePullQuips, type DuplicatePullRoute } from '../../core/DuplicatePullPopupController';
import type { PortraitFrameSpec } from '../../core/PortraitFrameFit';
import { DUPLICATE_HERO_PORTRAIT_SPEC, type ScreenButtonBinding } from './LobbyConstants';

/** What the Bag panels need from the scene (implemented by LobbyScene). */
export interface LobbyBagContext {
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    showNotOpenYet(): void;
    /** Opens the general list in picker mode (closes the bag first, reopens it after the pick). */
    pickGeneral(onPick: (target: ItemBagGeneralTarget) => void): void;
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
    itemBagHost: UIScreenPreviewHost | null = null;
    private _itemBag: ItemBagController | null = null;
    private duplicatePullHost: UIScreenPreviewHost | null = null;
    private readonly _duplicatePull = new DuplicatePullPopupController();

    constructor(private readonly ctx: LobbyBagContext) {}

    /** 道具背包（ITM-10）：大廳內政區的「背包」入口；隱藏掛載，對外提供 openItemBag()。 */
    async mountItemBag(): Promise<void> {
        this._itemBag = new ItemBagController({
            inventory: () => services().session.inventory,
            acquisitionLog: () => services().session.itemAcquisitionLog,
            useItem: (itemId, nowMs) => services().session.useItem(itemId, nowMs),
            now: () => Date.now(),
            generalTargetUses: {
                [ITEM_LONGEVITY_PILL]: (target) => new LongevityPillController({ session: services().session }).use(target.id, target.name),
            },
            pickGeneral: (onPick) => { this.ctx.pickGeneral(onPick); },
        });
        const rowBindings = Array.from({ length: BAG_ROW_SLOTS }, (_, index) => ({
            buttonId: `btnBagRow${index}`,
            handler: () => { this._itemBag?.select(index); this.refreshItemBag(); },
        }));
        const categoryTabBindings = BAG_CATEGORY_TABS.map((_, index) => ({
            buttonId: `btnBagTab${index}`,
            handler: () => { this._itemBag?.selectCategoryTab(index); this.refreshItemBag(); },
        }));
        this.itemBagHost = await this.ctx.mountPreviewScreenHost('ItemBagHost', 'item-bag-screen', [
            { buttonId: 'btnClose', handler: () => { this.closeItemBag(); } },
            { buttonId: 'btnBagUse', handler: () => { this._itemBag?.requestUse(); this.refreshItemBag(); } },
            { buttonId: 'btnBagCancel', handler: () => { this._itemBag?.cancelUse(); this.refreshItemBag(); } },
            { buttonId: 'btnBagConfirm', handler: () => { this.onConfirmItemBagUse(); } },
            { buttonId: 'btnBagPrevPage', handler: () => { this._itemBag?.turnPage(-1); this.refreshItemBag(); } },
            { buttonId: 'btnBagNextPage', handler: () => { this._itemBag?.turnPage(1); this.refreshItemBag(); } },
            ...rowBindings,
            ...categoryTabBindings,
        ]);
        this.itemBagHost.node.active = false;
    }

    openItemBag(): void {
        const host = this.itemBagHost;
        if (!host) {
            this.ctx.showNotOpenYet();
            return;
        }
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
        this.refreshItemBag();
    }

    closeItemBag(): void {
        if (this.itemBagHost) {
            this.itemBagHost.node.active = false;
        }
    }

    /** 確定使用：成功才存檔；失敗的提示已由 ItemBagController 寫入畫面。 */
    private onConfirmItemBagUse(): void {
        if (this._itemBag?.hasUseTarget) {
            void this._itemBag.confirmTargetUse().then(() => {
                void services().session.save().catch(() => undefined);
                this.refreshItemBag();
            });
            this.refreshItemBag();
            return;
        }
        const result = this._itemBag?.confirmUse();
        if (result?.ok) void services().session.save().catch(() => undefined);
        this.refreshItemBag();
    }

    private refreshItemBag(): void {
        const binder = this.itemBagHost?.binder;
        if (!binder || !this._itemBag) {
            return;
        }
        applyFlowView(binder, { enabled: {}, ...this._itemBag.getFlowView() });
    }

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
    }
}

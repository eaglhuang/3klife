/**
 * LobbyScene split step 3 (Records group, batch 2): RetireReview, SpiritCodex (+ card detail) and UltimateCodex panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyCodexContext.
 * LobbyScene keeps one-line delegating methods with the original names.
 */
import { UITransform, type Node } from 'cc';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import type { SpiritCard } from '../../../core/models/SpiritCard';
import { buildTallyCardCatalog } from '../../../core/config/TallyCardCatalog';
import { services } from '../../../core/managers/ServiceLoader';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { buildRetireReviewTexts, RETIRE_REVIEW_OPEN_EVENT, withRetireReviewFallback, type RetireReviewOpenPayload } from '../../core/RetireReviewController';
import { buildSpiritCodexTexts, spiritCodexDetailButtonStates, spiritRelicsNewestFirst, SPIRIT_CODEX_MAX_ROWS, withSpiritCodexFallback } from '../../core/SpiritCodexController';
import { withSpiritCardDetailFallback } from '../../core/SpiritCardDetailTexts';
import { SPIRIT_TALLY_DETAIL_SCREEN_ID } from '../../core/SpiritTallyDetailView';
import { linkedTallyOf, spiritTallyChainView, tallyCardDataOf } from '../../core/SpiritTallyChain';
import { peekOrientation } from '../../core/OrientationManager';
import { openSpiritDetailPortrait, type TallyDetailPortraitPage } from '../../components/TallyDetailPortraitPage';
import { UltimateCodexController } from '../../core/UltimateCodexController';
import type { ScreenButtonBinding } from './LobbyConstants';

/** What the Codex panels need from the scene (implemented by LobbyScene). */
export interface LobbyCodexContext {
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    showNotOpenYet(): void;
    generals(): GeneralConfig[];
    /** Registers a session event unsubscribe function to be called when the scene is destroyed. */
    addSessionUnsubscriber(unsubscribe: () => void): void;
}

export class LobbyCodexPanels {
    retireReviewHost: UIScreenPreviewHost | null = null;
    spiritCodexHost: UIScreenPreviewHost | null = null;
    spiritCardDetailHost: UIScreenPreviewHost | null = null;
    private _spiritPortrait: TallyDetailPortraitPage | null = null;
    private _ultimateCodex: UltimateCodexController<UIScreenPreviewHost> | null = null;
    /** 英靈圖鑑目前列出的卡（與列上「詳情」按鈕同序） */
    private _spiritCodexShown: SpiritCard[] = [];

    constructor(private readonly ctx: LobbyCodexContext) {}

    /**
     * 退役回顧面板：以 UCUF JSON（retire-review-screen）執行期組裝。退役成功後名冊發出開啟事件，
     * 這裡用退役前的武將快照組文字；文字組句在 RetireReviewController（純邏輯），這裡只綁按鈕、套 view。
     */
    async mountRetireReview(): Promise<void> {
        this.retireReviewHost = await this.ctx.mountPreviewScreenHost('RetireReviewHost', 'retire-review-screen', [
            { buttonId: 'btnCloseRetire', handler: () => { this.closeRetireReview(); } },
        ]);
        this.ctx.addSessionUnsubscriber(
            services().event.on(RETIRE_REVIEW_OPEN_EVENT, (payload?: unknown) => {
                const general = (payload as RetireReviewOpenPayload | undefined)?.general;
                if (general) {
                    this.openRetireReview(general);
                }
            }),
        );
    }

    openRetireReview(general: GeneralConfig): void {
        const host = this.retireReviewHost;
        const binder = host?.binder;
        if (!host || !binder) {
            return;
        }
        const lookup = withRetireReviewFallback((key, ...args) => services().i18n.t(key, ...args));
        applyFlowView(binder, { texts: buildRetireReviewTexts(general, lookup), actives: {}, enabled: {} });
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
    }

    closeRetireReview(): void {
        if (this.retireReviewHost) {
            this.retireReviewHost.node.active = false;
        }
    }

    /**
     * 英靈圖鑑（PROG-2-0803）：以 UCUF JSON（spirit-codex-screen）組裝，從季度 HUD 的「英靈」鈕開啟。
     * 英靈卡從歸檔層讀取（異步），列表文字在 SpiritCodexController（純邏輯）。
     */
    async mountSpiritCodex(): Promise<void> {
        const detailButtons: ScreenButtonBinding[] = Array.from({ length: SPIRIT_CODEX_MAX_ROWS }, (_, index) => ({
            buttonId: `btnSpiritDetail${index}`,
            handler: () => { this.openSpiritCardDetail(index); },
        }));
        this.spiritCodexHost = await this.ctx.mountPreviewScreenHost('SpiritCodexHost', 'spirit-codex-screen', [
            { buttonId: 'btnCloseSpiritCodex', handler: () => { this.closeSpiritCodex(); } },
            ...detailButtons,
        ]);
        this.spiritCardDetailHost = await this.ctx.mountPreviewScreenHost('SpiritCardDetailHost', SPIRIT_TALLY_DETAIL_SCREEN_ID, [
            { buttonId: 'btnCloseSpiritCardDetail', handler: () => { this.closeSpiritCardDetail(); } },
        ]);
    }

    async openSpiritCodex(): Promise<void> {
        const host = this.spiritCodexHost;
        const binder = host?.binder;
        if (!host || !binder) {
            this.ctx.showNotOpenYet();
            return;
        }
        const cards = (await services().legacy?.getArchiver().getAllSpiritCards()) ?? [];
        const lookup = withSpiritCodexFallback((key, ...args) => services().i18n.t(key, ...args));
        this._spiritCodexShown = spiritRelicsNewestFirst(cards).slice(0, SPIRIT_CODEX_MAX_ROWS);
        const { actives, enabled } = spiritCodexDetailButtonStates(this._spiritCodexShown.length);
        applyFlowView(binder, { texts: buildSpiritCodexTexts(cards, lookup), actives, enabled });
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
    }

    closeSpiritCodex(): void {
        if (this.spiritCodexHost) {
            this.spiritCodexHost.node.active = false;
        }
    }

    /** 英靈卡詳情（DUP-02）：從圖鑑列上的「詳情」按鈕開啟；血脈灌注按鈕只在正式英靈卡上可點 */
    openSpiritCardDetail(index: number): void {
        const host = this.spiritCardDetailHost;
        const binder = host?.binder;
        const card = this._spiritCodexShown[index];
        if (!host || !binder || !card) {
            return;
        }
        const lookup = withSpiritCardDetailFallback((key, ...args) => services().i18n.t(key, ...args));
        this._spiritPortrait?.close();
        if (peekOrientation() === 'portrait' && this._openSpiritPortrait(host.node, card, lookup)) return;
        // SPV-04: fill the tally / elite troop columns with the tally produced by the same general
        const view = spiritTallyChainView(card, Object.values(services().session.tallyCards), buildTallyCardCatalog().values(), lookup);
        applyFlowView(binder, { texts: view.texts, actives: {}, enabled: { btnInfuseSpiritCard: view.infuseEnabled } });
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
    }

    /** Portrait page lives under the host, so back / page switching still hide it with the host. */
    private _openSpiritPortrait(hostNode: Node, card: SpiritCard, lookup: (key: string, ...args: string[]) => string): boolean {
        const size = hostNode.parent?.getComponent(UITransform);
        if (!size) return false;
        const tally = linkedTallyOf(card.uid, Object.values(services().session.tallyCards));
        const data = tally ? tallyCardDataOf(tally, buildTallyCardCatalog().values()) : null;
        hostNode.active = true;
        this.ctx.bringNodeToFront(hostNode);
        this._spiritPortrait = openSpiritDetailPortrait(hostNode, { width: size.width, height: size.height }, card, data, lookup, () => {
            this._spiritPortrait = null;
            hostNode.active = false;
        });
        return true;
    }

    closeSpiritCardDetail(): void {
        if (this.spiritCardDetailHost) {
            this.spiritCardDetailHost.node.active = false;
        }
    }

    /** 奧義圖鑑（ULT-16）：列出已解鎖奧義，資料由 buildUltimateCodex 組出（純邏輯）；入口待定，目前只有開關方法。 */
    async mountUltimateCodex(): Promise<void> {
        this._ultimateCodex = new UltimateCodexController<UIScreenPreviewHost>({
            mountHost: (bindings) => this.ctx.mountPreviewScreenHost('UltimateCodexHost', 'ultimate-codex-screen', bindings),
            generals: () => this.ctx.generals(),
            lookup: (key: string, ...args: string[]): string => services().i18n.t(key, ...args),
            bringToFront: (host) => this.ctx.bringNodeToFront(host.node),
        });
        await this._ultimateCodex.mount();
    }

    openUltimateCodex(): void {
        if (!this._ultimateCodex) { this.ctx.showNotOpenYet(); return; }
        this._ultimateCodex.open();
    }

    closeUltimateCodex(): void {
        this._ultimateCodex?.close();
    }
}

/**
 * LobbyScene split step 2 (Records group, batch 1): GeneralVersionGallery, LobbyRankingBoard, HonorWall panels.
 * Method bodies were moved from LobbyScene.ts; `this._x` scene access goes through LobbyRecordsContext.
 * LobbyScene keeps one-line delegating methods with the original names.
 */
import { rebuildOnRotate } from '../../core/OrientationSceneReload';
import { dressPortraitPopup } from '../../core/PortraitPopupSkin';
import type { Node } from 'cc';
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import type { GeneralVersionRecord } from '../../../core/models/GeneralVersion';
import { services } from '../../../core/managers/ServiceLoader';
import { GALLERY_GROUP_SLOTS } from '../../../core/systems/GeneralVersionGallery';
import { migrateHonorWallSaveSlice } from '../../../core/systems/HonorWallModel';
import { AnnualRankingManager } from '../../../core/systems/annual_ranking/AnnualRankingManager';
import { LobbyRankingBoardView } from '../../../core/systems/annual_ranking/LobbyRankingBoardView';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { GeneralVersionGalleryController } from '../../core/GeneralVersionGalleryController';
import { HonorWallCollectionController } from '../../core/HonorWallCollectionController';
import { LobbyRankingBoardController, LOBBY_RANKING_ROWS } from '../../core/LobbyRankingBoardController';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import type { ScreenButtonBinding } from './LobbyConstants';

/** What the Records panels need from the scene (implemented by LobbyScene). */
export interface LobbyRecordsContext {
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    generals(): GeneralConfig[];
    showNotOpenYet(): void;
}

export class LobbyRecordsPanels {
    galleryHost: UIScreenPreviewHost | null = null;
    private readonly _gallery = new GeneralVersionGalleryController();
    private honorWallHost: UIScreenPreviewHost | null = null;
    private readonly _honorWall = new HonorWallCollectionController();
    private rankingBoardHost: UIScreenPreviewHost | null = null;
    private rankingBoard: LobbyRankingBoardController | null = null;

    constructor(private readonly ctx: LobbyRecordsContext) {}

    /**
     * 同名武將版本圖鑑（PROG-2-0708 cc 接線）：以 general-version-gallery-screen 組裝，
     * 狀態在 GeneralVersionGalleryController，這裡只綁按鈕與套 view。
     */
    async mountGeneralVersionGallery(): Promise<void> {
        const bindings = [{ buttonId: 'btnCloseGallery', handler: () => { this.closeGeneralVersionGallery(); } }];
        for (let i = 0; i < GALLERY_GROUP_SLOTS; i++) {
            bindings.push({ buttonId: `btnGroup_${i}`, handler: () => this.selectGalleryGroup(i) });
        }
        this.galleryHost = await this.ctx.mountPreviewScreenHost('GeneralVersionGalleryHost', 'general-version-gallery-screen', bindings);
        if (this.galleryHost) {
            this.galleryHost.node.active = false;
        }
        rebuildOnRotate(this.galleryHost, () => this.refreshGeneralVersionGallery());
    }

    /** 開啟圖鑑。版本表與已擁有集合由呼叫端傳入（正式版本資料由企劃提供後接來源）。 */
    openGeneralVersionGallery(table: GeneralVersionRecord[], owned: ReadonlySet<string>): void {
        const host = this.galleryHost;
        if (!host) { this.ctx.showNotOpenYet(); return; }
        this._gallery.open(table, owned);
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
        this.refreshGeneralVersionGallery();
    }

    selectGalleryGroup(index: number): void {
        const bloodlineId = this._gallery.getBloodlineIdAt(index);
        if (bloodlineId) {
            this._gallery.selectBloodline(bloodlineId);
            this.refreshGeneralVersionGallery();
        }
    }

    closeGeneralVersionGallery(): void {
        this._gallery.close();
        if (this.galleryHost) {
            this.galleryHost.node.active = false;
        }
    }

    refreshGeneralVersionGallery(): void {
        const binder = this.galleryHost?.binder;
        if (!binder) {
            return;
        }
        const view = this._gallery.getView();
        applyFlowView(binder, { texts: view.texts, actives: view.actives, enabled: {} });
    }

    async mountLobbyRankingBoard(): Promise<void> {
        const board = new LobbyRankingBoardController({
            view: new LobbyRankingBoardView(AnnualRankingManager.getInstance()),
            boardIds: () => AnnualRankingManager.getInstance().getActiveBoardConfigs().map((b) => b.boardId),
            candidateIds: () => this.ctx.generals().map((g) => g.id),
            playerGeneralIds: () => services().session.roster.map((g) => g.id),
            context: () => {
                const time = services().session.gameTime;
                const generals: Record<string, { generalId: string; name: string; isPlayerFaction: boolean }> = {};
                const roster = services().session.roster;
                for (const g of roster) generals[g.id] = { generalId: g.id, name: g.name, isPlayerFaction: true };
                for (const g of this.ctx.generals()) if (!generals[g.id]) generals[g.id] = { generalId: g.id, name: g.name, isPlayerFaction: false };
                return { year: time.currentYear, quarter: time.currentSeason, generals };
            },
            nameOf: (id) => this.ctx.generals().find((g) => g.id === id)?.name ?? services().session.roster.find((g) => g.id === id)?.name ?? id,
            // 風雲榜字串用具名佔位（{index}／{total}），i18n.t 只認 {0}，所以先取原字串再換具名佔位
            t: (key, params) => services().i18n.t(key).replace(/\{(\w+)\}/g, (whole, name: string) => (params && name in params ? String(params[name]) : whole)),
        });
        this.rankingBoard = board;
        this.rankingBoardHost = await this.ctx.mountPreviewScreenHost('LobbyRankingBoardHost', 'lobby-ranking-board-screen', [
            { buttonId: 'btnPrevBoard', handler: () => { board.prevBoard(); this.refreshRankingBoard(); } },
            { buttonId: 'btnNextBoard', handler: () => { board.nextBoard(); this.refreshRankingBoard(); } },
            { buttonId: 'btnClose', handler: () => this.closeRankingBoard() },
        ]);
        const host = this.rankingBoardHost;
        if (!host) return;
        host.node.active = false;
        const dress = (): void => { if (host.binder) dressPortraitPopup(host.binder, ['btnClose', 'btnPrevBoard', 'btnNextBoard']); };
        host.rebuildWhileHidden = true;
        rebuildOnRotate(host, () => { dress(); this.refreshRankingBoard(); });
        dress();
    }

    openRankingBoard(): void {
        const host = this.rankingBoardHost;
        if (!host || !this.rankingBoard) { this.ctx.showNotOpenYet(); return; }
        this.rankingBoard.reset();
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
        this.refreshRankingBoard();
    }

    closeRankingBoard(): void {
        if (this.rankingBoardHost) this.rankingBoardHost.node.active = false;
    }

    refreshRankingBoard(): void {
        const binder = this.rankingBoardHost?.binder;
        if (!binder || !this.rankingBoard) return;
        const view = this.rankingBoard.getFlowView();
        applyFlowView(binder, { texts: view.texts, actives: view.visible, enabled: view.enabled });
        // portrait rows sit on a plate (landscape rows do not): hide the plate with its empty row
        for (let i = 0; i < LOBBY_RANKING_ROWS; i++) {
            const plate = binder.getNode(`lrbRow${i}`)?.parent;
            if (plate?.name === `LrbRowPlate${i}`) plate.active = view.visible[`lrbRow${i}`] === true;
        }
    }

    /** 歷年榮譽牆 COL 分頁（PROG-2-10284）：以 honor-wall-panel-screen 組裝並對接共通存檔與獎勵徽章 */
    async mountHonorWall(): Promise<void> {
        const bindings = [{ buttonId: 'btnCloseHonorWall', handler: () => { this.closeHonorWall(); } }];
        this.honorWallHost = await this.ctx.mountPreviewScreenHost('HonorWallHost', 'honor-wall-panel-screen', bindings);
        if (this.honorWallHost) {
            this.honorWallHost.node.active = false;
        }
        rebuildOnRotate(this.honorWallHost, () => { this.refreshHonorWall(); });
    }

    openHonorWall(): void {
        const host = this.honorWallHost;
        if (!host) { this.ctx.showNotOpenYet(); return; }
        // session 沒有 saveSnapshot()（舊寫法一點榮譽牆就丟例外、畫面沒反應）：直接取榮譽牆切片與目前年份
        const session = services().session;
        const slice = migrateHonorWallSaveSlice(session.honorWallSlice());
        const currentYear = session.gameTime?.currentYear ?? 1;
        this._honorWall.open(slice, currentYear, (badgeId) => services().i18n.t(`ui.reward.badge.${badgeId}`));
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
        this.refreshHonorWall();
    }

    closeHonorWall(): void {
        this._honorWall.close();
        if (this.honorWallHost) {
            this.honorWallHost.node.active = false;
        }
    }

    refreshHonorWall(): void {
        const binder = this.honorWallHost?.binder;
        if (!binder) return;
        const view = this._honorWall.getView((key, ...args) => services().i18n.t(key, ...args));
        applyFlowView(binder, { texts: view.texts, actives: view.actives, enabled: {} });
    }
}

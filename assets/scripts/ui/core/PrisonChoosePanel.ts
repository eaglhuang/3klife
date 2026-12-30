// @spec-source → 使用者裁決 12/28：俘虜處置四種（勸降／關押／斬首／放走）
/**
 * PrisonChoosePanel — ?powFour=1 的監獄四選一畫面（prison-choose-screen）掛載與刷新
 *
 * 由 PrisonCellPanel.open() 在開關打開時轉過來，沿用它的依賴，大廳不必另外接線。
 * 規則與文字在 PrisonChooseController。宿主名稱沿用 PrisonCellHost，大廳既有的彈窗清單照舊認得。
 */
import type { PrisonCellHost, PrisonCellPanelDeps } from './PrisonCellPanel';
import { applyFlowView } from './NurtureFlowViewApplier';
import { PRISON_ACTIONS, PRISON_AVATAR_SLOTS, PrisonChooseController, type PrisonSlot } from './PrisonChooseController';

export const PRISON_CHOOSE_SCREEN_ID = 'prison-choose-screen';

export class PrisonChoosePanel<H extends PrisonCellHost = PrisonCellHost> {
    private readonly _controller: PrisonChooseController;
    private _host: H | null = null;

    constructor(private readonly _deps: PrisonCellPanelDeps<H>) {
        const session = _deps.session;
        this._controller = new PrisonChooseController({
            ..._deps,
            wallet: _deps.wallet ?? { gold: () => 0 },
            get territoryLevel(): number | undefined { return _deps.territoryLevel?.(); },
            persuadeRateOf: (uid) => session.imprisonedPersuadeRateOf?.(uid) ?? null,
            translateText: (key, fallback) => _deps.translate?.(key) || fallback,
        });
    }

    async open(): Promise<void> {
        if (!this._host) await this._mount();
        if (!this._host) return;
        this._controller.open();
        this._host.node.active = true;
        this._deps.bringToFront(this._host.node);
        this.refresh();
    }

    close(): void {
        if (this._host) this._host.node.active = false;
    }

    refresh(): void {
        const binder = this._host?.binder;
        if (!binder) return;
        const view = this._controller.getView();
        // 沒接錢包就不顯示黃金，免得寫成 0
        if (!this._deps.wallet) view.actives.prisonGold = false;
        applyFlowView(binder, view);
    }

    private async _mount(): Promise<void> {
        const c = this._controller;
        const bind = (buttonId: string, act: () => unknown): { buttonId: string; handler: () => void } => ({
            buttonId,
            handler: () => {
                // 灰掉的鈕不處理
                if (c.getView().enabled[buttonId] === false) return;
                void Promise.resolve(act())
                    .catch((error) => console.warn('[PrisonChoose] 處置失敗', error))
                    .then(() => this.refresh());
                this.refresh();
            },
        });
        const cap = (s: PrisonSlot): string => s.charAt(0).toUpperCase() + s.slice(1);
        this._host = await this._deps.mountHost('PrisonCellHost', PRISON_CHOOSE_SCREEN_ID, [
            bind('btnPrisonBack', () => this.close()),
            ...PRISON_ACTIONS.map((slot) => bind(`btnOpt${cap(slot)}`, () => c.selectSlot(slot))),
            bind('btnPrisonPrimary', () => c.confirm()),
            bind('btnPrisonCancel', () => c.cancelConfirm()),
            bind('btnPrisonExtraVisit', () => c.visitExtra()),
            bind('btnPrisonExtraRansom', () => c.ransomExtra()),
            ...Array.from({ length: PRISON_AVATAR_SLOTS }, (_, i) => bind(`btnPrisonAv${i}`, () => c.pickAvatar(i))),
        ]);
    }
}

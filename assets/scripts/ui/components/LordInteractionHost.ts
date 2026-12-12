import { _decorator, Canvas, Component, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { EVENT_WORLD_SEASON_REPORT, type SeasonWorldReport } from '../../core/systems/WorldStageTypes';
import type { LordLineService } from '../../core/dialogue/LordLineService';
import type { FactionStatTable, FloatLine, InteractionView, LordProfile, PlayerDelta } from '../core/LordInteractionController';
import { LordInteractionFlow, type LordInteractionViewPort } from '../core/LordInteractionFlow';
import { hasBlockingPopup, LordInteractionGate } from '../core/LordInteractionGate';
import { LordInteractionPanel, mountLordInteractionPanelRuntime } from './LordInteractionPanel';

const { ccclass, property } = _decorator;

/** 宿主綁定：由場景提供台詞服務、玩家資源套用、名稱與個性查詢。 */
export interface LordInteractionHostBinding {
    lines: LordLineService;
    table: FactionStatTable;
    nameOf: (factionId: string) => string;
    profileOf: (nationId: string) => LordProfile;
    t: (key: string) => string;
    applyPlayerDelta: (delta: PlayerDelta) => void;
    applyNationDelta: (factionId: string, stat: string, delta: number) => void;
    /** 宣戰「請盟友」用：與玩家關係最好、且不是宣戰方的國家 id。 */
    bestAllyOf?: (excludeNationId: string) => string | null;
    /** 是否有彈窗要先讓位（預設：看大廳 Canvas 底下季節事件／內政結果彈窗是否開著）。 */
    isBlocked?: () => boolean;
    /** 其他由 UIManager 管理的彈窗是否開著（例如 SeasonReport）；預設讓位判斷會一併參考（PROG-2-11844） */
    isManagedPopupOpen?: () => boolean;
    /** 新手首年期間不顯示來訪面板（PROG-2-11844） */
    isFirstYearTutorial?: () => boolean;
}

/**
 * 諸侯來訪宿主（天下大勢季度演出後）。
 * 監聽 EVENT_WORLD_SEASON_REPORT，把季報交給 LordInteractionFlow 排隊與顯示；
 * 選項、台詞、飄字的邏輯都在純邏輯流程裡，這裡只做面板接線與事件訂閱。
 * 使用方式：場景掛上節點後呼叫 bind()；onDestroy 時自動解除訂閱並釋放台詞檔。
 * 顯示規則（PROG-2-11641）：宿主節點綁定後常駐啟用，只切換面板根節點；季節事件或內政結果彈窗開著時面板不顯示、不擋點擊，
 * 彈窗關掉後由本宿主 update() 每幀檢查重新顯示（排程不掛在被隱藏的面板上）。
 */
@ccclass('LordInteractionHost')
export class LordInteractionHost extends Component {
    @property(LordInteractionPanel)
    public panel: LordInteractionPanel | null = null;

    private _flow: LordInteractionFlow | null = null;
    private _lines: LordLineService | null = null;
    private _onChoose: ((choiceId: string) => void) | null = null;
    private _unsubscribe: (() => void) | null = null;
    private _bound = false;
    private _gate: LordInteractionGate | null = null;
    /** 還沒顯示的季報：收到先存起來，輪到佇列的 lord-visit 才交給流程（PROG-2-11845） */
    private _pendingReports: SeasonWorldReport[] = [];
    private _firstYearCheck: (() => boolean) | null = null;
    private _showWaiter: (() => void) | null = null;

    /** 綁定並開始監聽季報。只會生效一次，重複呼叫忽略。沒有編輯器接的面板時改用程式建立。 */
    public bind(binding: LordInteractionHostBinding): void {
        if (this._bound) return;
        this._bound = true;
        this._lines = binding.lines;
        void binding.lines.ensure();
        // 宿主跟父節點同層（UI 層），並補 UITransform，程式建立的面板才看得見（PROG-2-11641）
        if (this.node.parent) this.node.layer = this.node.parent.layer;
        if (!this.node.getComponent(UITransform)) this.node.addComponent(UITransform);
        if (!this.panel) this.panel = mountLordInteractionPanelRuntime(this.node);
        const panelNode = this.panel.node;
        panelNode.active = false;
        const isBlocked = binding.isBlocked ?? (() => (binding.isFirstYearTutorial?.() ?? false) || (binding.isManagedPopupOpen?.() ?? false) || this.defaultBlocked());
        this._gate = new LordInteractionGate(isBlocked, (visible) => {
            if (panelNode.isValid) panelNode.active = visible;
            if (visible) this.bringToFront();
        });
        // 選項按鈕只綁一次；每次 render 只換目前的 onChoose，避免監聽器重複疊加。
        this.panel.bindChoose((choiceId) => { this._onChoose?.(choiceId); });
        const port: LordInteractionViewPort = {
            show: (view: InteractionView, onChoose: (choiceId: string) => void) => {
                this._onChoose = onChoose;
                this.panel?.render(view);
                this._gate?.request(true);
            },
            showReaction: (text: string | null) => { this.panel?.showReaction(text); },
            showFloatLines: (lines: readonly FloatLine[]) => { this.panel?.showFloatLines(lines); },
            hide: () => {
                this._gate?.request(false);
                this._settleWaiter();
            },
        };
        this._flow = new LordInteractionFlow({
            table: binding.table,
            nameOf: binding.nameOf,
            profileOf: binding.profileOf,
            t: binding.t,
            pickLine: (lordId, kind, phase) => binding.lines.pick(lordId, kind, phase),
            applyPlayerDelta: binding.applyPlayerDelta,
            applyNationDelta: binding.applyNationDelta,
            bestAllyOf: binding.bestAllyOf,
            view: port,
            schedule: (fn, seconds) => { this.scheduleOnce(fn, seconds); },
        });
        this._unsubscribe = services().event.on(EVENT_WORLD_SEASON_REPORT, (report: SeasonWorldReport) => {
            this._pendingReports.push(report);
        });
        this._firstYearCheck = binding.isFirstYearTutorial ?? null;
        // 宿主常駐啟用：flow 的延遲排程與 update() 都掛在這裡，不會因面板收起被暫停
        this.node.active = true;
    }

    /** 是否有還沒顯示的季報（LobbyScene 用來決定要不要排 lord-visit）。新手首年不顯示，視為沒有。 */
    public hasPending(): boolean {
        if (this._firstYearCheck?.()) return false;
        return this._pendingReports.length > 0;
    }

    /**
     * 輪到佇列的 lord-visit：把存起來的季報交給流程顯示，等面板收起（全部事件處理完）才 resolve。
     * 沒有待處理的報告、新手首年、或沒有任何事件牽涉玩家時直接 resolve（不顯示面板）。
     */
    public showPending(): Promise<void> {
        if (!this._flow || this.hasPending() === false) return Promise.resolve();
        const reports = this._pendingReports;
        this._pendingReports = [];
        return new Promise<void>((resolve) => {
            this._showWaiter = resolve;
            let added = 0;
            for (const report of reports) added += this._flow?.onSeasonReport(report) ?? 0;
            if (added === 0) this._settleWaiter();
        });
    }

    private _settleWaiter(): void {
        const waiter = this._showWaiter;
        this._showWaiter = null;
        waiter?.();
    }

    /** 面板目前是否看得見（測試與自動試玩用）。 */
    public get panelVisible(): boolean {
        return Boolean(this._gate?.visible);
    }

    protected update(): void {
        this._gate?.tick();
    }

    /** 預設讓位判斷：宿主父節點與場景 Canvas 底下，季節事件／內政結果彈窗是否開著。 */
    private defaultBlocked(): boolean {
        const parent = this.node.parent;
        const canvas = this.node.scene?.getComponentInChildren(Canvas)?.node ?? null;
        const containers = [parent, canvas !== parent ? canvas : null]
            .filter((n): n is NonNullable<typeof n> => !!n && n.isValid)
            .map((n) => n.children);
        return hasBlockingPopup(containers);
    }

    /** 顯示時抬到同層最上面（彈窗已讓位，不會蓋到季節事件／內政結果）。 */
    private bringToFront(): void {
        const parent = this.node.parent;
        if (parent) this.node.setSiblingIndex(parent.children.length - 1);
    }

    protected onDestroy(): void {
        this._unsubscribe?.();
        this._unsubscribe = null;
        this._settleWaiter();
        this._lines?.releaseAll();
        this._lines = null;
    }
}

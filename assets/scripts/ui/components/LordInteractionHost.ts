import { _decorator, Component } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { EVENT_WORLD_SEASON_REPORT, type SeasonWorldReport } from '../../core/systems/WorldStageTypes';
import type { LordLineService } from '../../core/dialogue/LordLineService';
import type { FactionStatTable, FloatLine, InteractionView, LordProfile, PlayerDelta } from '../core/LordInteractionController';
import { LordInteractionFlow, type LordInteractionViewPort } from '../core/LordInteractionFlow';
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
}

/**
 * 諸侯來訪宿主（天下大勢季度演出後）。
 * 監聽 EVENT_WORLD_SEASON_REPORT，把季報交給 LordInteractionFlow 排隊與顯示；
 * 選項、台詞、飄字的邏輯都在純邏輯流程裡，這裡只做面板接線與事件訂閱。
 * 使用方式：場景掛上節點後呼叫 bind()；onDestroy 時自動解除訂閱並釋放台詞檔。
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

    /** 綁定並開始監聽季報。只會生效一次，重複呼叫忽略。沒有編輯器接的面板時改用程式建立。 */
    public bind(binding: LordInteractionHostBinding): void {
        if (this._bound) return;
        this._bound = true;
        this._lines = binding.lines;
        void binding.lines.ensure();
        if (!this.panel) this.panel = mountLordInteractionPanelRuntime(this.node);
        // 選項按鈕只綁一次；每次 render 只換目前的 onChoose，避免監聽器重複疊加。
        this.panel.bindChoose((choiceId) => { this._onChoose?.(choiceId); });
        const port: LordInteractionViewPort = {
            show: (view: InteractionView, onChoose: (choiceId: string) => void) => {
                this._onChoose = onChoose;
                this.panel?.render(view);
                this.node.active = true;
            },
            showReaction: (text: string | null) => { this.panel?.showReaction(text); },
            showFloatLines: (lines: readonly FloatLine[]) => { this.panel?.showFloatLines(lines); },
            hide: () => { this.node.active = false; },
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
            this._flow?.onSeasonReport(report);
        });
    }

    protected onDestroy(): void {
        this._unsubscribe?.();
        this._unsubscribe = null;
        this._lines?.releaseAll();
        this._lines = null;
    }
}

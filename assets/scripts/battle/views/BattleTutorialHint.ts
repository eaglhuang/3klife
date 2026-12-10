// @spec-source → 開場首戰五路教學戰流程控制器與提示浮窗狀態機規格書；PROG-2-2212 第一版
import { EVENT_NAMES, Faction, GAME_CONFIG, SP_PER_KILL } from '../../core/config/Constants';
import { FirstBattleOperationGuide, type OperationHint } from '../../core/systems/FirstBattleOperationGuide';
import { SkillSourceType } from '../../shared/SkillRuntimeContract';
import { battleTr } from '../../core/managers/BattleTr';
/** 放招講完（④ 勝負）後，提示自己收掉的秒數：放完即消失、不霸佔畫面（PROG-2-10136） */
export const TUTORIAL_HINT_AUTO_DISMISS_MS = 10000;

/** 同畫面只允許一個提示：教學浮窗展開時，敵軍來襲等橫幅排隊（教學優先） */
export interface LaneBannerItem { text: string; duration?: number }
export interface LaneBannerQueueState { cardOpen: boolean; pending: LaneBannerItem | null }
export type LaneBannerQueueEvent = { type: 'card'; open: boolean } | { type: 'banner'; item: LaneBannerItem };
export interface LaneBannerQueueStep { state: LaneBannerQueueState; show: LaneBannerItem | null }

export const INITIAL_LANE_BANNER_QUEUE: LaneBannerQueueState = { cardOpen: false, pending: null };

/**
 * 橫幅排隊純函式（不碰引擎）。
 * - 浮窗展開中收到橫幅：只留最新一則排隊（舊的已過時），不顯示。
 * - 浮窗收起（含縮成頁籤）：若有排隊中的橫幅，立即補上顯示。
 */
export function stepLaneBannerQueue(state: LaneBannerQueueState, event: LaneBannerQueueEvent): LaneBannerQueueStep {
    if (event.type === 'card') {
        if (event.open) return { state: { cardOpen: true, pending: state.pending }, show: null };
        return { state: { cardOpen: false, pending: null }, show: state.pending };
    }
    if (state.cardOpen) return { state: { cardOpen: true, pending: event.item }, show: null };
    return { state, show: event.item };
}

export class BattleTutorialHint {
    private readonly _guide = new FirstBattleOperationGuide();
    private _dismissTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly _unsubscribes: Array<() => void> = [];
    constructor(events: { on(name: string, handler: (data: any) => void): () => void },
        private readonly _showToast: (message: string) => void,
        private readonly _showGuide?: (hint: OperationHint | null) => void,
        private readonly _spStatus?: () => { current: number; max: number }) {
        const advance = (event: Parameters<FirstBattleOperationGuide['advance']>[0]): void => {
            if (this._guide.advance(event)) this._showCurrent();
        };
        this._unsubscribes.push(
            events.on(EVENT_NAMES.UnitDeployed, d => { if (d.faction === Faction.Player) advance('deployed'); }),
            events.on(EVENT_NAMES.GeneralSpChanged, d => {
                if (d.faction !== Faction.Player) return;
                if (d.maxSp > 0 && d.sp >= d.maxSp) advance('sp-ready');
                if (this._guide.step === 'ultimate') this._showCurrent();
            }),
            events.on('first-battle-guide-next', () => advance('next')),
            events.on('first-battle-guide-previous', () => advance('previous')),
            events.on('first-battle-guide-skip', () => advance('skip')),
            events.on(EVENT_NAMES.GeneralSkillUsed, d => { if (d.faction === Faction.Player && d.sourceType === SkillSourceType.Ultimate) advance('ultimate-used'); }),
            events.on(EVENT_NAMES.TurnPhaseChanged, d => {
                if (d.turn >= GAME_CONFIG.TUTORIAL_TURN_LIMIT - 2) advance('turn-stalemate');
                else if (d.turn > 1) advance('turn-ended');
            }),
            events.on(EVENT_NAMES.BattleEnded, () => advance('ended')),
        );
        this._showCurrent();
    }
    private _showCurrent(): void {
        // 講到「勝負」就開始倒數自動收起；換頁或跳過會清掉
        if (this._dismissTimer) { clearTimeout(this._dismissTimer); this._dismissTimer = null; }
        if (this._guide.step === 'victory') {
            this._dismissTimer = setTimeout(() => { this._dismissTimer = null; if (this._guide.advance('won')) this._showCurrent(); }, TUTORIAL_HINT_AUTO_DISMISS_MS);
        }
        const base = this._guide.hint;
        const sp = this._spStatus?.();
        const hint: OperationHint | null = base && this._guide.step === 'ultimate'
            ? {
                ...base,
                message: `${base.message} ${sp
                    ? battleTr('battle.tutorial.sp_hint_known', '每擊殺 +{0}；目前 {1}/{2}，本將消耗 {3} SP。', SP_PER_KILL, sp.current, sp.max, sp.max)
                    : battleTr('battle.tutorial.sp_hint_unknown', '每擊殺 +{0}；消耗值依HUD的本將SP上限。', SP_PER_KILL)}`,
                suffixKey: sp ? 'battle.guide.step.ultimateSp' : 'battle.guide.step.ultimateNoSp',
                suffixArgs: sp ? [String(SP_PER_KILL), String(sp.current), String(sp.max)] : [String(SP_PER_KILL)],
            } : base;
        this._showGuide?.(hint);
        if (hint && !this._showGuide) this._showToast(hint.message);
    }
    dispose(): void {
        if (this._dismissTimer) { clearTimeout(this._dismissTimer); this._dismissTimer = null; }
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
        this._showGuide?.(null);
    }
}

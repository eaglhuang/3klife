// @spec-source → PROG-2-11601 新鮮感提示：敵方新兵種／敵將招式首見；沿用首戰教學浮窗（first-battle-guide 事件），不新增版面
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { FIRST_SIGHT_CONFIG, FirstSightTips } from '../../core/systems/FirstSightTips';
import type { OperationHint } from '../../core/systems/FirstBattleOperationGuide';

/**
 * 非教學戰才建立（首場教學戰的既有提示優先，不重疊）。
 * 訂閱敵方部署與敵將放招事件；浮窗的下一頁／上一頁／跳過按鈕沿用教學浮窗的事件。
 */
export class BattleFirstSightHint {
    private readonly _tips: FirstSightTips;
    private _timer: ReturnType<typeof setTimeout> | null = null;
    private _timerId: string | null = null;
    private readonly _unsubscribes: Array<() => void> = [];
    constructor(events: { on(name: string, handler: (data: any) => void): () => void },
        private readonly _showGuide: (hint: OperationHint | null) => void,
        tips: FirstSightTips = new FirstSightTips()) {
        this._tips = tips;
        const next = (): void => { if (this._tips.dismiss()) this._render(); };
        this._unsubscribes.push(
            events.on(EVENT_NAMES.UnitDeployed, d => {
                if (d?.faction === Faction.Enemy && typeof d.type === 'string' && this._tips.onEnemyTroop(d.type)) this._render();
            }),
            events.on(EVENT_NAMES.GeneralSkillUsed, d => {
                const id = d?.skillId ?? d?.skillName;
                if (d?.faction === Faction.Enemy && typeof id === 'string' && this._tips.onEnemySkill(id)) this._render();
            }),
            events.on('first-battle-guide-next', next),
            events.on('first-battle-guide-previous', next),
            events.on('first-battle-guide-skip', () => { this._tips.skipAll(); this._render(); }),
        );
    }
    /** 開場就在場上的敵軍（不經部署事件）：畫面就緒後由 BattleScene 補報一次 */
    noticeEnemyTroops(types: Iterable<string>): void {
        let changed = false;
        for (const type of types) changed = this._tips.onEnemyTroop(type) || changed;
        if (changed) this._render();
    }
    get current(): FirstSightTips['current'] { return this._tips.current; }
    private _render(): void {
        const tip = this._tips.current;
        // 同一則重畫不重新計時；換則或收掉才重設
        if (this._timer && this._timerId !== (tip?.id ?? null)) { clearTimeout(this._timer); this._timer = null; }
        if (tip && !this._timer) {
            this._timerId = tip.id;
            this._timer = setTimeout(() => { this._timer = null; if (this._tips.dismiss()) this._render(); }, FIRST_SIGHT_CONFIG.autoDismissMs);
        }
        this._showGuide(this._tips.hint);
    }
    dispose(): void {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
        if (this._tips.current) this._showGuide(null);
    }
}

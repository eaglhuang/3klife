/** 首戰前 3 回合補充提示（PROG-2-11581）：資料驅動、只出一次、純邏輯；不改任何戰場規則。 */
import tipsJson from '../../../resources/data/first-battle-early-tips.json';
import type { OperationHint } from './FirstBattleOperationGuide';

export type EarlyTipTrigger =
    | { kind: 'turn'; minTurn: number; maxTurn: number }
    | { kind: 'vitality-drop'; maxTurn: number };
export interface EarlyTipDef { id: string; /** 最早在第幾回合才換上浮窗（排入後等到這回合） */ showFromTurn: number; key: string; message: string; target: string; trigger: EarlyTipTrigger }
export interface EarlyTipsConfig { autoDismissMs: number; tips: EarlyTipDef[] }

export const EARLY_TIPS_CONFIG: EarlyTipsConfig = tipsJson as unknown as EarlyTipsConfig;

export class FirstBattleEarlyTips {
    private readonly _seen = new Set<string>();
    private readonly _queue: EarlyTipDef[] = [];
    private _current: EarlyTipDef | null = null;
    private _muted = false;
    private _turn = 1;
    constructor(private readonly _tips: readonly EarlyTipDef[] = EARLY_TIPS_CONFIG.tips) {}

    /** 回合推進：turn 落在區間內的回合提示排入（已出過的不再排）。回傳是否有新提示變成目前提示。 */
    onTurn(turn: number): boolean {
        this._turn = turn;
        for (const tip of this._tips) {
            if (tip.trigger.kind === 'turn' && turn >= tip.trigger.minTurn && turn <= tip.trigger.maxTurn) this._enqueue(tip);
        }
        return this._promote();
    }

    /** 我方主將精力下降（vitality < before）：回合在上限內才排入。 */
    onVitalityDrop(turn: number): boolean {
        this._turn = Math.max(this._turn, turn);
        for (const tip of this._tips) {
            if (tip.trigger.kind === 'vitality-drop' && turn <= tip.trigger.maxTurn) this._enqueue(tip);
        }
        return this._promote();
    }

    /** 玩家關掉目前提示（下一頁／上一頁／自動收起）；回傳是否有變化。 */
    dismiss(): boolean {
        if (!this._current) return false;
        this._current = null;
        this._promote();
        return true;
    }

    /** 跳過：目前與之後的提示全部不再出現。 */
    skipAll(): void { this._muted = true; this._current = null; this._queue.length = 0; }

    get current(): EarlyTipDef | null { return this._current; }
    has(id: string): boolean { return this._seen.has(id); }

    get hint(): OperationHint | null {
        const tip = this._current;
        return tip ? { message: tip.message, key: tip.key, target: tip.target } : null;
    }

    private _enqueue(tip: EarlyTipDef): void {
        if (this._muted || this._seen.has(tip.id)) return;
        this._seen.add(tip.id);
        this._queue.push(tip);
    }

    private _promote(): boolean {
        if (this._current) return false;
        const index = this._queue.findIndex(t => t.showFromTurn <= this._turn);
        if (index < 0) return false;
        this._current = this._queue.splice(index, 1)[0];
        return true;
    }
}

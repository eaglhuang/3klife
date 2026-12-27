// @spec-source → 戰場UI規格 battle-ui-layout §2.2 雙態卡片（戰場長按快覽 State B）；PROG-2-10881 使用者裁決：長按約 0.4s 且未移動＝快覽，移動超過門檻轉拖曳
/**
 * TallyCardPress — 虎符卡按壓手勢判定（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * 一次按壓只會走一條路：
 *   按下 → 沒移動就放開（< 0.4s）＝短按（開資訊面板）
 *        → 沒移動並按住 ≥ 0.4s＝長按（State B 快覽，放開即收）
 *        → 移動超過門檻（任何時候）＝拖曳部署（快覽若已開就收起）
 * 元件端只負責把觸控事件與計時餵進來、照回傳的動作做事；門檻與狀態都在這裡。
 *
 * Unity 對照：像 EventSystem 的 IPointerDown／IBeginDragHandler 判定，抽成不碰引擎的狀態機。
 */

/** 長按秒數 */
export const CARD_LONG_PRESS_SEC = 0.4;
/** 手指移動超過這個距離（畫面座標）就算拖曳、不算短按／長按（與短按判定同一門檻，PROG-2-9390） */
export const CARD_PRESS_MOVE_THRESHOLD = 16;
/** 按住期間卡片浮起的縮放倍率（Selected 態，重用卡節點本身做 scale tween） */
export const CARD_SELECTED_SCALE = 1.05;

export type CardPressPhase = 'idle' | 'pressing' | 'peek' | 'drag';
export type CardPressAction = 'show-peek' | 'hide-peek' | 'begin-drag';
export type CardPressRelease = 'none' | 'tap' | 'peek-end' | 'drag-end';

export interface CardPressState {
    phase: CardPressPhase;
    startX: number;
    startY: number;
}

export interface CardPressStep {
    state: CardPressState;
    actions: CardPressAction[];
}

export interface CardPressEnd extends CardPressStep {
    release: CardPressRelease;
}

export const CARD_PRESS_IDLE: CardPressState = { phase: 'idle', startX: 0, startY: 0 };

export function cardPressDown(x: number, y: number): CardPressState {
    return { phase: 'pressing', startX: x, startY: y };
}

function movedBeyond(state: CardPressState, x: number, y: number): boolean {
    const dx = x - state.startX;
    const dy = y - state.startY;
    return dx * dx + dy * dy > CARD_PRESS_MOVE_THRESHOLD * CARD_PRESS_MOVE_THRESHOLD;
}

/** 手指移動：超過門檻就轉拖曳（只轉一次）；快覽開著就先收 */
export function cardPressMove(state: CardPressState, x: number, y: number): CardPressStep {
    if ((state.phase === 'pressing' || state.phase === 'peek') && movedBeyond(state, x, y)) {
        const actions: CardPressAction[] = state.phase === 'peek' ? ['hide-peek', 'begin-drag'] : ['begin-drag'];
        return { state: { ...state, phase: 'drag' }, actions };
    }
    return { state, actions: [] };
}

/** 按住計時（elapsedSec＝按下後經過秒數）：沒移動、滿 0.4s 才進快覽 */
export function cardPressHold(state: CardPressState, elapsedSec: number): CardPressStep {
    if (state.phase === 'pressing' && elapsedSec >= CARD_LONG_PRESS_SEC) {
        return { state: { ...state, phase: 'peek' }, actions: ['show-peek'] };
    }
    return { state, actions: [] };
}

/** 放開：短按／快覽結束／拖曳結束，並回到 idle */
export function cardPressUp(state: CardPressState): CardPressEnd {
    switch (state.phase) {
        case 'pressing': return { state: CARD_PRESS_IDLE, actions: [], release: 'tap' };
        case 'peek': return { state: CARD_PRESS_IDLE, actions: ['hide-peek'], release: 'peek-end' };
        case 'drag': return { state: CARD_PRESS_IDLE, actions: [], release: 'drag-end' };
        default: return { state: CARD_PRESS_IDLE, actions: [], release: 'none' };
    }
}

/** 觸控被系統打斷：快覽收起、不算短按 */
export function cardPressCancel(state: CardPressState): CardPressStep {
    return { state: CARD_PRESS_IDLE, actions: state.phase === 'peek' ? ['hide-peek'] : [] };
}

/** 按住中（短按判定中、快覽、拖曳）卡片要浮起 */
export function isCardFloating(state: CardPressState): boolean {
    return state.phase !== 'idle';
}

/**
 * 整列卡片的按壓控制器（純邏輯）：每張卡一個狀態，重綁、整列重畫、銷毀時都會回傳要做的動作（收快覽等），
 * 讓元件端只照做、不用自己記狀態。重綁時快覽若開著，一定會回傳 hide-peek，避免快覽卡在畫面上。
 */
export class TallyCardPressController {
    private readonly states: CardPressState[];

    constructor(slotCount: number) {
        this.states = Array.from({ length: slotCount }, () => CARD_PRESS_IDLE);
    }

    phaseOf(slot: number): CardPressPhase {
        return this.states[slot]?.phase ?? 'idle';
    }

    /**
     * 卡列可能多於建構時的張數（第 5 張起由原型複製）：超出的槽位自動長大成 idle，中間不留空洞。
     * slot 不是非負整數時回 idle（不擴張、不丟例外）。
     */
    private stateOf(slot: number): CardPressState {
        if (!Number.isInteger(slot) || slot < 0) return CARD_PRESS_IDLE;
        while (this.states.length <= slot) this.states.push(CARD_PRESS_IDLE);
        return this.states[slot];
    }

    down(slot: number, x: number, y: number): void {
        this.stateOf(slot);
        if (!Number.isInteger(slot) || slot < 0) return;
        this.states[slot] = cardPressDown(x, y);
    }

    hold(slot: number): CardPressAction[] {
        const step = cardPressHold(this.stateOf(slot), CARD_LONG_PRESS_SEC);
        this.states[slot] = step.state;
        return step.actions;
    }

    move(slot: number, x: number, y: number): CardPressAction[] {
        const step = cardPressMove(this.stateOf(slot), x, y);
        this.states[slot] = step.state;
        return step.actions;
    }

    up(slot: number): CardPressEnd {
        const end = cardPressUp(this.stateOf(slot));
        this.states[slot] = end.state;
        return end;
    }

    cancel(slot: number): CardPressAction[] {
        const step = cardPressCancel(this.stateOf(slot));
        this.states[slot] = step.state;
        return step.actions;
    }

    /** 重綁或重畫某張卡：狀態歸零；若快覽開著就要收 */
    reset(slot: number): CardPressAction[] {
        return this.cancel(slot);
    }

    /** 整列重畫：全部卡歸零，收掉任何開著的快覽 */
    resetAll(): CardPressAction[] {
        const actions: CardPressAction[] = [];
        for (let i = 0; i < this.states.length; i++) {
            for (const a of this.reset(i)) if (!actions.includes(a)) actions.push(a);
        }
        return actions;
    }

    /** 元件銷毀：同 resetAll，之後所有卡都回到 idle */
    dispose(): CardPressAction[] {
        return this.resetAll();
    }
}

// @spec-source → PROG-2-11130（戰場冷載入時，事件訂閱完成前的點擊不可默默被丟掉）
// Unity 對照：載入中蓋在最上層、Raycast Target 開啟的透明遮罩
import { _decorator, BlockInputEvents, Component, Node, UITransform } from 'cc';

const { ccclass } = _decorator;

/** 遮罩邊長：遠大於任何解析度，視窗縮放時不必跟著重排 */
const GATE_SIZE = 20000;

/**
 * 最長存活：start() 任何 await 卡住時，閘門也不得永久擋住按鈕。
 * 要遠長於慢網路的正常載入：事件訂閱前就放行，玩家按的「自動」「結束回合」會默默被丟掉
 * （舊值 15 秒，限速 20Mbps 的公開站重現過）。正常路徑在畫面揭露時就放行，與此值無關。
 */
export const GATE_MAX_LIFETIME_MS = 90000;

/**
 * 戰場載入期間的輸入閘門。
 *
 * 載入期間 Canvas 透明但子節點按鈕仍可點，而戰場事件要到後段才訂閱，早按會沒有任何反應。
 * 掛在 Canvas「自己」身上的 BlockInputEvents 只擋得到 Canvas 下層，擋不到子節點，
 * 所以改用一個永遠排在最上層的子節點攔截；畫面回饋沿用載入進度條。
 * 生命週期：畫面揭露時（或載入失敗時）release，任何看得到的按鈕都不會被它擋住。
 */
@ccclass('BattleStartupInputGate')
export class BattleStartupInputGate extends Component {
    public static attach(canvas: Node): BattleStartupInputGate {
        const node = new Node('BattleStartupInputGate');
        node.layer = canvas.layer;
        node.parent = canvas;
        node.addComponent(UITransform).setContentSize(GATE_SIZE, GATE_SIZE);
        node.addComponent(BlockInputEvents);
        return node.addComponent(BattleStartupInputGate);
    }

    /** 建立時間（毫秒）；用牆鐘而非 dt，低幀率下也準時 */
    public bornAtMs = Date.now();
    private _released = false;

    /** 載入中陸續掛上的面板會排到後面，每幀把閘門移回最上層；逾時自動放行 */
    lateUpdate(): void {
        if (this._released) return;
        if (Date.now() - this.bornAtMs >= GATE_MAX_LIFETIME_MS) {
            console.warn('[BattleStartupInputGate] 超過最長存活時間仍未放行，自動放行避免擋住按鈕');
            this.release();
            return;
        }
        const parent = this.node.parent;
        if (!parent) return;
        const top = parent.children.length - 1;
        if (this.node.getSiblingIndex() !== top) this.node.setSiblingIndex(top);
    }

    /** 立刻停止攔截並移除；可重複呼叫 */
    public release(): void {
        this._released = true;
        const node = this.node;
        if (!node?.isValid) return;
        node.active = false;
        node.destroy();
    }
}

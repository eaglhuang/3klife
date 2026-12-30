// @spec-source → docs/agent-briefs/tasks/PROG/PROG-2-11206.md（戰場按鈕點擊音與按壓回饋）
/**
 * BattleButtonFeedback — 戰場所有按鈕按下時的點擊音與按壓縮放，只在這一處掛載（PROG-2-11206）。
 *
 * 作法：戰場期間包住 Button.onEnable，任何按鈕（版型建的、程式動態建的）啟用時掛上觸控監聽；
 * 安裝當下已啟用的按鈕掃一次。不在 Canvas 上掛觸控監聽（那會讓 Canvas 吃掉棋盤的觸控）。
 * 用觸控事件而非 CLICK：有些面板會用 off('click') 清掉全部點擊監聽。
 *
 * Unity 對照：一個全域 UIButtonFeedback，掛到所有 Selectable 的 OnPointerDown／OnPointerUp。
 */
import { Button, Node, UITransform, Vec3 } from 'cc';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { BATTLE_AUDIO_CUE, playBattleAudio } from '../shared/BattleAudio';

export const BUTTON_PRESS_SCALE = 0.96;
/** 寬高都超過這個尺寸的按鈕是背景遮罩（點空白關閉），不出聲也不縮放 */
export const BACKDROP_MIN_WIDTH = 900;
export const BACKDROP_MIN_HEIGHT = 500;

export interface ButtonPressInfo {
    width: number;
    height: number;
    interactable: boolean;
    reduceMotion: boolean;
    /** 按鈕已有自己的按壓外觀（BattleButtonStyle 下移變暗，或 Button 的縮放過場） */
    hasOwnPressVisual: boolean;
}

export function buttonPressPlan(info: ButtonPressInfo): { sound: boolean; scale: boolean } {
    const backdrop = info.width >= BACKDROP_MIN_WIDTH && info.height >= BACKDROP_MIN_HEIGHT;
    if (!info.interactable || backdrop) return { sound: false, scale: false };
    return { sound: true, scale: !info.reduceMotion && !info.hasOwnPressVisual };
}

let originalOnEnable: ((this: Button) => void) | null = null;
let installed = false;
const hooked = new WeakSet<Node>();

function attach(node: Node): void {
    if (hooked.has(node)) return;
    hooked.add(node);
    let rest: Vec3 | null = null;
    let pressedX = 0;

    const release = (): void => {
        if (!rest) return;
        // 按住期間別人改過縮放（選取放大、脈動）就不蓋回去
        if (node.isValid !== false && node.scale.x === pressedX) node.setScale(rest);
        rest = null;
    };
    const press = (): void => {
        if (!installed) return;
        release();
        const button = node.getComponent(Button);
        const size = node.getComponent(UITransform);
        const plan = buttonPressPlan({
            width: size?.width ?? 0,
            height: size?.height ?? 0,
            interactable: button?.interactable !== false,
            reduceMotion: loadReduceMotionPref(),
            hasOwnPressVisual: !!node.getComponent('BattleButtonStyle') || (!!button && button.transition === Button.Transition?.SCALE),
        });
        if (plan.sound) playBattleAudio(BATTLE_AUDIO_CUE.uiClick);
        if (!plan.scale) return;
        rest = node.scale.clone();
        pressedX = rest.x * BUTTON_PRESS_SCALE;
        node.setScale(pressedX, rest.y * BUTTON_PRESS_SCALE, rest.z);
        pressedX = node.scale.x;
    };

    node.on(Node.EventType.TOUCH_START, press);
    node.on(Node.EventType.TOUCH_END, release);
    node.on(Node.EventType.TOUCH_CANCEL, release);
    node.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, release);
}

/** 戰場開始時呼叫；重複呼叫只會補掃一次已存在的按鈕。 */
export function installBattleButtonFeedback(root: Node | null): void {
    const proto = Button.prototype as unknown as { onEnable?: (this: Button) => void };
    if (!installed) {
        installed = true;
        const original = proto.onEnable;
        originalOnEnable = original ?? null;
        proto.onEnable = function (this: Button): void {
            original?.call(this);
            attach(this.node);
        };
    }
    for (const button of root?.getComponentsInChildren?.(Button) ?? []) attach(button.node);
}

/** 離開戰場時呼叫：還原 Button.onEnable，已掛的監聽隨節點銷毀（常駐節點上的也不再出聲）。 */
export function uninstallBattleButtonFeedback(): void {
    if (!installed) return;
    installed = false;
    const proto = Button.prototype as unknown as { onEnable?: (this: Button) => void };
    if (originalOnEnable) proto.onEnable = originalOnEnable;
    else delete proto.onEnable;
    originalOnEnable = null;
}

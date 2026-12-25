// @spec-source → 手機戰場版面規格-1222；算式在 core/systems/BattlePhoneLayout
/**
 * BattlePhoneFrame — 目前生效的手機戰場版面，與「手機 px → 畫布座標」的換算。
 *
 * BattlePhoneHud 是唯一寫入者；提示條、教學卡、兵卡等元件只讀 activeBattlePhoneFrame()，
 * 回 null（平板、電腦、不在戰場）就照原本的版面走。
 *
 * Unity 對照：一個執行期的 ScriptableObject 版面狀態，各 HUD Presenter 只讀。
 */
import { Canvas, Node, sys, UITransform, view, Widget } from 'cc';
import { battlePhoneLayout, type BattlePhoneLayout, type PhoneRect } from '../../core/systems/BattlePhoneLayout';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';

export interface BattlePhoneFrame {
    layout: BattlePhoneLayout;
    /** 每個手機 px 是幾個設計單位 */
    unitsPerPx: number;
    /** 畫布（可視區）設計尺寸 */
    width: number;
    height: number;
    /** 尺寸簽名：變了就整份重排 */
    key: string;
}

let active: BattlePhoneFrame | null = null;
let overlayOpen = false;
const watchers = new Set<(changed: boolean) => void>();

/** 選單、副將面板開著時為 true：教學卡先讓開，關掉後再出現 */
export function isBattlePhoneOverlayOpen(): boolean { return overlayOpen; }
export function setBattlePhoneOverlayOpen(open: boolean): void { if (overlayOpen !== open) { overlayOpen = open; tellHints(); } }

/**
 * 手機戰場同一時間只出現一則提示：選單開著時全部讓開；其次是提示條，再來教學卡，最後才是「尚未部署」常駐提示。
 * 後面的不是丟掉，前一則收掉就輪到它。
 */
export type BattleHintKind = 'none' | 'toast' | 'card' | 'deploy';
export function battleHintTurn(overlay: boolean, toast: boolean, card: boolean, info = false): BattleHintKind {
    if (overlay) return 'none';
    if (toast) return 'toast';
    // 兵種資訊窗開著：教學卡與常駐提示讓開，關窗後回來
    if (info) return 'none';
    return card ? 'card' : 'deploy';
}
let toastShowing = false;
let cardWaiting = false;
let infoWindowOpen = false;
const hintWatchers = new Set<() => void>();
function tellHints(): void { for (const cb of Array.from(hintWatchers)) cb(); }
export function currentBattleHint(): BattleHintKind { return battleHintTurn(overlayOpen, toastShowing, cardWaiting, infoWindowOpen); }
/** 提示條現在會不會被蓋住：選單開著，或橫拿時兵種資訊窗開著（直拿兩者不重疊） */
export function battleToastCovered(): boolean {
    return !!active && (overlayOpen || (infoWindowOpen && active.layout.orientation === 'landscape'));
}
export function setBattleInfoWindowOpen(on: boolean): void { if (infoWindowOpen !== on) { infoWindowOpen = on; tellHints(); } }
export function setBattleToastShowing(on: boolean): void { if (toastShowing !== on) { toastShowing = on; tellHints(); } }
export function setBattleGuideCardWaiting(on: boolean): void { if (cardWaiting !== on) { cardWaiting = on; tellHints(); } }
/** 輪到誰有變動時通知；回傳解除函式 */
export function watchBattleHintTurn(cb: () => void): () => void {
    hintWatchers.add(cb);
    return () => { hintWatchers.delete(cb); };
}

/** BattlePhoneHud 每 0.25 秒通知一次；changed＝版面剛換（轉向、進出手機尺寸）。回傳解除函式 */
export function watchBattlePhoneFrame(cb: (changed: boolean) => void): () => void {
    watchers.add(cb);
    return () => { watchers.delete(cb); };
}
export function notifyBattlePhoneFrame(changed: boolean): void { for (const cb of Array.from(watchers)) cb(changed); }

export function activeBattlePhoneFrame(): BattlePhoneFrame | null { return active; }
export function setActiveBattlePhoneFrame(frame: BattlePhoneFrame | null): void { active = frame; }

/** 依當下螢幕量出手機版面；不是手機尺寸回 null */
export function measureBattlePhoneFrame(): BattlePhoneFrame | null {
    const frame = view.getFrameSize();
    const visible = view.getVisibleSize();
    if (!(frame.width > 0) || !(frame.height > 0) || !(visible.height > 0)) return null;
    const unitsPerPx = visible.height / frame.height;
    const safe = computeSafeInsets(visible, sys.getSafeAreaRect?.() ?? null);
    const inset = { left: safe.left / unitsPerPx, right: safe.right / unitsPerPx, top: safe.top / unitsPerPx, bottom: safe.bottom / unitsPerPx };
    const layout = battlePhoneLayout(visible.width / unitsPerPx, frame.height, inset);
    if (!layout) return null;
    const key = [visible.width, visible.height, frame.height, inset.left, inset.right, inset.top, inset.bottom].map((n) => n.toFixed(1)).join('/');
    return { layout, unitsPerPx, width: visible.width, height: visible.height, key };
}

/** 手機 px 矩形 → 以畫布中心為原點、y 向上的設計座標（x、y 為矩形中心） */
export function phoneRectToCanvas(frame: BattlePhoneFrame, r: PhoneRect): { x: number; y: number; w: number; h: number } {
    const u = frame.unitsPerPx;
    return { x: (r.x + r.w / 2) * u - frame.width / 2, y: frame.height / 2 - (r.y + r.h / 2) * u, w: r.w * u, h: r.h * u };
}

/** 畫布節點的世界中心 */
export function canvasCenterOf(canvas: Node): { x: number; y: number } {
    const tf = canvas.getComponent(UITransform);
    const p = canvas.worldPosition;
    return tf ? { x: p.x + tf.width * canvas.worldScale.x * (0.5 - tf.anchorX), y: p.y + tf.height * canvas.worldScale.y * (0.5 - tf.anchorY) } : { x: p.x, y: p.y };
}

/** 把任意父節點底下的節點擺到手機 px 矩形的位置（只動位置，不改尺寸）；會停用它的 Widget */
export function moveToPhoneRect(node: Node, frame: BattlePhoneFrame, r: PhoneRect, canvas: Node): void {
    const widget = node.getComponent(Widget);
    if (widget?.enabled) widget.enabled = false;
    const c = canvasCenterOf(canvas);
    const cs = canvas.worldScale.x || 1;
    const p = phoneRectToCanvas(frame, r);
    const tf = node.getComponent(UITransform);
    const s = node.worldScale;
    const ax = tf ? (tf.anchorX - 0.5) * tf.width * s.x : 0;
    const ay = tf ? (tf.anchorY - 0.5) * tf.height * s.y : 0;
    const x = c.x + p.x * cs + ax;
    const y = c.y + p.y * cs + ay;
    const now = node.worldPosition;
    if (Math.abs(now.x - x) > 0.25 || Math.abs(now.y - y) > 0.25) node.setWorldPosition(x, y, now.z);
}

/** 往上找最近的畫布節點 */
export function canvasNodeOf(node: Node | null): Node | null {
    let n = node;
    while (n && !n.getComponent(Canvas)) n = n.parent;
    return n;
}

interface FitBase { w: number; h: number; sx: number; sy: number; x: number; y: number; widget: boolean }
const fitBases = new Map<Node, FitBase>();

/**
 * 把既有按鈕放大到手機矩形：等比放大（字與圖示一起變大），長寬比不同的部分用內容尺寸補滿。
 * 第一次呼叫會記下原本的尺寸，離開手機版面時用 restorePhoneFits 還原。
 */
export function fitToPhoneRect(node: Node, frame: BattlePhoneFrame, r: PhoneRect, canvas: Node, maxScale = Infinity): void {
    const tf = node.getComponent(UITransform);
    if (!tf) return;
    let base = fitBases.get(node);
    if (!base) {
        base = { w: tf.width, h: tf.height, sx: node.scale.x, sy: node.scale.y, x: node.position.x, y: node.position.y, widget: node.getComponent(Widget)?.enabled === true };
        fitBases.set(node, base);
    }
    if (!(base.w > 0) || !(base.h > 0)) { fitBases.delete(node); return; }
    const parentScale = node.parent?.worldScale.x || 1;
    const canvasScale = canvas.worldScale.x || 1;
    const want = phoneRectToCanvas(frame, r);
    const w = want.w * canvasScale / parentScale;
    const h = want.h * canvasScale / parentScale;
    const k = Math.min(w / base.w, h / base.h, maxScale);
    if (Math.abs(tf.width - w / k) > 0.5 || Math.abs(tf.height - h / k) > 0.5 || Math.abs(node.scale.x - k) > 0.001) {
        node.setScale(k, k, 1);
        tf.setContentSize(w / k, h / k);
        (node.getComponent('BattleButtonStyle') as unknown as { relayout?: () => void } | null)?.relayout?.();
    }
    moveToPhoneRect(node, frame, r, canvas);
}

/** 離開手機版面：所有放大過的節點還原，交回各自的 Widget */
export function restorePhoneFits(): void {
    for (const [node, base] of Array.from(fitBases.entries())) {
        if (!node.isValid) continue;
        node.setScale(base.sx, base.sy, 1);
        node.getComponent(UITransform)?.setContentSize(base.w, base.h);
        node.setPosition(base.x, base.y, node.position.z);
        const widget = node.getComponent(Widget);
        if (widget) { widget.enabled = base.widget; if (base.widget) widget.updateAlignment(); }
        (node.getComponent('BattleButtonStyle') as unknown as { relayout?: () => void } | null)?.relayout?.();
    }
    fitBases.clear();
}

/** 戰場銷毀時清掉模組狀態，下一場重新量 */
export function resetBattlePhoneFrame(): void {
    active = null;
    overlayOpen = false;
    fitBases.clear();
}

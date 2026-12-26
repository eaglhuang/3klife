// @spec-source → 共用確認視窗（學府修業中提示；之後「請轉橫」等共用）；PROG-2-12366
/**
 * ConfirmModal — 共用的置中確認視窗（用程式碼建節點，不需要 prefab）。
 *
 * - 標題、一句說明、1～2 顆鈕；點任一顆鈕就關閉視窗，再執行那顆鈕的回呼（只生效一次）。
 * - 同一個 key 的視窗已經開著時，直接回傳既有節點，不會疊兩層。
 * - 面板置中，寬度依畫面寬收斂（confirmPanelWidth），兩顆鈕放不下就上下排。
 *
 * 純邏輯（寬度、排版、防重複）在 ConfirmModalLogic.ts，這裡只管畫面。
 */
import { BlockInputEvents, Button, Color, Label, Node, UITransform, view, isValid } from 'cc';
import { SolidBackground } from './SolidBackground';
import { nextFrameOnce } from '../core/NextFrameOnce';
import {
    ConfirmOnce,
    confirmButtonLayout,
    confirmModalNodeName,
    confirmPanelWidth, confirmPanelScale,
    confirmTouchMetrics,
    CONFIRM_BUTTON_GAP,
} from './ConfirmModalLogic';

export interface ConfirmModalButton {
    label: string;
    onClick?: () => void;
    /** 亮色鈕（預設選項）；其餘為暗色鈕 */
    primary?: boolean;
}

export interface ConfirmModalOptions {
    /** 視窗的唯一識別（同 key 只會開一個） */
    key: string;
    title: string;
    body: string;
    buttons: ConfirmModalButton[];
    /** 整個面板的放大倍率（預設 1）；會自動縮到不超出畫面 */
    scale?: number;
    /** 放大成觸控版面（鈕至少 44 CSS px、內文留白），轉向時自動重排；目前只有存檔相關彈窗開 */
    touch?: boolean;
}

/** 每設計單位幾 CSS px；view.getScaleX() 含 devicePixelRatio，要除回來 */
function cssPerUnit(): number {
    const dpr = (globalThis as { devicePixelRatio?: number }).devicePixelRatio || 1;
    return ((view as { getScaleX?: () => number }).getScaleX?.() ?? 0) / dpr;
}

const FALLBACK_SCREEN_SIZE = 4000;
const PANEL_HEIGHT = 240;
const BUTTON_HEIGHT = 56;
const PRIMARY_COLOR = new Color(70, 110, 160, 255);
const SECONDARY_COLOR = new Color(70, 78, 92, 255);

function box(parent: Node, name: string, w: number, h: number, color: Color | null): Node {
    const node = new Node(name);
    node.parent = parent;
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(w, h);
    if (color) node.addComponent(SolidBackground).color = color;
    return node;
}

function label(parent: Node, w: number, h: number, value: string, size: number): Label {
    const node = box(parent, 'Label', w, h, null);
    const text = node.addComponent(Label);
    text.string = value;
    text.fontSize = size;
    text.lineHeight = size + 6;
    text.horizontalAlign = Label.HorizontalAlign.CENTER;
    text.verticalAlign = Label.VerticalAlign.CENTER;
    text.overflow = Label.Overflow.SHRINK;
    return text;
}

/** 轉向或視窗尺寸改變後，換算倍率跟著變：拆掉重建 */
function rebuildOnResize(parent: Node, root: Node, options: ConfirmModalOptions): () => void {
    const screen = view as unknown as { on?: (type: string, fn: () => void) => void; off?: (type: string, fn: () => void) => void };
    const later = nextFrameOnce(() => {
        screen.off?.('canvas-resize', rebuild);
        // destroy() 到幀末才生效：這裡要連「已排定銷毀」一起擋，否則剛按過的窗會再開一次
        if (!isValid(root, true) || !parent.isValid) return;
        root.removeFromParent();
        root.destroy();
        showConfirmModal(parent, options);
    });
    const rebuild = (): void => later.request();
    screen.on?.('canvas-resize', rebuild);
    const cancel = (): void => { later.cancel(); screen.off?.('canvas-resize', rebuild); };
    root.on(Node.EventType?.NODE_DESTROYED ?? 'node-destroyed', cancel);
    return cancel;
}

/** 在 parent 上開確認視窗；同 key 已存在時回傳既有節點 */
export function showConfirmModal(parent: Node, options: ConfirmModalOptions): Node {
    const name = confirmModalNodeName(options.key);
    const existing = parent.getChildByName(name);
    if (existing && existing.isValid) return existing;

    const screen = parent.getComponent(UITransform);
    const screenW = screen?.width || FALLBACK_SCREEN_SIZE;
    const screenH = screen?.height || FALLBACK_SCREEN_SIZE;

    const root = box(parent, name, screenW, screenH, new Color(8, 12, 20, 210));
    root.addComponent(BlockInputEvents);
    const touch = options.touch ? confirmTouchMetrics(screenW, screenH, cssPerUnit(), options.buttons.length) : null;
    const panelW = touch?.panelW ?? confirmPanelWidth(screenW);
    const layout = confirmButtonLayout(panelW, options.buttons.length);
    const count = options.buttons.length;
    // 並排一列；上下排時面板加高，每顆鈕各佔一列
    const panelH = touch?.panelH ?? (layout === 'row' ? PANEL_HEIGHT : PANEL_HEIGHT + (count - 1) * (BUTTON_HEIGHT + 12));
    const panel = box(root, 'Panel', panelW, panelH, new Color(24, 32, 46, 252));
    panel.setPosition(0, 0, 0);
    const scale = touch ? 1 : confirmPanelScale(options.scale, panelW, panelH, screenW, screenH);
    if (scale !== 1) panel.setScale(scale, scale, 1);

    const topY = panelH / 2;
    label(panel, touch?.title.w ?? panelW - 40, touch?.title.h ?? 56, options.title, touch?.title.font ?? 30).node.setPosition(0, touch?.title.y ?? topY - 48, 0);
    label(panel, touch?.body.w ?? panelW - 60, touch?.body.h ?? 80, options.body, touch?.body.font ?? 22).node.setPosition(0, touch?.body.y ?? topY - 128, 0);

    // 連點保護：整個視窗的鈕共用一個 ConfirmOnce，第一下生效後其餘點擊全部忽略
    const once = new ConfirmOnce();
    // 按下任何一顆鈕就取消轉向排定的重建
    let cancelRebuild: () => void = () => undefined;
    const rowY = -panelH / 2 + 50;
    options.buttons.forEach((spec, i) => {
        const rect = touch?.buttons[i];
        const width = rect?.w ?? (layout === 'row' ? (panelW - 40 - CONFIRM_BUTTON_GAP * (count - 1)) / count : panelW - 60);
        const height = rect?.h ?? BUTTON_HEIGHT;
        const x = rect?.x ?? (layout === 'row' ? -(panelW - 40) / 2 + width / 2 + i * (width + CONFIRM_BUTTON_GAP) : 0);
        const y = rect?.y ?? (layout === 'row' ? rowY : rowY + (count - 1 - i) * (BUTTON_HEIGHT + 12));
        const btn = box(panel, `Button${i}`, width, height, spec.primary ? PRIMARY_COLOR : SECONDARY_COLOR);
        btn.setPosition(x, y, 0);
        label(btn, width * 0.92, height - 8, spec.label, touch?.buttonFont ?? 24);
        btn.addComponent(Button).transition = Button.Transition.NONE;
        btn.on(Button.EventType.CLICK, () => {
            once.run(() => {
                cancelRebuild();
                if (root.isValid) root.destroy();
                spec.onClick?.();
            });
        });
    });

    root.setSiblingIndex(parent.children.length - 1);
    if (options.touch) cancelRebuild = rebuildOnResize(parent, root, options);
    return root;
}

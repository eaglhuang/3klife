// @spec-source → 共用確認視窗（學府修業中提示；之後「請轉橫」等共用）；PROG-2-12366
/**
 * ConfirmModal — 共用的置中確認視窗（用程式碼建節點，不需要 prefab）。
 *
 * - 標題、一句說明、1～2 顆鈕；點任一顆鈕就關閉視窗，再執行那顆鈕的回呼（只生效一次）。
 * - 同一個 key 的視窗已經開著時，直接回傳既有節點，不會疊兩層。
 * - 面板底用玉石瓷（MaterialPlate，同大廳彈窗）＋細金框；材質沒載到時退回不透明底色。
 * - 尺寸依視窗換算（confirmSkinLayout）：直屏寬約 90%、橫屏寬約 84%（封頂 560）；直屏內文 17 CSS px（放不下縮到 15）；
 *   直屏鈕高 ≥ 88 設計單位（confirmButtonFloorCss），橫屏鈕高 ≥44 CSS px；總高封頂 70%。
 * - 轉向（canvas-resize）一律重排，不分 touch 與否（rebuildOnResize）。
 *
 * 純邏輯（寬度、字級、排版、防重複）在 ConfirmModalLogic.ts，這裡只管畫面。
 */
import { BlockInputEvents, Button, Color, Label, Node, UITransform, view, isValid } from 'cc';
import { SolidBackground } from './SolidBackground';
import { MaterialPlate } from './MaterialPlate';
import { nextFrameOnce } from '../core/NextFrameOnce';
import { currentScreenCssScale } from '../core/ReadableText';
import {
    ConfirmOnce,
    CONFIRM_SKIN,
    confirmButtonFloorCss,
    confirmModalNodeName,
    confirmPanelScale,
    confirmSkinLayout,
    confirmSurface,
    Rgba,
} from './ConfirmModalLogic';

export interface ConfirmModalButton {
    label: string;
    onClick?: () => void;
    /** 玉石主鈕（預設選項，同大廳主鈕，白字）；其餘為白玉石次鈕 */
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
    /** 觸控用途的舊旗標：版面一律走玉石瓷換算（鈕高 ≥44、內文 ≥15），此旗標保留給呼叫端不改 */
    touch?: boolean;
}

const FALLBACK_SCREEN_SIZE = 4000;

function toColor(c: Rgba): Color {
    return new Color(c[0], c[1], c[2], c[3]);
}

function box(parent: Node, name: string, w: number, h: number, color: Color | null): Node {
    const node = new Node(name);
    node.parent = parent;
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(w, h);
    if (color) node.addComponent(SolidBackground).color = color;
    return node;
}

function label(parent: Node, w: number, h: number, value: string, size: number, ink: Rgba): Label {
    const node = box(parent, 'Label', w, h, null);
    const text = node.addComponent(Label);
    text.string = value;
    text.fontSize = size;
    text.lineHeight = Math.round(size * 1.4);
    text.color = toColor(ink);
    text.horizontalAlign = Label.HorizontalAlign.CENTER;
    text.verticalAlign = Label.VerticalAlign.CENTER;
    text.overflow = Label.Overflow.SHRINK;
    return text;
}

/** 轉向或視窗尺寸改變後，畫面大小與換算倍率跟著變：拆掉重建（不觸發任何鈕的回呼） */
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
    // 換算全在 CSS px 做，再除回設計單位（與 MaterialPlate 同一個換算）
    const css = currentScreenCssScale() || 1;
    const u = (v: number): number => v / css;
    const count = options.buttons.length;
    const L = confirmSkinLayout(
        screenW * css, screenH * css, count, options.title, options.body,
        options.buttons.map((b) => b.label),
        confirmButtonFloorCss(screenW * css, screenH * css, css),
    );
    const surface = confirmSurface(CONFIRM_SKIN.material);

    const root = box(parent, name, screenW, screenH, new Color(8, 12, 20, 210));
    root.addComponent(BlockInputEvents);
    const panelW = u(L.panelW);
    const panelH = u(L.panelH);
    // 外框＝細金線；內側＝玉石瓷（材質沒載到時是不透明的米白底）
    const panel = box(root, 'Panel', panelW, panelH, toColor(surface.frame));
    panel.setPosition(0, 0, 0);
    const scale = confirmPanelScale(options.scale, panelW, panelH, screenW, screenH);
    if (scale !== 1) panel.setScale(scale, scale, 1);

    const inner = box(panel, 'Inner', u(L.innerW), u(L.innerH), toColor(surface.fill));
    inner.setPosition(0, 0, 0);
    if (surface.skin) MaterialPlate.attach(inner, { kind: 'panel', material: surface.skin });

    const ink = surface.ink;
    const titleBlock = L.title;
    label(inner, u(titleBlock.w), u(titleBlock.h), options.title, u(titleBlock.font), ink).node.setPosition(0, u(titleBlock.y), 0);
    const bodyBlock = L.body;
    label(inner, u(bodyBlock.w), u(bodyBlock.h), options.body, u(bodyBlock.font), ink).node.setPosition(0, u(bodyBlock.y), 0);

    // 連點保護：整個視窗的鈕共用一個 ConfirmOnce，第一下生效後其餘點擊全部忽略
    const once = new ConfirmOnce();
    // 按下任何一顆鈕就取消轉向排定的重建
    let cancelRebuild: () => void = () => undefined;
    options.buttons.forEach((spec, i) => {
        const rect = L.buttons[i];
        const btn = box(panel, `Button${i}`, u(rect.w), u(rect.h), toColor(spec.primary ? CONFIRM_SKIN.primaryFill : CONFIRM_SKIN.secondaryFill));
        btn.setPosition(u(rect.x), u(rect.y), 0);
        label(btn, u(rect.w) - u(CONFIRM_SKIN.buttonPad), u(rect.h) - 8, spec.label, u(L.buttonFont), spec.primary ? CONFIRM_SKIN.primaryInk : ink);
        btn.addComponent(Button).transition = Button.Transition.NONE;
        if (surface.skin) {
            // 同大廳：主鈕 kind 'main'、次鈕 kind 'sub'，皆 porcelain、不染色（大廳「前往」「推進一季」見 LobbyMaterialSkin.ts）
            MaterialPlate.attach(btn, spec.primary
                ? { kind: 'main', material: surface.skin }
                : { kind: 'sub', material: surface.skin });
        }
        btn.on(Button.EventType.CLICK, () => {
            once.run(() => {
                cancelRebuild();
                if (root.isValid) root.destroy();
                spec.onClick?.();
            });
        });
    });

    root.setSiblingIndex(parent.children.length - 1);
    cancelRebuild = rebuildOnResize(parent, root, options);
    return root;
}

// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決，對照 lobby-portrait-mock\B-final.png）
/**
 * LobbyPortraitHud — 直屏大廳的幾個「照稿補上」的小零件（只在直屏用，橫屏不碰）：
 *  1. 頂列圓形頭像（設計稿的頭像貼圖被拉成橫向壓扁，改用圓形遮罩的獨立節點）
 *  2. 左側直排兩顆小圖示鈕「許願」「勢力圖」（取代原本的天下地圖縮圖與祭壇面板）
 *  3. 底欄「任務」件數紅點
 * 節點全部重用（有就更新、沒有才建），不每次重建，省手機記憶體。
 */
import { peekOrientation } from './OrientationManager';
import { Color, Graphics, Layout, Mask, Node, Sprite, SpriteFrame, UITransform, Widget } from 'cc';
import { hexToColor, makeBox, makeLabel, newUiNode } from '../life/cocos/LifeUiKit';
import { findUcufNode } from './UcufNodeLookup';
import { SAVE_STATUS_ROW_ENABLED, getSaveSyncState, saveStatusHasDot } from '../coreux/SaveStatusModel';

const AVATAR_NODE = 'PortraitLeadAvatar';
const CLOUD_NODE = 'PortraitSaveCloud';
const CLOUD_DOT = 'SaveDot';
const CLOUD_SIZE = 56;
const ICON_COLUMN = 'PortraitHudIcons';
const BADGE_NODE = 'PortraitDockBadge';

const GOLD = hexToColor('E8C879');
const BODY = new Color(44, 30, 22, 235);
const DOT = hexToColor('FFD54A');
const RED = hexToColor('D8412F');
const WHITE = hexToColor('FFFFFF');
const PORCELAIN = hexToColor('F8F5EE');
const GLAZE = hexToColor('2F7FA8');
/** 圓徽直徑 */
const MEDAL = 92;

export const PORTRAIT_AVATAR_SIZE = 108;

/** 建立（或取回）頂列圓形頭像的 Sprite；回傳要塞 SpriteFrame 的那個 Sprite */
export function ensurePortraitAvatarSprite(screenRoot: Node): Sprite | null {
    const topbar = findUcufNode(screenRoot, 'lobby-hall-screen.topbar');
    if (!topbar) return null;
    let holder = topbar.getChildByName(AVATAR_NODE);
    if (!holder) {
        holder = newUiNode(AVATAR_NODE, topbar);
        put(holder, 0, 0, PORTRAIT_AVATAR_SIZE, PORTRAIT_AVATAR_SIZE);
        const w = holder.addComponent(Widget);
        w.isAlignLeft = true; w.left = 12;
        w.isAlignTop = true; w.top = 8;
        w.alignMode = Widget.AlignMode.ALWAYS;
        // 金色外圈：比頭像大 6px 的圓；圓形用 Mask(ELLIPSE) 裁出
        const ring = newUiNode('Ring', holder);
        put(ring, 0, 0, PORTRAIT_AVATAR_SIZE + 8, PORTRAIT_AVATAR_SIZE + 8);
        const ringMask = ring.addComponent(Mask);
        ringMask.type = Mask.Type.GRAPHICS_ELLIPSE;
        const ringFill = makeBox(ring, 'RingFill', GOLD);
        put(ringFill, 0, 0, PORTRAIT_AVATAR_SIZE + 8, PORTRAIT_AVATAR_SIZE + 8);
        const clip = newUiNode('Clip', holder);
        put(clip, 0, 0, PORTRAIT_AVATAR_SIZE, PORTRAIT_AVATAR_SIZE);
        const mask = clip.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_ELLIPSE;
        const face = newUiNode('Face', clip);
        put(face, 0, 0, PORTRAIT_AVATAR_SIZE, PORTRAIT_AVATAR_SIZE);
        const sp = face.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
    }
    holder.setSiblingIndex(topbar.children.length - 1);
    return holder.getChildByName('Clip')?.getChildByName('Face')?.getComponent(Sprite) ?? null;
}

/** 橫拿頂列只有 84 高：頭像縮成 72，靠頂列左緣（名字欄從 92 起） */
export function fitLandscapeAvatar(screenRoot: Node): void {
    const holder = findUcufNode(screenRoot, 'lobby-hall-screen.topbar')?.getChildByName(AVATAR_NODE);
    if (!holder) return;
    const scale = 72 / PORTRAIT_AVATAR_SIZE;
    holder.setScale(scale, scale, 1);
    const widget = holder.getComponent(Widget);
    if (widget) { widget.left = 0; widget.top = 6; }
}

export function setPortraitAvatarFrame(sprite: Sprite, frame: SpriteFrame): void {
    sprite.spriteFrame = frame;
    // 頭像貼圖常是半身，等比放大到把圓填滿、不變形
    const size = frame.originalSize;
    const scale = Math.max(PORTRAIT_AVATAR_SIZE / Math.max(1, size.width), PORTRAIT_AVATAR_SIZE / Math.max(1, size.height));
    sprite.node.getComponent(UITransform)!.setContentSize(size.width * scale, size.height * scale);
}

export interface PortraitHudIconDeps {
    readonly t: (key: string) => string;
    readonly onWish: () => void;
    readonly onMap: () => void;
    /** 許願鈕上的小亮點（有可領／可抽才亮） */
    readonly wishDot?: () => boolean;
}

/** 以中心點放置：anchor 設 0.5，位置＝相對父節點中心的座標 */
function put(n: Node, cx: number, cy: number, w: number, h: number): Node {
    const ui = n.getComponent(UITransform)!;
    ui.setAnchorPoint(0.5, 0.5);
    ui.setContentSize(w, h);
    n.setPosition(cx, cy, 0);
    return n;
}

const zhOr = (t: (k: string) => string, key: string, zh: string): string => {
    const v = t(key);
    return !v || v === key ? zh : v;
};

/** 左側直排兩顆小圖示鈕（許願、勢力圖）；放在頂列下方、資源列之下 */
export function mountPortraitHudIcons(screenRoot: Node, deps: PortraitHudIconDeps): Node | null {
    const existing = screenRoot.getChildByName(ICON_COLUMN);
    if (existing) { existing.destroy(); }
    const col = newUiNode(ICON_COLUMN, screenRoot);
    put(col, 0, 0, 140, 292);
    const w = col.addComponent(Widget);
    w.isAlignLeft = true; w.left = 20;
    w.isAlignTop = true; w.top = 430;
    w.alignMode = Widget.AlignMode.ALWAYS;
    const mk = (idx: number, glyph: string, label: string, onTap: () => void, withDot: boolean): void => {
        // 圓徽＋下方名牌；材質由 LobbyMaterialSkin 套上，圖沒載到時先用畫的
        const btn = newUiNode(`Icon${idx}`, col);
        put(btn, 0, 76 - idx * 152, 140, 146);
        const rim = newUiNode('Rim', btn);
        put(rim, 0, 24, MEDAL + 14, MEDAL + 14);
        const g = rim.addComponent(Graphics);
        g.fillColor = PORCELAIN;
        g.circle(0, 0, MEDAL / 2 + 6);
        g.fill();
        g.strokeColor = GOLD;
        g.lineWidth = 3;
        g.circle(0, 0, MEDAL / 2 + 6);
        g.stroke();
        const medal = makeBox(btn, 'Medal', GLAZE);
        put(medal, 0, 24, MEDAL, MEDAL);
        const glyphLabel = makeLabel(medal, 'Glyph', 50, WHITE);
        glyphLabel.string = glyph;
        put(glyphLabel.node, 0, 0, MEDAL, 62);
        const tag = makeBox(btn, 'Tag', BODY);
        put(tag, 0, -51, 128, 44);
        const l = makeLabel(tag, 'Caption', 34, GOLD);
        l.string = label;
        put(l.node, 0, 0, 120, 42);
        if (withDot) {
            const dot = makeBox(btn, 'Dot', DOT);
            put(dot, 44, 66, 24, 24);
            dot.name = 'Dot';
            dot.active = !!deps.wishDot?.();
        }
        const press = (scale: number): void => btn.setScale(scale, scale, 1);
        btn.on(Node.EventType.TOUCH_START, () => press(0.94));
        btn.on(Node.EventType.TOUCH_CANCEL, () => press(1));
        btn.on(Node.EventType.TOUCH_END, () => { press(1); onTap(); });
    };
    mk(0, '祭', zhOr(deps.t, 'ui.portrait.hud.wish', '許願'), deps.onWish, true);
    mk(1, '圖', zhOr(deps.t, 'ui.portrait.hud.map', '勢力圖'), deps.onMap, false);
    mountSaveStatusCloud(screenRoot);
    return col;
}

/**
 * 頂列右上角小雲朵（存檔狀態）：依 saveStatusHasDot 顯示橘點。開關關閉時不建立。
 * TODO: 點擊行為（開存檔狀態頁）留待後續，這裡只做節點與顯示切換。
 */
function mountSaveStatusCloud(screenRoot: Node): void {
    if (!SAVE_STATUS_ROW_ENABLED) return;
    const topbar = findUcufNode(screenRoot, 'lobby-hall-screen.topbar');
    if (!topbar) return;
    let cloud = topbar.getChildByName(CLOUD_NODE);
    if (!cloud) {
        cloud = newUiNode(CLOUD_NODE, topbar);
        put(cloud, 0, 0, CLOUD_SIZE, CLOUD_SIZE);
        const w = cloud.addComponent(Widget);
        w.isAlignRight = true; w.right = 12;
        w.isAlignTop = true; w.top = 8;
        w.alignMode = Widget.AlignMode.ALWAYS;
        const g = cloud.addComponent(Graphics);
        g.fillColor = GLAZE;
        g.circle(-12, -4, 14);
        g.circle(4, 2, 18);
        g.circle(20, -6, 12);
        g.rect(-26, -18, 52, 18);
        g.fill();
        const dot = makeBox(cloud, CLOUD_DOT, DOT);
        put(dot, 22, 20, 16, 16);
    }
    const dot = cloud.getChildByName(CLOUD_DOT);
    if (dot) dot.active = saveStatusHasDot(getSaveSyncState());
}

/** 「第 N 年 N 季」放進頂列第一列右側空位中央（原本的直排版面會掉到資源列上） */
export function placePortraitHallTime(screenRoot: Node): void {
    const box = findUcufNode(screenRoot, 'lobby-hall-screen.hall-title');
    const time = findUcufNode(screenRoot, 'lobby-hall-screen.hall-time');
    if (!box || !time) return;
    const layout = box.getComponent(Layout);
    if (layout) layout.enabled = false;
    time.getComponent(UITransform)?.setAnchorPoint(0.5, 0.5);
    time.setPosition(0, 0, 0);
}

/** 底欄「任務」鈕右上角的件數紅點；0 件隱藏 */
export function setDockBadge(dockNode: Node | null, count: number): void {
    if (!dockNode) return;
    let badge = dockNode.getChildByName(BADGE_NODE);
    if (count <= 0) { if (badge) badge.active = false; return; }
    if (!badge) {
        badge = makeBox(dockNode, BADGE_NODE, RED);
        put(badge, 0, 0, 44, 44);
        const l = makeLabel(badge, 'Count', 28, WHITE);
        put(l.node, 0, 0, 44, 36);
        const ui = dockNode.getComponent(UITransform);
        badge.setPosition((ui?.width ?? 204) / 2 - 24, (ui?.height ?? 116) / 2 - 14, 0);
    }
    badge.active = true;
    const label = badge.getChildByName('Count')?.getComponent('cc.Label') as unknown as { string: string } | null;
    if (label) label.string = String(count);
}

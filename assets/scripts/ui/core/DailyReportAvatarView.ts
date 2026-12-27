// @spec-source → 使用者裁示 2026-12-12：大廳一行動態文字改「武將 Q 頭＋情緒表情」；女粉紅框、男淺藍框；市井／街坊用共用市民圖示
/**
 * DailyReportAvatarView — 日報面板每列的頭像（View 層，畫在版面的 newsAvatar{i} 槽裡）。
 *
 * - 武將：小 Q 頭（沒有 Q 頭退回既有頭像，都沒有就畫市民剪影）＋性別框色；市井、街坊：共用市民剪影。
 * - 情緒：右下角一顆小圓臉，眼、嘴、記號全用向量畫（內建字型 Noto Sans TC 沒有表情符號字形，不靠字型）。
 * - 重畫前清掉舊子節點；載入頭像是非同步的，換列後舊結果會丟掉（用序號比對）。
 *
 * Unity 對照：像一個 AvatarBadge 元件，Bind(row) 時重畫框、頭、表情。
 */
import { Color, Graphics, Layers, Node, Sprite, UITransform, type SpriteFrame } from 'cc';
import type { DailyNewsRowView } from './DailyReportController';
import type { NewsFaceSpec } from '../../core/systems/NewsEmotionFace';
import { borrowAvatarTalkHead } from './GeneralAvatarLoader';
import { borrowInto } from './AvatarBorrows';

const SLOT_SIZE = 52;
const HEAD_SIZE = 44;
const BADGE_RADIUS = 13;
const FRAME_WIDTH = 3;
const BG = new Color(28, 22, 16, 235);
const FACE_FILL = new Color(255, 214, 92, 255);
const FACE_LINE = new Color(60, 38, 18, 255);
const MARK_BLUSH = new Color(255, 120, 130, 200);
const MARK_SWEAT = new Color(120, 190, 255, 255);
const MARK_VEIN = new Color(220, 40, 40, 255);
const MARK_Q = new Color(60, 38, 18, 255);
const TOWN_FILL = new Color(150, 128, 96, 255);

/** 每個槽目前的畫面序號：非同步載入回來時序號不同就丟掉 */
const _seq = new WeakMap<Node, number>();

function child(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer || Layers.Enum.UI_2D;
    node.addComponent(UITransform);
    parent.addChild(node);
    return node;
}

function clearChildren(node: Node): void {
    for (const c of node.children.slice()) c.destroy();
}

/** 向量小圓臉：臉底＋眼＋嘴＋記號；r 為臉半徑，原點在臉中心 */
export function drawNewsFace(g: Graphics, spec: NewsFaceSpec, r: number): void {
    g.fillColor = FACE_FILL;
    g.strokeColor = FACE_LINE;
    g.lineWidth = 1.5;
    g.circle(0, 0, r);
    g.fill();
    g.stroke();
    const ex = r * 0.38;
    const ey = r * 0.2;
    const er = r * 0.14;
    g.strokeColor = FACE_LINE;
    g.fillColor = FACE_LINE;
    g.lineWidth = Math.max(1.5, r * 0.12);
    for (const sx of [-1, 1]) {
        const cx = sx * ex;
        switch (spec.eyes) {
            case 'open': g.circle(cx, ey, er); g.fill(); break;
            case 'wide': g.circle(cx, ey, er * 1.5); g.stroke(); g.circle(cx, ey, er * 0.6); g.fill(); break;
            case 'half': g.moveTo(cx - er * 1.4, ey); g.lineTo(cx + er * 1.4, ey); g.stroke(); break;
            case 'happy_arc': g.arc(cx, ey - er * 0.6, er * 1.5, 0.15 * Math.PI, 0.85 * Math.PI, true); g.stroke(); break;
            case 'angry_slash': g.moveTo(cx + sx * er * 1.6, ey + er * 1.6); g.lineTo(cx - sx * er * 1.2, ey - er * 0.2); g.stroke(); g.circle(cx, ey - er * 0.8, er * 0.8); g.fill(); break;
            case 'sad_droop': g.moveTo(cx - sx * er * 1.4, ey + er * 1.4); g.lineTo(cx + sx * er * 1.4, ey - er * 0.2); g.stroke(); g.circle(cx, ey - er * 0.9, er * 0.8); g.fill(); break;
            case 'side': g.circle(cx, ey, er * 1.3); g.stroke(); g.circle(cx + er * 0.7, ey, er * 0.6); g.fill(); break;
        }
    }
    const my = -r * 0.42;
    const mw = r * 0.5;
    g.lineWidth = Math.max(1.5, r * 0.12);
    switch (spec.mouth) {
        case 'smile': g.arc(0, my + mw * 0.7, mw, 1.25 * Math.PI, 1.75 * Math.PI, true); g.stroke(); break;
        case 'smirk': g.moveTo(-mw * 0.7, my); g.quadraticCurveTo(0, my - mw * 0.2, mw * 0.8, my + mw * 0.5); g.stroke(); break;
        case 'flat': g.moveTo(-mw * 0.7, my); g.lineTo(mw * 0.7, my); g.stroke(); break;
        case 'frown': g.arc(0, my - mw * 0.7, mw, 0.25 * Math.PI, 0.75 * Math.PI, true); g.stroke(); break;
        case 'o': g.circle(0, my, mw * 0.4); g.stroke(); break;
        case 'open': g.arc(0, my + mw * 0.2, mw * 0.8, Math.PI, 2 * Math.PI, true); g.close(); g.fill(); break;
        case 'wavy': g.moveTo(-mw, my); g.quadraticCurveTo(-mw * 0.5, my + mw * 0.5, 0, my); g.quadraticCurveTo(mw * 0.5, my - mw * 0.5, mw, my); g.stroke(); break;
    }
    switch (spec.mark) {
        case 'blush': g.fillColor = MARK_BLUSH; for (const sx of [-1, 1]) { g.ellipse(sx * r * 0.62, -r * 0.1, r * 0.2, r * 0.12); g.fill(); } break;
        case 'sweat': g.fillColor = MARK_SWEAT; g.circle(r * 0.75, r * 0.55, r * 0.14); g.fill(); break;
        case 'vein': g.strokeColor = MARK_VEIN; g.lineWidth = 1.5; g.moveTo(r * 0.5, r * 0.85); g.lineTo(r * 0.85, r * 0.5); g.moveTo(r * 0.5, r * 0.5); g.lineTo(r * 0.85, r * 0.85); g.stroke(); break;
        case 'tear': g.fillColor = MARK_SWEAT; g.circle(-ex, ey - r * 0.4, r * 0.12); g.fill(); break;
        case 'question': g.strokeColor = MARK_Q; g.lineWidth = 1.5; g.arc(r * 0.8, r * 0.7, r * 0.18, 0.1 * Math.PI, 1.3 * Math.PI, true); g.stroke(); g.circle(r * 0.8, r * 0.28, r * 0.05); g.fill(); break;
        case 'dots': g.fillColor = FACE_LINE; for (const dx of [-0.35, 0, 0.35]) { g.circle(dx * r, -r * 0.1, r * 0.07); g.fill(); } break;
        case 'none': break;
    }
}

/** 市民剪影：一顆頭加肩膀，全遊戲共用同一個畫法 */
function drawTownsfolk(g: Graphics): void {
    g.fillColor = TOWN_FILL;
    g.circle(0, 6, 11);
    g.fill();
    g.ellipse(0, -16, 18, 11);
    g.fill();
}

function drawFrame(g: Graphics, color: { r: number; g: number; b: number }): void {
    g.fillColor = BG;
    g.strokeColor = new Color(color.r, color.g, color.b, 255);
    g.lineWidth = FRAME_WIDTH;
    g.roundRect(-SLOT_SIZE / 2 + 1.5, -SLOT_SIZE / 2 + 1.5, SLOT_SIZE - 3, SLOT_SIZE - 3, 8);
    g.fill();
    g.stroke();
}

/** 在槽節點上畫一列頭像；row 為 undefined 時清空 */
export function paintNewsAvatar(slot: Node, row: DailyNewsRowView | undefined): void {
    const seq = (_seq.get(slot) ?? 0) + 1;
    _seq.set(slot, seq);
    clearChildren(slot);
    if (!row) return;
    slot.getComponent(UITransform)?.setContentSize(SLOT_SIZE, SLOT_SIZE);
    const frame = child(slot, 'AvatarFrame');
    frame.getComponent(UITransform)!.setContentSize(SLOT_SIZE, SLOT_SIZE);
    drawFrame(frame.addComponent(Graphics), row.frameColor);
    const headNode = child(slot, 'AvatarHead');
    headNode.getComponent(UITransform)!.setContentSize(HEAD_SIZE, HEAD_SIZE);
    if (row.speaker.kind === 'general') {
        // 先畫剪影，Q 頭載好再換上（沒有任何頭像就保留剪影）
        drawTownsfolk(headNode.addComponent(Graphics));
        const speakerId = row.speaker.id;
        void borrowInto(headNode, () => borrowAvatarTalkHead(speakerId)).then((spriteFrame: SpriteFrame | null) => {
            if (!spriteFrame || _seq.get(slot) !== seq || !headNode.isValid) return;
            headNode.getComponent(Graphics)?.clear();
            const sprite = headNode.getComponent(Sprite) ?? headNode.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = spriteFrame;
            headNode.getComponent(UITransform)!.setContentSize(HEAD_SIZE, HEAD_SIZE);
        }).catch(() => undefined);
    } else {
        drawTownsfolk(headNode.addComponent(Graphics));
    }
    const badge = child(slot, 'AvatarEmotion');
    badge.setPosition(SLOT_SIZE / 2 - BADGE_RADIUS * 0.6, -SLOT_SIZE / 2 + BADGE_RADIUS * 0.6, 0);
    badge.getComponent(UITransform)!.setContentSize(BADGE_RADIUS * 2, BADGE_RADIUS * 2);
    drawNewsFace(badge.addComponent(Graphics), row.face, BADGE_RADIUS);
}

/** 依名稱在面板底下找節點（版面節點名稱 = 版面 name 欄） */
function findByName(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const c of root.children) {
        const hit = findByName(c, name);
        if (hit) return hit;
    }
    return null;
}

/** 把日報各列的頭像畫到面板上（面板打開、復仇取回重畫後都可重複呼叫） */
export function applyNewsAvatars(panel: Node, rows: readonly DailyNewsRowView[], maxRows: number): void {
    for (let i = 0; i < maxRows; i++) {
        const slot = findByName(panel, `NewsAvatar${i}`);
        if (slot) paintNewsAvatar(slot, rows[i]);
    }
}

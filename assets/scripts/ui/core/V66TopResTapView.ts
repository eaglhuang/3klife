/**
 * V66TopResTapView.ts — v66 頂欄資源三格的掛載（cc 相依）。只在 V66_TOP_RES_TAP 為 true 時由 LobbyScene 呼叫。
 *
 * 做的事（皆冪等，同一節點只掛一次）：
 * - 面板前方放圖示（圖集 v66-flow 的 res_grain／res_gold／res_silver 占位，經 ResourceManager 載入後切子矩形）。
 * - 文字左移，讓出圖示位置（只改 Widget.left）。
 * - 點擊範圍補到至少 88×88（installCssTouchTarget，相鄰鈕只擴到中線）。
 * - 點擊發事件 V66_RES_TAP_*（services().event.emit，payload { kind }）。
 */
import { Node, Rect, Size, Sprite, SpriteFrame, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { V66_FLOW_ATLAS_TAG, v66FlowFrameOf, v66FlowSheetPath } from '../life/V66FlowAtlasIndex';
import { installCssTouchTarget } from './TouchTargetHitArea';
import {
    V66_RES_CHIP_ID,
    V66_RES_ICON_FRAME,
    V66_RES_TAP_EVENT,
    V66_RES_TAP_MIN_PX,
    V66_RES_TEXT_ID,
    type V66ResKind,
} from './V66TopResTap';

const ICON_NODE = 'V66ResIcon';
const ICON_PX = 40;
const ICON_LEFT = 8;
const TEXT_LEFT = ICON_LEFT + ICON_PX + 6;
const KINDS: readonly V66ResKind[] = ['grain', 'gold', 'silver'];
// 掛載記錄：記下掛載時的 epoch；離開大廳（releaseV66TopResAtlas）時 epoch 遞增，回大廳就會重掛
// （保留節點沿用時圖示的圖集已還掉，不重掛會空白）
const mountedEpoch = new WeakMap<Node, number>();
let mountEpoch = 0;

interface NodeBinder {
    getNode(id: string): Node | null | undefined;
}

function mountIcon(chip: Node, kind: V66ResKind): void {
    const frame = v66FlowFrameOf(V66_RES_ICON_FRAME[kind]);
    const chipW = chip.getComponent(UITransform)?.width ?? 150;
    chip.getChildByName(ICON_NODE)?.destroy(); // 沿用的節點：先拆舊圖示，避免疊兩個
    const node = new Node(ICON_NODE);
    node.layer = chip.layer;
    chip.addChild(node);
    node.addComponent(UITransform).setContentSize(ICON_PX, ICON_PX);
    node.setPosition(-chipW / 2 + ICON_LEFT + ICON_PX / 2, 0, 0);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    if (!frame) return;
    services().resource.loadSpriteFrame(v66FlowSheetPath(frame), { tags: [V66_FLOW_ATLAS_TAG] }).then(
        (sheet) => {
            if (!node.isValid) return;
            const sf = new SpriteFrame();
            sf.texture = sheet.texture;
            sf.rect = new Rect(frame.x, frame.y, frame.w, frame.h);
            sf.originalSize = new Size(frame.w, frame.h);
            sprite.spriteFrame = sf;
        },
        () => { /* 圖讀不到：留空圖示，不影響文字與點擊 */ },
    );
}

/** 離開大廳時還掉 mountIcon 借的 v66-flow 圖集（只 releaseByTag，不 destroy 共用圖）（PROG-2-12786）。 */
export function releaseV66TopResAtlas(): void {
    mountEpoch++; // 圖集已還：下次進大廳（即使節點沿用）要重掛圖示
    try { services().resource.releaseByTag(V66_FLOW_ATLAS_TAG); } catch { /* 服務已拆除就略過 */ }
}

/** 掛上三格的圖示、點擊範圍與點擊事件；同一節點同一次進大廳只掛一次。 */
export function mountV66TopRes(binder: NodeBinder): void {
    for (const kind of KINDS) {
        const chip = binder.getNode(V66_RES_CHIP_ID[kind]);
        if (!chip || mountedEpoch.get(chip) === mountEpoch) continue;
        mountedEpoch.set(chip, mountEpoch);
        mountIcon(chip, kind);
        const label = binder.getNode(V66_RES_TEXT_ID[kind]);
        const widget = label?.getComponent(Widget);
        if (widget) {
            widget.left = TEXT_LEFT;
            widget.updateAlignment();
        }
        installCssTouchTarget(chip, V66_RES_TAP_MIN_PX);
        const event = V66_RES_TAP_EVENT[kind];
        chip.off(Node.EventType.TOUCH_END);
        chip.on(Node.EventType.TOUCH_END, () => { services().event.emit(event, { kind }); });
    }
}

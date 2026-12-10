// @spec-source → docs/主戰場UI規格書.md（PROG-2-10634 小螢幕操作介面放大）
/**
 * BattleTouchEnlargeApplier — 把 core/systems/BattleTouchEnlarge 的倍率套到 composite 節點群上。
 *
 * 做法：群組根節點改錨點（縮放中心）後整群等比放大；不改子節點位置與尺寸，不新建節點，不增加貼圖。
 * 進入小螢幕門檻時套用，離開門檻（例如 1920x1080）時還原原錨點與原縮放，保證大螢幕與修改前一致。
 * 螢幕尺寸沒變時不重算（以尺寸簽名判斷）。
 */
import { Canvas, Color, Graphics, JsonAsset, Node, UITransform, Vec3, Widget, resources, view, ResolutionPolicy } from 'cc';
import {
    BATTLE_TOUCH_ENLARGE_PATH,
    BattleTouchEnlargeConfig,
    DEFAULT_BATTLE_TOUCH_ENLARGE,
    TouchEnlargeGroup,
    TouchHitArea,
    CompactLogLayout,
    compactLogLayout,
    computeTouchEnlargeScale,
    topRightSlotDesign,
    topRightSlotsFor,
    groupsFor,
    hitAreasFor,
    isTouchEnlargeActive,
    liftsFor,
    parseBattleTouchEnlargeConfig,
    touchHitLocalRect,
} from '../../core/systems/BattleTouchEnlarge';
import { designToScreenScale } from './TouchTargetMin';
import { pickResolutionPolicy } from './AdaptiveResolution';

/** 右上版面套用前的按鈕狀態（大螢幕還原用） */
interface SavedSlotState {
    x: number;
    y: number;
    w: number;
    h: number;
    widget: boolean;
}

interface SavedGroupState {
    anchorX: number;
    anchorY: number;
    scale: number;
}

/** 觸控判定區子節點名稱（不可見） */
const TOUCH_HIT_NODE = 'TouchHit';

/** 判定區的觸控監聽：空函式，僅使節點可被輸入系統命中；事件冒泡到父控制項 */
function passTouch(): void {}

/** 節點的世界縮放（沿祖先鏈連乘 scale.x；本專案為等比縮放） */
function worldScaleOf(node: Node): number {
    let s = 1;
    for (let n: Node | null = node; n; n = n.parent) s *= n.scale.x;
    return s;
}

/** 往上找掛 Canvas 的祖先節點 */
function canvasOf(node: Node): Node | null {
    for (let n: Node | null = node.parent; n; n = n.parent) {
        if (n.getComponent(Canvas)) return n;
    }
    return null;
}

/** 在節點樹內以名稱深度優先尋找（找不到回傳 null） */
export function findNodeDeep(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const child of root.children) {
        const hit = findNodeDeep(child, name);
        if (hit) return hit;
    }
    return null;
}

export class BattleTouchEnlargeApplier {
    private _cfg: BattleTouchEnlargeConfig = DEFAULT_BATTLE_TOUCH_ENLARGE;
    private _signature = '';
    private readonly _saved = new Map<Node, SavedGroupState>();
    /** 上移前的 Widget 邊距（大螢幕還原用） */
    private readonly _lifted = new Map<Node, { top: number; bottom: number; left: number; right: number }>();

    /** 右上版面：已接手定位的節點原狀態、依名稱快取的節點 */
    private readonly _slotSaved = new Map<Node, SavedSlotState>();
    private readonly _slotNodes = new Map<string, Node>();
    /** 目前小螢幕的設計→畫面倍率；0＝未啟用 */
    private _activeScale = 0;

    constructor(private readonly _owner: string) {}

    /** 小螢幕時戰報面板應套用的版面；大螢幕回傳 null */
    compactLog(): CompactLogLayout | null {
        return this._activeScale > 0 && this._cfg.topRight ? compactLogLayout(this._cfg.topRight, this._activeScale) : null;
    }

    /** 讀取資料檔（缺檔時沿用預設，不丟例外） */
    load(): void {
        resources.load(BATTLE_TOUCH_ENLARGE_PATH, JsonAsset, (err, asset) => {
            if (err || !asset) return;
            this._cfg = parseBattleTouchEnlargeConfig(asset.json);
            this._signature = '';
        });
    }

    /** 版面狀態改變（例如戰報面板收合）時呼叫，下一次 refresh 重算 */
    invalidate(): void {
        this._signature = '';
    }

    /** 每幀可呼叫；只有畫面尺寸或資料變更時才真的重算 */
    refresh(host: Node): void {
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const sig = `${frame.width.toFixed(1)}x${frame.height.toFixed(1)}/${design.width}x${design.height}/${this._cfg.activeBelowScale}`;
        // 右上版面每幀檢查：祖先的 Widget／Layout 晚一步重排時也能跟回定位（沒變動就不寫入）
        if (sig === this._signature) {
            this._placeTopRight(host);
            return;
        }

        const fixedWidth = pickResolutionPolicy(frame.width, frame.height, design.width, design.height) === ResolutionPolicy.FIXED_WIDTH;
        const screenScale = designToScreenScale(frame.width, frame.height, design.width, design.height, fixedWidth);
        const active = isTouchEnlargeActive(screenScale, this._cfg);
        this._activeScale = active ? screenScale : 0;
        this._placeTopRight(host);

        // 節點尚未建好（composite 還在 mount）時不記下簽名，下一幀再試，避免永遠漏套
        let missing = false;
        for (const group of groupsFor(this._cfg, this._owner)) {
            const node = findNodeDeep(host, group.node);
            if (!node) { missing = true; continue; }
            if (!active) {
                this._restore(node);
                continue;
            }
            this._apply(node, group, screenScale);
        }
        for (const lift of liftsFor(this._cfg, this._owner)) {
            const node = findNodeDeep(host, lift.node);
            if (!node) { missing = true; continue; }
            this._applyLift(node, active ? lift.dy : 0, active ? lift.dx : 0);
        }
        // 不可見觸控判定區：只在小螢幕時新增（或重用）子節點 TouchHit；大螢幕隱藏
        for (const area of hitAreasFor(this._cfg, this._owner)) {
            const node = findNodeDeep(host, area.node);
            if (!node) { missing = true; continue; }
            this._applyHit(node, area, active, screenScale);
        }
        if (!missing) this._signature = sig;
    }

    /** 右上功能鈕：小螢幕時改尺寸並以畫面右上角為錨點定位；離開門檻時還原 */
    private _placeTopRight(host: Node): void {
        const grid = this._cfg.topRight;
        if (!grid || this._activeScale <= 0) {
            this._restoreSlots();
            return;
        }
        const slots = topRightSlotsFor(this._cfg, this._owner);
        if (slots.length === 0) return;
        for (const slot of slots) {
            let node = this._slotNodes.get(slot.node) ?? null;
            if (!node || !node.isValid) {
                node = findNodeDeep(host, slot.node);
                if (!node) continue;
                this._slotNodes.set(slot.node, node);
            }
            const ut = node.getComponent(UITransform);
            // 右上角以所屬 Canvas 為準：戰場 Canvas 的世界座標原點不在畫面左下角
            const canvas = canvasOf(node);
            const area = canvas?.getComponent(UITransform);
            if (!ut || !canvas || !area) continue;
            const widget = node.getComponent(Widget);
            if (!this._slotSaved.has(node)) {
                this._slotSaved.set(node, { x: node.position.x, y: node.position.y, w: ut.width, h: ut.height, widget: !!widget?.enabled });
            }
            if (widget?.enabled) widget.enabled = false;
            const d = topRightSlotDesign(grid, slot, this._activeScale);
            const local = d.size / worldScaleOf(node);
            if (Math.abs(ut.width - local) > 0.5 || Math.abs(ut.height - local) > 0.5) ut.setContentSize(local, local);
            const x = canvas.worldPosition.x + (1 - area.anchorX) * area.width - d.fromRight + (ut.anchorX - 0.5) * d.size;
            const y = canvas.worldPosition.y + (1 - area.anchorY) * area.height - d.fromTop + (ut.anchorY - 0.5) * d.size;
            const at = node.worldPosition;
            if (Math.abs(at.x - x) > 0.5 || Math.abs(at.y - y) > 0.5) node.setWorldPosition(x, y, at.z);
        }
    }

    private _restoreSlots(): void {
        if (this._slotSaved.size === 0) return;
        for (const [node, saved] of this._slotSaved) {
            if (!node.isValid) continue;
            node.getComponent(UITransform)?.setContentSize(saved.w, saved.h);
            node.setPosition(saved.x, saved.y, node.position.z);
            const widget = node.getComponent(Widget);
            if (widget && saved.widget) {
                widget.enabled = true;
                widget.updateAlignment();
            }
        }
        this._slotSaved.clear();
    }

    /** 依原始 Widget 邊距上移 dy、左移 dx；皆 0 還原。只動既有的對齊邊 */
    private _applyLift(node: Node, dy: number, dx: number): void {
        const widget = node.getComponent(Widget);
        if (!widget) return;
        let saved = this._lifted.get(node);
        if (!saved) {
            if (dy === 0 && dx === 0) return;
            saved = { top: widget.top, bottom: widget.bottom, left: widget.left, right: widget.right };
            this._lifted.set(node, saved);
        }
        if (widget.isAlignTop) widget.top = saved.top - dy;
        if (widget.isAlignBottom) widget.bottom = saved.bottom + dy;
        if (widget.isAlignRight) widget.right = saved.right + dx;
        if (widget.isAlignLeft) widget.left = saved.left - dx;
        widget.updateAlignment();
    }

    /** 判定區：子節點 TouchHit 不畫圖、不加貼圖；大小與位置由延伸量換算 */
    private _applyHit(node: Node, area: TouchHitArea, active: boolean, screenScale: number): void {
        const existing = node.getChildByName(TOUCH_HIT_NODE);
        if (!active) {
            if (existing) existing.active = false;
            return;
        }
        const ut = node.getComponent(UITransform);
        if (!ut) return;
        let hit = existing;
        if (!hit) {
            hit = new Node(TOUCH_HIT_NODE);
            hit.layer = node.layer;
            hit.parent = node;
            hit.addComponent(UITransform);
            // 有觸控監聽的節點才會被輸入系統命中；觸控事件再冒泡到父控制項的 Button，由父節點發出 CLICK
            hit.on(Node.EventType.TOUCH_START, passTouch);
            hit.on(Node.EventType.TOUCH_END, passTouch);
            hit.on(Node.EventType.TOUCH_CANCEL, passTouch);
        }
        const peer = area.whenHidden ? node.parent?.getChildByName(area.whenHidden.node) : null;
        const ext = peer && !peer.active ? area.whenHidden!.ext : area.ext;
        const r = touchHitLocalRect(ut.width, ut.height, ut.anchorX, ut.anchorY, ext, screenScale, worldScaleOf(node));
        hit.getComponent(UITransform)!.setContentSize(r.w, r.h);
        hit.setPosition(r.x, r.y, 0);
        hit.active = true;
        this._drawDebug(hit, r.w, r.h);
    }

    /** 除錯框：全域旗標 __BATTLE_TOUCH_HIT_DEBUG__ 為 true 時畫出判定區外框（僅供 QA，預設關閉） */
    private _drawDebug(hit: Node, w: number, h: number): void {
        const on = (globalThis as Record<string, unknown>).__BATTLE_TOUCH_HIT_DEBUG__ === true;
        let g = hit.getComponent(Graphics);
        if (!on) {
            if (g) g.clear();
            return;
        }
        if (!g) g = hit.addComponent(Graphics);
        g.clear();
        g.fillColor = new Color(255, 0, 0, 70);
        g.strokeColor = new Color(255, 0, 0, 255);
        g.lineWidth = 1;
        g.rect(-w / 2, -h / 2, w, h);
        g.fill();
        g.stroke();
    }

    private _apply(node: Node, group: TouchEnlargeGroup, screenScale: number): void {
        const ut = node.getComponent(UITransform);
        if (!ut) return;
        if (!this._saved.has(node)) {
            this._saved.set(node, { anchorX: ut.anchorX, anchorY: ut.anchorY, scale: node.scale.x });
        }
        const smallest = this._smallestChildSide(node, group.minChildren);
        const k = computeTouchEnlargeScale(screenScale, smallest, this._cfg, group.maxScale);
        // 錨點改為群組指定的縮放中心，再讓 Widget 依新錨點重新對齊（位置仍由原錨定義）
        if (ut.anchorX !== group.anchor[0] || ut.anchorY !== group.anchor[1]) {
            ut.setAnchorPoint(group.anchor[0], group.anchor[1]);
            node.getComponent(Widget)?.updateAlignment();
        }
        node.setScale(new Vec3(k, k, 1));
    }

    private _restore(node: Node): void {
        const saved = this._saved.get(node);
        if (!saved) return;
        const ut = node.getComponent(UITransform);
        if (ut && (ut.anchorX !== saved.anchorX || ut.anchorY !== saved.anchorY)) {
            ut.setAnchorPoint(saved.anchorX, saved.anchorY);
            node.getComponent(Widget)?.updateAlignment();
        }
        node.setScale(new Vec3(saved.scale, saved.scale, 1));
        this._saved.delete(node);
    }

    /** 群內最小邊的設計尺寸（取 minChildren 中能找到者；找不到回傳 0 → 不放大） */
    private _smallestChildSide(host: Node | null, names: string[]): number {
        if (!host) return 0;
        let smallest = Number.POSITIVE_INFINITY;
        for (const name of names) {
            const child = findNodeDeep(host, name);
            const ut = child?.getComponent(UITransform);
            if (!ut) continue;
            const side = Math.min(ut.width, ut.height);
            if (side > 0 && side < smallest) smallest = side;
        }
        return Number.isFinite(smallest) ? smallest : 0;
    }
}
